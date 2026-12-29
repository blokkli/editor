import { describe, it, expect } from 'vitest'
import { ToolResult } from '../../../shared/toolResult'
import { LOST_IMAGE } from '../../helpers/images'
import { validateMessages } from '../../helpers/messages'
import { ConversationLog, logEntrySchema } from '.'
import type { LogEntry } from '.'
import type { ServerPlan } from '../../helpers/plan'

const text = (value: string) => ({ type: 'text' as const, text: value })

/** A thinking block of Anthropic's API, as it was received. */
const thought = (signature: string) => ({
  type: 'reasoning' as const,
  provider: 'anthropic',
  block: { type: 'thinking', thinking: '', signature },
})

/** A plan of two steps, the first being worked on. */
function plan(first: 'in_progress' | 'completed' = 'in_progress'): ServerPlan {
  return {
    title: 'Two changes',
    steps: [
      { label: 'First', description: 'Write the first.', status: first },
      {
        label: 'Second',
        description: 'Write the second.',
        status: first === 'completed' ? 'in_progress' : 'pending',
      },
    ],
    stepHasWork: false,
  }
}

/** A log with a prompt, a response with a call, and the call's result. */
function withOneRound(): ConversationLog {
  const log = new ConversationLog()
  log.append({ kind: 'prompt', blocks: [text('Read the page.')] })
  log.append({
    kind: 'response',
    blocks: [
      text('Reading.'),
      { type: 'tool_use', id: 't1', name: 'read_page', input: {} },
    ],
  })
  log.append({
    kind: 'results',
    blocks: [ToolResult.of({ text: 'Old' }).toBlock('t1')],
  })
  return log
}

describe('ConversationLog', () => {
  it('gives every entry an id of its own', () => {
    const log = withOneRound()
    expect(log.entries.map((e) => e.id)).toEqual(['e1', 'e2', 'e3'])
    expect(log.length).toBe(3)
    expect(log.last?.id).toBe('e3')
  })

  it('sends every entry as it was recorded', () => {
    const log = withOneRound()
    expect(log.messages()).toEqual([
      { role: 'user', content: [text('Read the page.')] },
      {
        role: 'assistant',
        content: [
          text('Reading.'),
          { type: 'tool_use', id: 't1', name: 'read_page', input: {} },
        ],
      },
      {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: 't1', content: '{"text":"Old"}' },
        ],
      },
    ])
  })

  it('begins a later request with the earlier one', () => {
    const log = withOneRound()
    const before = JSON.stringify(log.messages())
    log.append({ kind: 'response', blocks: [text('Read.')] })
    log.append({ kind: 'prompt', blocks: [text('And now?')] })
    const after = log.messages()
    expect(JSON.stringify(after.slice(0, 3))).toBe(before)
    expect(after).toHaveLength(5)
  })

  it('gives a request messages of its own', () => {
    const log = withOneRound()
    const first = log.messages()
    first[0]!.content = 'changed'
    ;(first[1]!.content as unknown[]).push('changed')
    expect(log.messages()).not.toEqual(first)
    expect(log.entries[1]!.blocks).toHaveLength(2)
  })

  it('sends two user entries in a row as one message', () => {
    const log = withOneRound()
    // No response in between: the model's answered nothing (a cancel).
    log.append({ kind: 'prompt', blocks: [text('And the title?')] })
    log.append({
      kind: 'prompt',
      harness: true,
      blocks: [text('[Continue with the plan.]')],
    })

    const messages = log.messages()
    expect(messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user'])
    // The results come first: the API wants them at the message's start.
    expect(messages[2]!.content).toEqual([
      { type: 'tool_result', tool_use_id: 't1', content: '{"text":"Old"}' },
      text('And the title?'),
      text('[Continue with the plan.]'),
    ])
    expect(validateMessages(messages)).toEqual([])
    // The entries stay apart.
    expect(log.length).toBe(5)
  })

  it('sends a note with the message that follows it', () => {
    const log = withOneRound()
    const note = {
      type: 'note' as const,
      text: 'The user stopped your response at this point.',
    }
    log.append({ kind: 'prompt', harness: true, blocks: [note] })
    log.append({ kind: 'prompt', blocks: [text('And now?')] })

    const messages = log.messages()
    expect(messages).toHaveLength(3)
    expect(messages[2]!.content).toEqual([
      { type: 'tool_result', tool_use_id: 't1', content: '{"text":"Old"}' },
      note,
      text('And now?'),
    ])
    expect(validateMessages(messages)).toEqual([])
    expect(logEntrySchema.parse(log.entries[3])).toEqual(log.entries[3])
    // It is no message of the user.
    expect(log.userPrompts.map((e) => e.id)).toEqual(['e1', 'e5'])
  })

  it('writes a call of its own with an id that is used once', () => {
    const log = new ConversationLog()
    log.append({ kind: 'prompt', blocks: [text('Fix it.')] })
    log.appendHarnessCall('read_page', {}, ToolResult.of({ text: 'Old' }))
    log.appendHarnessCall('read_page', {}, ToolResult.error('Not now.'))

    expect(log.entries.map((e) => [e.id, e.kind, e.harness])).toEqual([
      ['e1', 'prompt', undefined],
      ['e3', 'response', true],
      ['e4', 'results', true],
      ['e6', 'response', true],
      ['e7', 'results', true],
    ])
    expect(log.messages().slice(1)).toEqual([
      {
        role: 'assistant',
        content: [
          { type: 'tool_use', id: 'harness_2', name: 'read_page', input: {} },
        ],
      },
      {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: 'harness_2',
            content: '{"text":"Old"}',
          },
        ],
      },
      {
        role: 'assistant',
        content: [
          { type: 'tool_use', id: 'harness_5', name: 'read_page', input: {} },
        ],
      },
      {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: 'harness_5',
            content: '{"error":"Not now."}',
            is_error: true,
          },
        ],
      },
    ])
    expect(validateMessages(log.messages())).toEqual([])
  })

  it('knows what the conversation has loaded', () => {
    const log = withOneRound()
    expect([...log.loadedSkills]).toEqual([])
    expect([...log.referencedTools]).toEqual([])

    const skill = {
      type: 'skill' as const,
      name: 'searching',
      text: '# Skill: searching',
    }
    log.appendHarnessCall(
      'load_skills',
      { names: ['searching'] },
      ToolResult.references(['search_text'], { loaded: ['searching'] }),
      [skill],
    )
    // The skill's text follows the result that loaded it.
    expect(log.last).toEqual({
      id: 'e6',
      kind: 'results',
      harness: true,
      blocks: [
        {
          type: 'tool_result',
          tool_use_id: 'harness_4',
          content: '{"loaded":["searching"]}',
          references: ['search_text'],
        },
        skill,
      ],
    })
    expect([...log.loadedSkills]).toEqual(['searching'])
    expect([...log.referencedTools]).toEqual(['search_text'])

    // What was removed isn't loaded.
    log.truncateFrom('e5')
    expect([...log.loadedSkills]).toEqual([])
    expect([...log.referencedTools]).toEqual([])
  })

  it('counts the responses of the model, not its own entries', () => {
    const log = new ConversationLog()
    log.append({ kind: 'prompt', blocks: [text('Fix it.')] })
    log.appendHarnessCall('read_page', {}, ToolResult.of({}))
    expect(log.turnCount).toBe(0)
    log.append({ kind: 'response', blocks: [text('Fixed.')] })
    expect(log.turnCount).toBe(1)
  })

  it('knows what the last request took of the context', () => {
    const log = new ConversationLog()
    expect(log.contextTokens).toBe(0)
    log.append({ kind: 'prompt', blocks: [text('Fix it.')] })
    log.append({
      kind: 'response',
      contextTokens: 1200,
      blocks: [text('Fixed.')],
    })
    expect(log.contextTokens).toBe(1200)
    // An entry of its own, and a response whose request reported nothing,
    // don't say otherwise.
    log.appendHarnessCall('read_page', {}, ToolResult.of({}))
    log.append({ kind: 'response', blocks: [text('Read.')] })
    expect(log.contextTokens).toBe(1200)
    log.append({
      kind: 'response',
      contextTokens: 3400,
      blocks: [text('More.')],
    })
    expect(log.contextTokens).toBe(3400)
    // After a retry, the conversation is as short as it was then.
    log.truncateFrom('e6')
    expect(log.contextTokens).toBe(1200)
  })

  it('knows what its first request took of the context', () => {
    const log = new ConversationLog()
    expect(log.floorTokens).toBe(0)
    log.append({ kind: 'prompt', blocks: [text('Fix it.')] })
    log.appendHarnessCall('read_page', {}, ToolResult.of({}))
    log.append({ kind: 'response', contextTokens: 1200, blocks: [text('A.')] })
    log.append({ kind: 'response', contextTokens: 3400, blocks: [text('B.')] })
    expect(log.floorTokens).toBe(1200)

    // After a cut: what the summary and the system prompt take.
    log.cut([text('The summary.')])
    expect(log.floorTokens).toBe(0)
    log.append({ kind: 'response', contextTokens: 900, blocks: [text('C.')] })
    log.append({ kind: 'response', contextTokens: 2000, blocks: [text('D.')] })
    expect(log.floorTokens).toBe(900)
  })

  describe('cut', () => {
    function cutLog() {
      const log = withOneRound()
      log.append({
        kind: 'response',
        contextTokens: 9000,
        blocks: [text('Read.')],
      })
      const entry = log.cut([text('The summary.')])
      return { log, entry }
    }

    it('starts again from the summary', () => {
      const { log, entry } = cutLog()
      expect(log.entries).toEqual([
        {
          id: 'e5',
          kind: 'prompt',
          harness: true,
          blocks: [text('The summary.')],
        },
      ])
      expect(entry).toBe(log.entries[0])
      expect(log.messages()).toEqual([
        { role: 'user', content: [text('The summary.')] },
      ])
    })

    it('has nothing of what was before it', () => {
      const { log } = cutLog()
      expect(log.contextTokens).toBe(0)
      expect(log.userPrompts).toEqual([])
      expect(() => log.truncateFrom('e1')).toThrow(
        'The conversation has no entry "e1".',
      )
    })

    it("keeps the user's message that the model is working on", () => {
      const log = withOneRound()
      const entry = log.cut([text('The summary.')], log.userPrompts.at(-1))
      // An entry of its own after the summary's, under a new id.
      expect(log.entries).toEqual([
        {
          id: 'e4',
          kind: 'prompt',
          harness: true,
          blocks: [text('The summary.')],
        },
        { id: 'e5', kind: 'prompt', blocks: [text('Read the page.')] },
      ])
      expect(entry).toBe(log.entries[0])
      // One message for the model. For the log, the second is the user's.
      expect(log.messages()).toEqual([
        {
          role: 'user',
          content: [text('The summary.'), text('Read the page.')],
        },
      ])
      expect(log.userPrompts.map((e) => e.id)).toEqual(['e5'])

      // So the next cut of the turn finds it, and keeps it again.
      log.append({ kind: 'response', blocks: [text('Reading.')] })
      log.cut([text('Another summary.')], log.userPrompts.at(-1))
      expect(log.entries.map((e) => [e.id, !!e.harness, e.blocks])).toEqual([
        ['e7', true, [text('Another summary.')]],
        ['e8', false, [text('Read the page.')]],
      ])
    })

    it('keeps it as it is sent: without an image that is lost', () => {
      const image = (id: string) => ({
        type: 'image' as const,
        id,
        width: 4,
        height: 3,
      })
      const log = new ConversationLog()
      const open = log.append({
        kind: 'prompt',
        lostImages: ['a'],
        blocks: [image('a'), image('b'), text('What are these?')],
      })
      log.cut([text('The summary.')], open)
      expect(log.entries[1]).toEqual({
        id: 'e3',
        kind: 'prompt',
        blocks: [text(LOST_IMAGE), image('b'), text('What are these?')],
      })
      expect(log.images).toEqual([image('b')])
    })

    it('forgets what was loaded, so that it is loaded again', () => {
      const log = new ConversationLog()
      log.append({ kind: 'prompt', blocks: [text('Search.')] })
      log.appendHarnessCall(
        'load_skills',
        { names: ['searching'] },
        ToolResult.references(['search_text'], { loaded: ['searching'] }),
        [{ type: 'skill', name: 'searching', text: '# Skill: searching' }],
      )
      log.cut([text('The summary.')])
      expect([...log.loadedSkills]).toEqual([])
      expect([...log.referencedTools]).toEqual([])
    })

    it('goes on counting the responses of the model', () => {
      const { log } = cutLog()
      // Two before the cut: the mock provider plays its third entry next.
      expect(log.turnCount).toBe(2)
      log.append({ kind: 'response', blocks: [text('On.')] })
      expect(log.turnCount).toBe(3)
      // A retry after the cut removes only what came after it.
      log.append({ kind: 'prompt', blocks: [text('And now?')] })
      log.append({ kind: 'response', blocks: [text('This.')] })
      log.truncateFrom('e7')
      expect(log.turnCount).toBe(3)
    })

    it('is stored with the count of the responses before it', () => {
      const { log } = cutLog()
      const stored = JSON.parse(JSON.stringify(log.snapshot()))
      expect(stored).toMatchObject({ lastId: 5, turnsBefore: 2 })
      const restored = new ConversationLog()
      restored.restore(stored)
      expect(restored.turnCount).toBe(2)
      expect(restored.messages()).toEqual(log.messages())
      restored.clear()
      expect(restored.turnCount).toBe(0)
    })
  })

  it("lists the user's own messages", () => {
    const log = withOneRound()
    log.append({ kind: 'response', blocks: [text('Read.')] })
    log.append({
      kind: 'prompt',
      harness: true,
      blocks: [text('[Continue with the plan.]')],
    })
    log.append({ kind: 'response', blocks: [text('Continuing.')] })
    log.append({ kind: 'prompt', blocks: [text('And now?')] })
    expect(log.userPrompts.map((e) => e.id)).toEqual(['e1', 'e7'])
  })

  describe('truncateFrom', () => {
    it('removes the entry and everything after it', () => {
      const log = withOneRound()
      log.append({ kind: 'response', blocks: [text('Read.')] })
      const second = log.append({ kind: 'prompt', blocks: [text('And?')] })
      log.append({ kind: 'response', blocks: [text('Nothing.')] })

      // The four messages before it stay as they were.
      expect(log.truncateFrom(second.id)).toBe(4)
      expect(log.entries.map((e) => e.id)).toEqual(['e1', 'e2', 'e3', 'e4'])
      expect(log.turnCount).toBe(2)
    })

    it("doesn't use a removed entry's id again", () => {
      const log = withOneRound()
      log.truncateFrom('e2')
      expect(log.append({ kind: 'response', blocks: [text('Hi.')] }).id).toBe(
        'e4',
      )
    })

    it('says that a message shared with the entry before it changed', () => {
      const log = withOneRound()
      // Sent in one message with the results before it.
      const prompt = log.append({ kind: 'prompt', blocks: [text('And?')] })
      expect(log.messages()).toHaveLength(3)

      expect(log.truncateFrom(prompt.id)).toBe(2)
      expect(log.messages()).toHaveLength(3)
    })

    it('can empty the log', () => {
      const log = withOneRound()
      expect(log.truncateFrom('e1')).toBe(0)
      expect(log.entries).toEqual([])
    })

    it('throws for an entry it does not have, and changes nothing', () => {
      const log = withOneRound()
      expect(() => log.truncateFrom('e9')).toThrow(
        'The conversation has no entry "e9".',
      )
      expect(log.length).toBe(3)
    })
  })

  it('names every tool of a call or of a result that refers to one', () => {
    const log = withOneRound()
    expect([...log.namedTools]).toEqual(['read_page'])

    log.appendHarnessCall(
      'load_tools',
      { tools: ['search_text'] },
      ToolResult.references(['search_text', 'delete_page'], {}),
    )
    expect([...log.namedTools].sort()).toEqual([
      'delete_page',
      'load_tools',
      'read_page',
      'search_text',
    ])
  })

  describe('the plan', () => {
    it('is none until an entry records one', () => {
      expect(new ConversationLog().plan).toBeNull()
      expect(withOneRound().plan).toBeNull()
    })

    it('is what the last entry with one recorded', () => {
      const log = withOneRound()
      log.append({ kind: 'results', blocks: [], plan: plan() })
      log.append({ kind: 'prompt', blocks: [text('Go on.')] })
      expect(log.plan).toEqual(plan())

      log.append({ kind: 'results', blocks: [], plan: plan('completed') })
      expect(log.plan).toEqual(plan('completed'))

      // The plan's last step was completed: none runs anymore.
      log.append({ kind: 'results', blocks: [], plan: null })
      expect(log.plan).toBeNull()
    })

    it('is a copy: what is recorded stays what it was', () => {
      const log = withOneRound()
      log.append({ kind: 'results', blocks: [], plan: plan() })
      const working = log.plan!
      working.steps[0]!.status = 'completed'
      working.stepHasWork = true
      expect(log.plan).toEqual(plan())
    })

    it('is what it was before the entries that a truncation removes', () => {
      const log = withOneRound()
      log.append({ kind: 'results', blocks: [], plan: plan() })
      const second = log.append({ kind: 'prompt', blocks: [text('Go on.')] })
      log.append({ kind: 'results', blocks: [], plan: plan('completed') })
      const third = log.append({ kind: 'prompt', blocks: [text('And on.')] })
      log.append({ kind: 'results', blocks: [], plan: null })

      log.truncateFrom(third.id)
      expect(log.plan).toEqual(plan('completed'))
      log.truncateFrom(second.id)
      expect(log.plan).toEqual(plan())
      log.truncateFrom('e1')
      expect(log.plan).toBeNull()
    })

    it('stays when the conversation starts again from a summary', () => {
      const log = withOneRound()
      log.append({ kind: 'results', blocks: [], plan: plan() })
      const entry = log.cut([text('The summary.')])
      expect(entry.plan).toEqual(plan())
      expect(log.plan).toEqual(plan())
      // And is gone with a later truncation only if the cut had none.
      const prompt = log.append({ kind: 'prompt', blocks: [text('Go on.')] })
      log.append({ kind: 'results', blocks: [], plan: null })
      log.truncateFrom(prompt.id)
      expect(log.plan).toEqual(plan())
    })

    it('is not written by a cut when none runs', () => {
      const log = withOneRound()
      log.append({ kind: 'results', blocks: [], plan: plan() })
      log.append({ kind: 'results', blocks: [], plan: null })
      expect(log.cut([text('The summary.')])).toEqual({
        id: 'e6',
        kind: 'prompt',
        harness: true,
        blocks: [text('The summary.')],
      })
      expect(log.plan).toBeNull()
    })

    it('is restored with the entries', () => {
      const log = withOneRound()
      log.append({ kind: 'results', blocks: [], plan: plan() })
      const restored = new ConversationLog()
      restored.restore(JSON.parse(JSON.stringify(log.snapshot())))
      expect(restored.plan).toEqual(plan())
    })
  })

  describe("the user's language", () => {
    /** The entry that tells the model a language. */
    const note = (language: string): Omit<LogEntry, 'id'> => ({
      kind: 'prompt',
      harness: true,
      language,
      blocks: [{ type: 'note', text: `The user's language is ${language}.` }],
    })

    it('is none until an entry records one', () => {
      expect(new ConversationLog().language).toBeUndefined()
      expect(withOneRound().language).toBeUndefined()
    })

    it('is what the last entry with one recorded', () => {
      const log = new ConversationLog()
      log.append(note('fr'))
      log.append({ kind: 'prompt', blocks: [text('Bonjour.')] })
      expect(log.language).toBe('fr')

      // The first message was replaced by one in another language.
      log.append(note('de'))
      log.append({ kind: 'prompt', blocks: [text('Guten Tag.')] })
      expect(log.language).toBe('de')
    })

    it('is what it was before the entries that a truncation removes', () => {
      const log = new ConversationLog()
      log.append(note('fr'))
      log.append({ kind: 'prompt', blocks: [text('Bonjour.')] })
      const changed = log.append(note('de'))

      log.truncateFrom(changed.id)
      expect(log.language).toBe('fr')
      log.truncateFrom('e1')
      expect(log.language).toBeUndefined()
    })

    it('stays when the conversation starts again from a summary', () => {
      const log = withOneRound()
      log.append(note('fr'))
      const entry = log.cut([text('The summary.')])
      expect(entry.language).toBe('fr')
      expect(log.language).toBe('fr')
    })

    it('is restored with the entries', () => {
      const log = withOneRound()
      log.append(note('fr'))
      const restored = new ConversationLog()
      restored.restore(JSON.parse(JSON.stringify(log.snapshot())))
      expect(restored.language).toBe('fr')
    })
  })

  describe('the reasoning of a response', () => {
    /** Two responses, each with its reasoning before its text. */
    function twoResponses(): ConversationLog {
      const log = new ConversationLog()
      log.append({ kind: 'prompt', blocks: [text('One?')] })
      log.append({ kind: 'response', blocks: [thought('s1'), text('One.')] })
      log.append({ kind: 'prompt', blocks: [text('Two?')] })
      log.append({ kind: 'response', blocks: [thought('s2'), text('Two.')] })
      return log
    }

    const sent = (log: ConversationLog) =>
      log.messages().map((message) => message.content)

    it('is sent back in its place', () => {
      expect(sent(twoResponses())).toEqual([
        [text('One?')],
        [thought('s1'), text('One.')],
        [text('Two?')],
        [thought('s2'), text('Two.')],
      ])
    })

    it('is left out of every response so far once it is forgotten', () => {
      const log = twoResponses()
      log.forgetReasoning()
      log.append({ kind: 'prompt', blocks: [text('Three?')] })
      log.append({ kind: 'response', blocks: [thought('s3'), text('Three.')] })
      expect(sent(log)).toEqual([
        [text('One?')],
        [text('One.')],
        [text('Two?')],
        [text('Two.')],
        [text('Three?')],
        // What the model reasons from then on is sent.
        [thought('s3'), text('Three.')],
      ])
      // The entries keep what they recorded.
      expect(log.entries[1]!.blocks).toEqual([thought('s1'), text('One.')])
      expect(log.sentBlocks(log.entries[1]!)).toEqual([text('One.')])
      expect(log.sentBlocks(log.entries[5]!)).toEqual([
        thought('s3'),
        text('Three.'),
      ])
    })

    it('stays out when a retry removes the entries after it', () => {
      const log = twoResponses()
      log.forgetReasoning()
      log.truncateFrom('e3')
      log.append({ kind: 'prompt', blocks: [text('Two again?')] })
      log.append({ kind: 'response', blocks: [thought('s4'), text('Two.')] })
      expect(sent(log)).toEqual([
        [text('One?')],
        [text('One.')],
        [text('Two again?')],
        [thought('s4'), text('Two.')],
      ])
    })

    it('is stored with the place it was forgotten at', () => {
      const log = twoResponses()
      expect(log.snapshot().reasoningFrom).toBe(0)
      log.forgetReasoning()
      const snapshot = log.snapshot()
      expect(snapshot.reasoningFrom).toBe(5)

      const restored = new ConversationLog()
      restored.restore(snapshot)
      expect(sent(restored)).toEqual(sent(log))

      restored.clear()
      expect(restored.snapshot().reasoningFrom).toBe(0)
    })
  })

  describe('a refused call', () => {
    const LONG = { text: 'A tram line. '.repeat(200) }

    /** A log whose response's calls were refused, each with a handle. */
    function withRefusals(): ConversationLog {
      const log = new ConversationLog()
      log.append({ kind: 'prompt', blocks: [text('Write it.')] })
      log.append({
        kind: 'response',
        blocks: [
          { type: 'tool_use', id: 't1', name: 'write_page', input: LONG },
          { type: 'tool_use', id: 't2', name: 'read_page', input: {} },
          {
            type: 'tool_use',
            id: 't3',
            name: 'retry_tool_call',
            input: { call: 'r0', set: { text: 'Five' } },
          },
        ],
      })
      log.append({
        kind: 'results',
        blocks: [
          ToolResult.error('No.').refusedAs({ handle: 'r1' }, '').toBlock('t1'),
          ToolResult.error('Not now.').toBlock('t2'),
          // A retry's result answers the call that the retry made.
          ToolResult.error('Still no.')
            .refusedAs(
              {
                handle: 'r2',
                call: { name: 'write_page', input: { text: 'Five' } },
              },
              '',
            )
            .toBlock('t3'),
        ],
      })
      return log
    }

    it('is found by its handle: the tool and the input', () => {
      const log = withRefusals()
      expect(log.refusedCall('r1')).toEqual({ name: 'write_page', input: LONG })
      // Not the retry as the model wrote it: the call it made.
      expect(log.refusedCall('r2')).toEqual({
        name: 'write_page',
        input: { text: 'Five' },
      })
    })

    it('is a copy: what is recorded stays what it was', () => {
      const log = withRefusals()
      log.refusedCall('r1')!.input.text = 'Changed'
      expect(log.refusedCall('r1')!.input).toEqual(LONG)
    })

    it('is none for a handle that the conversation never gave', () => {
      const log = withRefusals()
      expect(log.refusedCall('r3')).toBeUndefined()
      expect(log.refusedCall('t1')).toBeUndefined()
      expect(log.refusedCall('')).toBeUndefined()
    })

    it('is counted, so that the next one gets a handle of its own', () => {
      expect(new ConversationLog().refusedCount).toBe(0)
      expect(withOneRound().refusedCount).toBe(0)
      expect(withRefusals().refusedCount).toBe(2)
    })

    it('is gone when a retry removes its entry', () => {
      const log = withRefusals()
      log.truncateFrom('e3')
      expect(log.refusedCall('r1')).toBeUndefined()
      expect(log.refusedCount).toBe(0)
    })

    it("can't be made again after a summary, and its handle isn't given twice", () => {
      const log = withRefusals()
      log.cut([text('The summary.')])
      expect(log.refusedCall('r1')).toBeUndefined()
      expect(log.refusedCount).toBe(2)

      const stored = JSON.parse(JSON.stringify(log.snapshot()))
      expect(stored).toMatchObject({ refusedBefore: 2 })
      const restored = new ConversationLog()
      restored.restore(stored)
      expect(restored.refusedCount).toBe(2)
      restored.clear()
      expect(restored.refusedCount).toBe(0)
    })

    it('is restored with its handle', () => {
      const log = withRefusals()
      const restored = new ConversationLog()
      restored.restore(
        JSON.parse(
          JSON.stringify({
            ...log.snapshot(),
            entries: log.entries.map((e) => logEntrySchema.parse(e)),
          }),
        ),
      )
      expect(restored.refusedCall('r2')).toEqual(log.refusedCall('r2'))
      expect(restored.refusedCount).toBe(2)
    })
  })

  it('is restored as it was stored', () => {
    const log = withOneRound()
    log.truncateFrom('e3')
    const stored = JSON.parse(JSON.stringify(log.snapshot()))
    expect(stored).toEqual({
      lastId: 3,
      turnsBefore: 0,
      reasoningFrom: 0,
      refusedBefore: 0,
      entries: [
        { id: 'e1', kind: 'prompt', blocks: [text('Read the page.')] },
        {
          id: 'e2',
          kind: 'response',
          blocks: [
            text('Reading.'),
            { type: 'tool_use', id: 't1', name: 'read_page', input: {} },
          ],
        },
      ],
    })

    const restored = new ConversationLog()
    restored.restore(stored)
    expect(restored.messages()).toEqual(log.messages())
    // Ids go on after the last one, also after a truncation.
    expect(restored.append({ kind: 'results', blocks: [] }).id).toBe('e4')
    // The stored log isn't the live one.
    expect(stored.entries).toHaveLength(2)
  })

  it('starts again when it is cleared', () => {
    const log = withOneRound()
    log.clear()
    expect(log.entries).toEqual([])
    expect(log.append({ kind: 'prompt', blocks: [text('Hi')] }).id).toBe('e1')
  })

  it('has a schema that takes what it stores, and nothing else', () => {
    const entries: LogEntry[] = [
      ...withOneRound().entries,
      { id: 'e4', kind: 'prompt', harness: true, blocks: [text('Go on.')] },
      {
        id: 'e5',
        kind: 'response',
        contextTokens: 1200,
        blocks: [text('On.')],
      },
      { id: 'e6', kind: 'results', blocks: [], plan: plan() },
      { id: 'e7', kind: 'results', blocks: [], plan: null },
      // A provider's own block, whatever it has.
      { id: 'e8', kind: 'response', blocks: [thought('s1'), text('One.')] },
      {
        id: 'e9',
        kind: 'response',
        blocks: [
          {
            type: 'reasoning',
            provider: 'openai',
            block: {
              type: 'reasoning',
              id: 'rs_1',
              summary: [{ type: 'summary_text', text: 'Thought.' }],
              encrypted_content: 'abc',
            },
          },
        ],
      },
    ]
    for (const entry of entries) {
      expect(logEntrySchema.parse(entry)).toEqual(entry)
    }
    // Reasoning without the provider whose block it is.
    expect(
      logEntrySchema.safeParse({
        id: 'e1',
        kind: 'response',
        blocks: [{ type: 'reasoning', id: 'r1', text: '' }],
      }).success,
    ).toBe(false)
    expect(
      logEntrySchema.safeParse({ id: 'e1', kind: 'note', blocks: [] }).success,
    ).toBe(false)
    expect(
      logEntrySchema.safeParse({
        id: 'e1',
        kind: 'prompt',
        blocks: [{ type: 'image' }],
      }).success,
    ).toBe(false)
    expect(
      logEntrySchema.safeParse({
        id: 'e1',
        kind: 'prompt',
        harness: false,
        blocks: [],
      }).success,
    ).toBe(false)
    // A plan without what the plan's tools read of it.
    const { stepHasWork: _, ...incomplete } = plan()
    expect(
      logEntrySchema.safeParse({
        id: 'e1',
        kind: 'results',
        blocks: [],
        plan: incomplete,
      }).success,
    ).toBe(false)
    expect(
      logEntrySchema.safeParse({
        id: 'e1',
        kind: 'results',
        blocks: [],
        plan: { ...plan(), steps: [{ label: 'First', status: 'open' }] },
      }).success,
    ).toBe(false)
  })
})

describe("the images of a tool's result", () => {
  const ref = (name: string) => ({ id: name.repeat(64), width: 4, height: 3 })
  const image = (name: string) => ({ type: 'image' as const, ...ref(name) })

  /** A message with an image, and a call whose result has two. */
  function withPictures(lost: string[] = []) {
    const log = new ConversationLog()
    log.append({
      kind: 'prompt',
      blocks: [image('a'), text('Look at the page.')],
    })
    log.append({
      kind: 'response',
      blocks: [{ type: 'tool_use', id: 't1', name: 'look', input: {} }],
    })
    const results = log.append({
      kind: 'results',
      ...(lost.length ? { lostImages: lost } : {}),
      blocks: [
        ToolResult.of({ text: 'Two.' })
          .withImages([ref('b'), ref('c')], lost)
          .toBlock('t1'),
      ],
    })
    return { log, results }
  }

  it("are among those that a request sends, after the message's own", () => {
    const { log } = withPictures()
    expect(log.images).toEqual([image('a'), image('b'), image('c')])
    expect(validateMessages(log.messages())).toEqual([])
  })

  it('are marked in what is sent when they are lost, and the entry stays', () => {
    const { log, results } = withPictures([ref('c').id])
    expect(log.sentBlocks(results)).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 't1',
        content: '{"text":"Two."}',
        images: [ref('b'), { ...ref('c'), lost: true }],
      },
    ])
    expect(results.blocks[0]).toMatchObject({ images: [ref('b'), ref('c')] })
    expect(log.images).toEqual([image('a'), image('b')])
    expect(logEntrySchema.parse(results)).toEqual(results)
  })

  it('can be lost later, and stay lost', () => {
    const { log } = withPictures()
    expect(log.loseImages((id) => id === ref('b').id)).toBe(true)
    expect(log.entries[2]!.lostImages).toEqual([ref('b').id])
    expect(log.images).toEqual([image('a'), image('c')])
    // It's told once.
    expect(log.loseImages((id) => id === ref('b').id)).toBe(false)
    expect(log.entries[2]!.lostImages).toEqual([ref('b').id])
  })

  it('are recorded with a call that the server made itself', () => {
    const log = new ConversationLog()
    log.appendHarnessCall(
      'look',
      {},
      ToolResult.of({}).withImages([ref('b'), ref('c')], [ref('c').id]),
    )
    expect(log.entries[1]).toMatchObject({
      kind: 'results',
      harness: true,
      lostImages: [ref('c').id],
    })
    expect(log.images).toEqual([image('b')])

    log.appendHarnessCall('look', {}, ToolResult.of({}).withImages([ref('d')]))
    expect(log.entries[3]).not.toHaveProperty('lostImages')
  })
})
