import { describe, it, expect } from 'vitest'
import { ToolResult } from '../../../shared/toolResult'
import { validateMessages } from '../../helpers/messages'
import { ConversationLog, logEntrySchema } from '.'
import type { LogEntry } from '.'

const text = (value: string) => ({ type: 'text' as const, text: value })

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

  it('is restored as it was stored', () => {
    const log = withOneRound()
    log.truncateFrom('e3')
    const stored = JSON.parse(JSON.stringify(log.snapshot()))
    expect(stored).toEqual({
      lastId: 3,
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
    ]
    for (const entry of entries) {
      expect(logEntrySchema.parse(entry)).toEqual(entry)
    }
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
  })
})
