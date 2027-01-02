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
  // The E2E specs then run what the newest models run.
  it('can do what the newest models can', () => {
    expect(createMockProvider([]).capabilities('any-model')).toEqual({
      deferredTools: true,
      systemMessages: true,
      thinking: true,
    })
  })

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
      { type: 'text_delta', text: 'Hello!' },
      { type: 'block', block: { type: 'text', text: 'Hello!' } },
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
      { type: 'text_delta', text: 'Hello!' },
      { type: 'block', block: { type: 'text', text: 'Hello!' } },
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
            name: 'get_all_page_content',
            input: { foo: 'bar' },
          },
        ],
      },
    ]
    expect(await run(script)).toEqual([
      { type: 'tool_use_start', id: 't1', name: 'get_all_page_content' },
      {
        type: 'block',
        block: {
          type: 'tool_use',
          id: 't1',
          name: 'get_all_page_content',
          input: { foo: 'bar' },
        },
      },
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
      { type: 'text_delta', text: 'First.' },
      { type: 'block', block: { type: 'text', text: 'First.' } },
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
      {
        type: 'text_delta',
        text: 'I\'ll search for mentions of "Drupal" on the page.',
      },
      {
        type: 'block',
        block: {
          type: 'text',
          text: 'I\'ll search for mentions of "Drupal" on the page.',
        },
      },
      { type: 'tool_use_start', id: 'toolu_1', name: 'search_text' },
      {
        type: 'block',
        block: {
          type: 'tool_use',
          id: 'toolu_1',
          name: 'search_text',
          input: { query: 'Drupal', limit: 20 },
        },
      },
      { type: 'message_end', stop_reason: 'tool_use' },
    ])

    // The second: the user entries between them aren't played.
    expect(await run(script, { turn: 1 })).toEqual([
      { type: 'text_delta', text: 'No mentions found.' },
      { type: 'block', block: { type: 'text', text: 'No mentions found.' } },
      { type: 'message_end', stop_reason: 'end_turn' },
    ])
  })

  it('skips the entries of a transcript that the server wrote itself', async () => {
    // A transcript of a prompt with a pre-seeded result: the server writes
    // that call again when the script is played.
    const script: MockScript = [
      { type: 'user', content: 'Fix the page.' },
      {
        type: 'agent',
        harness: true,
        content: [
          { type: 'tool_use', id: 'harness_2', name: 'read_page', input: {} },
        ],
      },
      {
        type: 'user',
        harness: true,
        content: [
          { type: 'tool_result', tool_use_id: 'harness_2', content: '{}' },
        ],
      },
      { type: 'agent', content: 'Fixed.' },
    ]
    expect(await run(script, { turn: 0 })).toEqual([
      { type: 'text_delta', text: 'Fixed.' },
      { type: 'block', block: { type: 'text', text: 'Fixed.' } },
      { type: 'message_end', stop_reason: 'end_turn' },
    ])
  })

  it('ends a text at the output limit', async () => {
    const events = await run([
      { type: 'agent', content: 'A long re', cutOff: true },
    ])
    expect(events).toEqual([
      { type: 'text_delta', text: 'A long re' },
      { type: 'block', block: { type: 'text', text: 'A long re' } },
      { type: 'message_end', stop_reason: 'max_tokens' },
    ])
  })

  it('ends inside the last call at the output limit', async () => {
    const events = await run([
      {
        type: 'agent',
        content: [
          { type: 'text', text: 'Writing.' },
          { type: 'tool_use', id: 't1', name: 'first', input: { a: 1 } },
          { type: 'tool_use', id: 't2', name: 'second', input: { b: 2 } },
        ],
        cutOff: true,
      },
    ])
    // The second call's input is never complete: no block of it.
    expect(events).toEqual([
      { type: 'text_delta', text: 'Writing.' },
      { type: 'block', block: { type: 'text', text: 'Writing.' } },
      { type: 'tool_use_start', id: 't1', name: 'first' },
      {
        type: 'block',
        block: { type: 'tool_use', id: 't1', name: 'first', input: { a: 1 } },
      },
      { type: 'tool_use_start', id: 't2', name: 'second' },
      { type: 'message_end', stop_reason: 'max_tokens' },
    ])
  })

  it('ends an entry that is refused as a response that the provider declined', async () => {
    const events = await run([
      { type: 'agent', content: 'Here is how you', refused: true },
    ])
    expect(events).toEqual([
      { type: 'text_delta', text: 'Here is how you' },
      { type: 'block', block: { type: 'text', text: 'Here is how you' } },
      { type: 'message_end', stop_reason: 'refusal', refusalCategory: null },
    ])
  })

  it('fails after the content of an entry with an error', async () => {
    const events = await run([
      { type: 'agent', content: 'So far.', error: 'Overloaded' },
    ])
    // No end of the response: the provider reports an error in its place.
    expect(events).toEqual([
      { type: 'text_delta', text: 'So far.' },
      { type: 'block', block: { type: 'text', text: 'So far.' } },
      { type: 'error', error: new Error('Overloaded') },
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

  it("answers a request for a summary with the script's summary", async () => {
    const usage = { inputTokens: 5000, outputTokens: 200 }
    const script: MockScript = [
      { type: 'summary', content: 'A title was added.', usage },
      { type: 'agent', content: 'One.' },
      { type: 'agent', content: 'Two.' },
    ]
    // Whatever the turn: a summary is no response of the conversation.
    expect(await run(script, { turn: 1, purpose: 'summary' })).toEqual([
      // What the request took, before anything of the response.
      { type: 'message_start', inputTokens: 5000 },
      { type: 'block', block: { type: 'text', text: 'A title was added.' } },
      { type: 'message_end', stop_reason: 'end_turn', ...usage },
    ])
    // The entry isn't one of the responses.
    expect(await run(script, { turn: 1 })).toEqual([
      { type: 'text_delta', text: 'Two.' },
      { type: 'block', block: { type: 'text', text: 'Two.' } },
      { type: 'message_end', stop_reason: 'end_turn' },
    ])
  })

  it("reports what a request took before its entry's response", async () => {
    const script: MockScript = [
      {
        type: 'agent',
        content: 'One.',
        usage: { inputTokens: 40, outputTokens: 3, cacheReadInputTokens: 900 },
      },
    ]
    const events = await run(script, { turn: 0 })
    expect(events[0]).toEqual({
      type: 'message_start',
      inputTokens: 40,
      cacheReadInputTokens: 900,
    })
    expect(events.at(-1)).toMatchObject({
      type: 'message_end',
      inputTokens: 40,
      outputTokens: 3,
      cacheReadInputTokens: 900,
    })
  })

  it('answers a request for a summary without an entry for it', async () => {
    const events = await run([{ type: 'agent', content: 'One.' }], {
      purpose: 'summary',
    })
    expect(events).toEqual([
      {
        type: 'block',
        block: { type: 'text', text: 'The summary of the conversation.' },
      },
      { type: 'message_end', stop_reason: 'end_turn' },
    ])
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

  // The server either has an image's bytes or says that it's gone: a request
  // that names one without them is a fault that the E2E specs then see.
  describe('a request that names an image', () => {
    const ref = (id: string) => ({ id, width: 40, height: 30 })
    const images = (id: string) => (id === 'a' ? 'Ynl0ZXM=' : undefined)
    const withResult = (extra: Record<string, unknown>): GenericMessage[] => [
      {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: 't1', content: '{}', ...extra },
        ],
      },
    ]

    it('fails without the bytes of an image of a message', async () => {
      const messages: GenericMessage[] = [
        { role: 'user', content: [{ type: 'image', ...ref('b') }] },
      ]
      await expect(run([], { messages, images })).rejects.toThrow(
        'no bytes of the image "b"',
      )
    })

    it("fails without the bytes of an image of a tool's result", async () => {
      const messages = withResult({ images: [ref('a'), ref('b')] })
      await expect(run([], { messages, images })).rejects.toThrow(
        'no bytes of the image "b"',
      )
    })

    it('plays when the bytes are there, or the image is told as lost', async () => {
      const messages = withResult({
        images: [ref('a'), { ...ref('b'), lost: true }],
      })
      expect(await run([], { messages, images })).toEqual([
        { type: 'message_end', stop_reason: 'end_turn' },
      ])
    })
  })
})
