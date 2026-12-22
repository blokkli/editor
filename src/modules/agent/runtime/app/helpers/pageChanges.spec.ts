import { describe, expect, it } from 'vitest'
import type { MutationItem } from '#blokkli/editor/types/state'
import { createPageChangesTracker } from './pageChanges'

/** An entry of the editor's history. */
function entry(n: number, label = 'Edit', uuid?: string): MutationItem {
  return {
    timestamp: `2026-12-18T10:00:${String(n).padStart(2, '0')}.000Z`,
    pluginId: label.toLowerCase(),
    plugin: { label, affectedItemUuid: uuid },
  }
}

/** A history that a test changes like the editor does. */
function setup(mutations: MutationItem[] = [], index = mutations.length - 1) {
  const history = { mutations, index }
  let n = mutations.length
  return {
    tracker: createPageChangesTracker(() => history),
    /** A new entry: what was undone before is gone. */
    add(label = 'Edit', uuid?: string) {
      history.mutations = [
        ...history.mutations.slice(0, history.index + 1),
        entry(n++, label, uuid),
      ]
      history.index = history.mutations.length - 1
    },
    undo() {
      history.index--
    },
    redo() {
      history.index++
    },
    /** Published or discarded: the history is empty again. */
    clear() {
      history.mutations = []
      history.index = -1
    },
  }
}

describe('the changes of the page', () => {
  it('has nothing to report when a conversation begins', () => {
    const { tracker, add } = setup([entry(0), entry(1)])
    expect(tracker.take()).toBeUndefined()
    // From here on it reports.
    add('Move', 'p1')
    expect(tracker.take()).toEqual({
      by: 'user',
      made: [{ label: 'Move', kind: 'move', uuid: 'p1' }],
      undone: [],
    })
  })

  it('reports a change once', () => {
    const { tracker, add } = setup()
    tracker.take()
    add('Edit', 'p1')
    expect(tracker.take()?.made).toHaveLength(1)
    expect(tracker.take()).toBeUndefined()
  })

  it('lists what was done, in its order', () => {
    const { tracker, add } = setup()
    tracker.take()
    add('Add', 'p1')
    add('Edit', 'p2')
    add('Delete')
    expect(tracker.take()).toEqual({
      by: 'user',
      made: [
        { label: 'Add', kind: 'add', uuid: 'p1' },
        { label: 'Edit', kind: 'edit', uuid: 'p2' },
        { label: 'Delete', kind: 'delete' },
      ],
      undone: [],
    })
  })

  it('lists what was undone, the last change first', () => {
    const { tracker, undo } = setup([
      entry(0, 'Add', 'p1'),
      entry(1, 'Edit', 'p2'),
      entry(2, 'Move', 'p3'),
    ])
    tracker.take()
    undo()
    undo()
    expect(tracker.take()).toEqual({
      by: 'user',
      made: [],
      undone: [
        { label: 'Move', kind: 'move', uuid: 'p3' },
        { label: 'Edit', kind: 'edit', uuid: 'p2' },
      ],
    })
  })

  it('reports what was done again as done', () => {
    const { tracker, undo, redo } = setup([entry(0, 'Add', 'p1')])
    tracker.take()
    undo()
    expect(tracker.take()?.undone).toHaveLength(1)
    redo()
    expect(tracker.take()).toEqual({
      by: 'user',
      made: [{ label: 'Add', kind: 'add', uuid: 'p1' }],
      undone: [],
    })
  })

  it('reports nothing for a change that was undone again', () => {
    const { tracker, add, undo } = setup([entry(0)])
    tracker.take()
    add('Edit', 'p1')
    undo()
    expect(tracker.take()).toBeUndefined()
  })

  it("says that the history isn't the reported one any more", () => {
    const { tracker, add, undo, clear } = setup([entry(0), entry(1)])
    tracker.take()
    // Undone and replaced: the entry it knew is gone.
    undo()
    add('Edit', 'p1')
    expect(tracker.take()).toEqual({
      by: 'user',
      made: [],
      undone: [],
      rewritten: true,
    })
    // And from there on again.
    add('Move', 'p2')
    expect(tracker.take()?.made).toEqual([
      { label: 'Move', kind: 'move', uuid: 'p2' },
    ])
    clear()
    expect(tracker.take()?.rewritten).toBe(true)
  })

  it('knows an entry again in another language', () => {
    // The backend translates the labels: they change with the page's language.
    const added = (label: string): MutationItem => ({
      ...entry(0),
      pluginId: 'add',
      plugin: { label, affectedItemUuid: 'p1' },
    })
    const history = { mutations: [added('Add Title')], index: 0 }
    const tracker = createPageChangesTracker(() => history)
    tracker.take()

    history.mutations = [added('Add Titel')]
    expect(tracker.take()).toBeUndefined()
  })

  it('tells entries of the same second apart by their paragraph', () => {
    const history = { mutations: [entry(0, 'Edit', 'p1')], index: 0 }
    const tracker = createPageChangesTracker(() => history)
    tracker.take()

    history.mutations = [entry(0, 'Edit', 'p2')]
    expect(tracker.take()).toMatchObject({ rewritten: true })
  })

  it("doesn't report the agent's own changes", async () => {
    const { tracker, add } = setup()
    tracker.take()
    const saved = await tracker.own(async () => {
      add('Add', 'agent')
      add('Edit', 'agent')
      return 'saved'
    })
    expect(saved).toBe('saved')
    expect(tracker.take()).toBeUndefined()
  })

  it("reports the user's changes on both sides of the agent's own", async () => {
    const { tracker, add } = setup()
    tracker.take()
    // While a tool works, before and after it saves.
    add('Edit', 'before')
    await tracker.own(async () => add('Add', 'agent'))
    add('Move', 'after')
    expect(tracker.take()).toEqual({
      by: 'user',
      made: [
        { label: 'Edit', kind: 'edit', uuid: 'before' },
        { label: 'Move', kind: 'move', uuid: 'after' },
      ],
      undone: [],
    })
    expect(tracker.take()).toBeUndefined()
  })

  it("reports the agent's own change when the user undoes it", async () => {
    const { tracker, add, undo } = setup()
    tracker.take()
    await tracker.own(async () => add('Add', 'agent'))
    undo()
    expect(tracker.take()).toEqual({
      by: 'user',
      made: [],
      undone: [{ label: 'Add', kind: 'add', uuid: 'agent' }],
    })
  })

  it('reports what came before a change that the backend refused', async () => {
    const { tracker, add } = setup()
    tracker.take()
    add('Edit', 'p1')
    await expect(
      tracker.own(() => Promise.reject(new Error('Refused'))),
    ).rejects.toThrow('Refused')
    expect(tracker.take()?.made).toEqual([
      { label: 'Edit', kind: 'edit', uuid: 'p1' },
    ])
  })

  it('has nothing for a conversation that began while the agent saved', async () => {
    const { tracker, add } = setup()
    tracker.take()
    add('Edit', 'p1')
    await tracker.own(async () => {
      add('Add', 'agent')
      tracker.reset()
    })
    expect(tracker.cursor()).toBeNull()
    expect(tracker.take()).toBeUndefined()
  })

  it('reports a change only when its report was sent', () => {
    const { tracker, add } = setup()
    tracker.take()
    add('Edit', 'p1')
    const first = tracker.read()
    expect(first.changes?.made).toHaveLength(1)
    // Not sent: the next report has it again, with what came since.
    add('Move', 'p2')
    const second = tracker.read()
    expect(second.changes?.made).toHaveLength(2)
    tracker.reported(first.cursor)
    expect(tracker.take()?.made).toEqual([
      { label: 'Move', kind: 'move', uuid: 'p2' },
    ])
  })

  it("doesn't call the user's what changed since a stored place", () => {
    const { tracker, add } = setup([entry(0), entry(1, 'Add', 'p1')])
    tracker.take()
    const stored = tracker.cursor()
    add('Edit', 'p2')

    // A page that opens the conversation again, or a message that is
    // replaced: the model knows the page as it was there.
    const { tracker: later } = setup([
      entry(0),
      entry(1, 'Add', 'p1'),
      entry(2, 'Edit', 'p2'),
    ])
    later.resume(stored)
    expect(later.take()).toEqual({
      by: 'unknown',
      made: [{ label: 'Edit', kind: 'edit', uuid: 'p2' }],
      undone: [],
    })
    // What comes then is the user's again.
    expect(later.take()).toBeUndefined()
  })

  it('names a change of one paragraph once', () => {
    const { tracker, add } = setup()
    tracker.take()
    add('Options', 'p1')
    add('Options', 'p1')
    add('Options', 'p2')
    add('Options', 'p1')
    expect(tracker.take()?.made).toEqual([
      { label: 'Options', kind: 'options', uuid: 'p1' },
      { label: 'Options', kind: 'options', uuid: 'p2' },
    ])
  })

  it('lists 20 changes at most and counts the rest', () => {
    const { tracker, add } = setup()
    tracker.take()
    for (let i = 0; i < 26; i++) add('Edit', `p${i}`)
    const changes = tracker.take()
    expect(changes?.made).toHaveLength(20)
    expect(changes?.made[0]?.uuid).toBe('p0')
    expect(changes?.omitted).toBe(6)
  })

  it('names a change without a label by its kind', () => {
    const { tracker } = setup()
    tracker.take()
    const history = { mutations: [{ pluginId: 'rearrange' }], index: 0 }
    const other = createPageChangesTracker(() => history)
    other.resume({ index: -1, signature: 'pristine' })
    expect(other.take()?.made).toEqual([
      { label: 'rearrange', kind: 'rearrange' },
    ])
  })

  it('forgets its place with a new conversation', () => {
    const { tracker, add } = setup()
    tracker.take()
    add()
    tracker.reset()
    expect(tracker.cursor()).toBeNull()
    expect(tracker.take()).toBeUndefined()
  })
})
