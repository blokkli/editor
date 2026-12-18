import { describe, it, expect } from 'vitest'
import { createMockProvider } from './mock'
import type { GenericMessage, MockScript } from '../../shared/types'
import type { StreamEvent, StreamOptions } from './types'

const EMPTY_OPTIONS: StreamOptions = {
  systemPrompt: [],
  tools: [],
  messages: [],
}

async function collect(
  iter: AsyncIterable<StreamEvent>,
): Promise<StreamEvent[]> {
  const events: StreamEvent[] = []
  for await (const e of iter) events.push(e)
  return events
}

const dummyConfig = { apiKey: '', model: '' }

/** What the script's provider streams for a request at `turn`. */
function run(
  script: MockScript,
  options: Partial<StreamOptions> = {},
): Promise<StreamEvent[]> {
  const provider = createMockProvider(script)
  return collect(
    provider.createStream(dummyConfig, { ...EMPTY_OPTIONS, ...options }),
  )
}

describe('createMockProvider', () => {
  it('yields end_turn for an empty script', async () => {
    expect(await run([])).toEqual([
      { type: 'message_end', stop_reason: 'end_turn' },
    ])
  })

  it('plays a single text-only turn then exhausts cleanly', async () => {
    const script: MockScript = [
      { type: 'user', content: 'hi' },
      { type: 'agent', content: [{ type: 'text', text: 'Hello!' }] },
    ]
    expect(await run(script, { turn: 0 })).toEqual([
      { type: 'text_start' },
      { type: 'text_delta', text: 'Hello!' },
      { type: 'text_end' },
      { type: 'message_end', stop_reason: 'end_turn' },
    ])
    // The script has only one agent turn.
    expect(await run(script, { turn: 1 })).toEqual([
      { type: 'message_end', stop_reason: 'end_turn' },
    ])
  })

  it('plays the first entry for a request without a turn', async () => {
    const script: MockScript = [{ type: 'agent', content: 'Hello!' }]
    expect(await run(script)).toEqual([
      { type: 'text_start' },
      { type: 'text_delta', text: 'Hello!' },
      { type: 'text_end' },
      { type: 'message_end', stop_reason: 'end_turn' },
    ])
  })

  it('plays a tool-use turn with stop_reason tool_use', async () => {
    const script: MockScript = [
      { type: 'user', content: 'count' },
      {
        type: 'agent',
        content: [
          {
            type: 'tool_use',
            id: 't1',
            name: 'get_page_text',
            input: { foo: 'bar' },
          },
        ],
      },
    ]
    expect(await run(script)).toEqual([
      { type: 'tool_use_start', id: 't1', name: 'get_page_text' },
      { type: 'tool_use_delta', partial_json: '{"foo":"bar"}' },
      { type: 'tool_use_end' },
      { type: 'message_end', stop_reason: 'tool_use' },
    ])
  })

  it('plays by the turn, whatever the messages hold', async () => {
    const script: MockScript = [
      { type: 'agent', content: [{ type: 'text', text: 'First.' }] },
      { type: 'agent', content: [{ type: 'text', text: 'Second.' }] },
    ]
    // An exchange that the model didn't write, as one loaded for it: the
    // conversation has had no response yet.
    const messages: GenericMessage[] = [
      { role: 'user', content: 'do it' },
      {
        role: 'assistant',
        content: [{ type: 'tool_use', id: 'h1', name: 'load', input: {} }],
      },
      {
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: 'h1', content: 'ok' }],
      },
    ]
    expect(await run(script, { messages, turn: 0 })).toEqual([
      { type: 'text_start' },
      { type: 'text_delta', text: 'First.' },
      { type: 'text_end' },
      { type: 'message_end', stop_reason: 'end_turn' },
    ])
  })

  it('replays a pasted transcript (mixed text + tool use in one turn)', async () => {
    const script: MockScript = [
      { type: 'user', content: 'where is Drupal mentioned?' },
      {
        type: 'agent',
        content: [
          {
            type: 'text',
            text: 'I\'ll search for mentions of "Drupal" on the page.',
          },
          {
            type: 'tool_use',
            id: 'toolu_1',
            name: 'search_text',
            input: { query: 'Drupal', limit: 20 },
          },
        ],
      },
      {
        type: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: 'toolu_1',
            content: '{"matches":[]}',
          },
        ],
      },
      {
        type: 'agent',
        content: [{ type: 'text', text: 'No mentions found.' }],
      },
    ]

    // The first response: text + tool_use.
    expect(await run(script, { turn: 0 })).toEqual([
      { type: 'text_start' },
      {
        type: 'text_delta',
        text: 'I\'ll search for mentions of "Drupal" on the page.',
      },
      { type: 'text_end' },
      { type: 'tool_use_start', id: 'toolu_1', name: 'search_text' },
      {
        type: 'tool_use_delta',
        partial_json: '{"query":"Drupal","limit":20}',
      },
      { type: 'tool_use_end' },
      { type: 'message_end', stop_reason: 'tool_use' },
    ])

    // The second: the user entries between them aren't played.
    expect(await run(script, { turn: 1 })).toEqual([
      { type: 'text_start' },
      { type: 'text_delta', text: 'No mentions found.' },
      { type: 'text_end' },
      { type: 'message_end', stop_reason: 'end_turn' },
    ])
  })

  it("reports an entry's usage when its message ends", async () => {
    const usage = { inputTokens: 1200, outputTokens: 340 }
    const script: MockScript = [
      { type: 'agent', content: 'One.', usage },
      { type: 'agent', content: 'Two.' },
    ]
    expect((await run(script, { turn: 0 })).at(-1)).toEqual({
      type: 'message_end',
      stop_reason: 'end_turn',
      ...usage,
    })
    expect((await run(script, { turn: 1 })).at(-1)).toEqual({
      type: 'message_end',
      stop_reason: 'end_turn',
    })
  })

  it('exits without yielding when the signal is already aborted', async () => {
    const script: MockScript = [
      { type: 'user', content: 'hi' },
      { type: 'agent', content: [{ type: 'text', text: 'Hello!' }] },
    ]
    const ctrl = new AbortController()
    ctrl.abort()
    expect(await run(script, { signal: ctrl.signal })).toEqual([])
  })
})
