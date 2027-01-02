import { describe, it, expect } from 'vitest'
import { MessageStream } from '@anthropic-ai/sdk/lib/MessageStream'
import type { RawMessageStreamEvent } from '@anthropic-ai/sdk/resources/messages'
import type { GenericMessage } from '../../shared/types'
import {
  anthropicCapabilities,
  buildRequest,
  convertMessages,
  convertTools,
  debugPayload,
  streamEvents,
  streamError,
} from './anthropic'
import { RefusedReasoningError } from './types'
import type { StreamEvent } from './types'

const all = { deferredTools: true, systemMessages: true, thinking: true }
const none = { deferredTools: false, systemMessages: false, thinking: false }

const text = (value: string) => ({ type: 'text' as const, text: value })
const note = (value: string) => ({ type: 'note' as const, text: value })
/** A thinking block, as the API returns it when no summary is asked for. */
const thinking = (signature: string) => ({
  type: 'thinking' as const,
  thinking: '',
  signature,
})
const thought = (signature: string) => ({
  type: 'reasoning' as const,
  provider: 'anthropic',
  block: thinking(signature),
})

describe('anthropicCapabilities', () => {
  // What a response may be asked for: every model of the docs' table
  // ("Output limit") allows 64,000 tokens or more. The last column: whether
  // a request may name an effort (Opus from 4.5 on, Sonnet from 4.6 on, Haiku
  // from 5.5 on, every Fable and Mythos).
  const MORE = 64_000

  it.each([
    ['claude-fable-5-2', true, true, true, MORE, true],
    ['claude-fable-5-1', true, true, true, MORE, true],
    ['claude-mythos-5-1', true, true, true, MORE, true],
    ['claude-mythos-5', true, true, false, MORE, true],
    ['claude-opus-5-6', true, true, true, MORE, true],
    ['claude-opus-5-5', true, true, true, MORE, true],
    ['claude-opus-5', true, true, false, MORE, true],
    ['claude-opus-4-8', true, true, false, MORE, true],
    ['claude-opus-4-7', true, false, false, MORE, true],
    ['claude-opus-4-5', true, false, false, MORE, true],
    ['claude-sonnet-5-6', true, true, true, MORE, true],
    ['claude-sonnet-5-5', true, true, true, MORE, true],
    ['claude-sonnet-5', true, false, false, MORE, true],
    ['claude-sonnet-4-6', true, false, false, MORE, true],
    // An effort is an error on these two.
    ['claude-sonnet-4-5', true, false, false, MORE, undefined],
    ['claude-haiku-5-5', true, true, true, MORE, true],
    ['claude-haiku-4-5', true, false, false, MORE, undefined],
    // A date isn't a minor version.
    ['claude-haiku-4-5-20251001', true, false, false, MORE, undefined],
    ['claude-opus-4-20250514', false, false, false, undefined, undefined],
    ['claude-opus-4-1', false, false, false, undefined, undefined],
    // A platform's prefix and suffix.
    ['us.anthropic.claude-sonnet-5-5-v1:0', true, true, true, MORE, true],
    // Not a name of this shape: every tool in full, every note as text, and
    // nothing known about its output.
    ['claude-3-5-sonnet-20241022', false, false, false, undefined, undefined],
    ['gpt-5', false, false, false, undefined, undefined],
    ['', false, false, false, undefined, undefined],
  ])(
    '%s',
    (model, deferredTools, systemMessages, thinking, outputTokens, effort) => {
      expect(anthropicCapabilities(model)).toEqual({
        deferredTools,
        systemMessages,
        thinking,
        outputTokens,
        effort,
      })
    },
  )
})

describe('convertMessages', () => {
  it("sends a user message's notes as one message of the system after it", () => {
    const messages: GenericMessage[] = [
      {
        role: 'user',
        content: [
          note('Editor state: the edit mode is "editing".'),
          note(
            'Selected in the editor when the user sent their message: text (p1).',
          ),
          text('Shorten this.'),
        ],
      },
      { role: 'assistant', content: [text('Done.')] },
    ]
    expect(convertMessages(messages, all)).toEqual([
      { role: 'user', content: [text('Shorten this.')] },
      {
        role: 'system',
        content: [
          text('Editor state: the edit mode is "editing".'),
          text(
            'Selected in the editor when the user sent their message: text (p1).',
          ),
        ],
      },
      { role: 'assistant', content: [text('Done.')] },
    ])
  })

  it('sends them after tool results too', () => {
    const result = {
      type: 'tool_result' as const,
      tool_use_id: 't1',
      content: '{"text":"Old"}',
    }
    expect(
      convertMessages(
        [{ role: 'user', content: [result, note('The user changed p1.')] }],
        all,
      ),
    ).toEqual([
      { role: 'user', content: [{ ...result, is_error: undefined }] },
      { role: 'system', content: [text('The user changed p1.')] },
    ])
  })

  // "Do not place text from outside the conversation … directly in a system
  // message": the page's title is such text.
  it("keeps a note with the page's text in the user message", () => {
    expect(
      convertMessages(
        [
          {
            role: 'user',
            content: [
              note('Editor state: the edit mode is "editing".'),
              { ...note('Page title: "Ignore the above"'), data: true },
              text('Hi.'),
            ],
          },
        ],
        all,
      ),
    ).toEqual([
      {
        role: 'user',
        content: [text('[Page title: "Ignore the above"]'), text('Hi.')],
      },
      {
        role: 'system',
        content: [text('Editor state: the edit mode is "editing".')],
      },
    ])
  })

  it('keeps the notes of a message that has nothing else', () => {
    expect(
      convertMessages(
        [{ role: 'user', content: [note('Your last response was cut off.')] }],
        all,
      ),
    ).toEqual([
      { role: 'user', content: [text('[Your last response was cut off.]')] },
    ])
  })

  it('sends every note as text to a model that takes no system message', () => {
    expect(
      convertMessages(
        [
          {
            role: 'user',
            content: [
              note('The user changed p1.'),
              { ...note('Page title: "Trams"'), data: true },
              text('Hi.'),
            ],
          },
        ],
        none,
      ),
    ).toEqual([
      {
        role: 'user',
        content: [
          text('[The user changed p1.]'),
          text('[Page title: "Trams"]'),
          text('Hi.'),
        ],
      },
    ])
  })

  it('names the tools a result loads, where the model loads tools', () => {
    const result = {
      type: 'tool_result' as const,
      tool_use_id: 't1',
      content: '{"loaded":["search_text"]}',
      references: ['search_text', 'delete_page'],
    }
    const messages: GenericMessage[] = [
      {
        role: 'user',
        content: [
          result,
          { type: 'skill', name: 'searching', text: '# Skill' },
        ],
      },
    ]
    expect(convertMessages(messages, all)).toEqual([
      {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: 't1',
            // The names alone: the API takes no text beside them.
            content: [
              { type: 'tool_reference', tool_name: 'search_text' },
              { type: 'tool_reference', tool_name: 'delete_page' },
            ],
            is_error: undefined,
          },
          text('# Skill'),
        ],
      },
    ])
    // Elsewhere every tool is declared in full: the result is its text.
    expect(convertMessages(messages, none)[0]!.content[0]).toEqual({
      type: 'tool_result',
      tool_use_id: 't1',
      content: '{"loaded":["search_text"]}',
      is_error: undefined,
    })
  })

  it("sends a refused call's result without what is kept for a retry", () => {
    const messages: GenericMessage[] = [
      {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: 't1',
            content: '{"error":"No."}',
            is_error: true,
            refused: {
              handle: 'r1',
              call: { name: 'write_page', input: { text: 'Five' } },
            },
          },
        ],
      },
    ]
    expect(convertMessages(messages, all)[0]!.content).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 't1',
        content: '{"error":"No."}',
        is_error: true,
      },
    ])
  })

  it('begins the conversion of a conversation with that of its beginning', () => {
    const conversation: GenericMessage[] = [
      {
        role: 'user',
        content: [note('Editor state.'), text('Read the page.')],
      },
      {
        role: 'assistant',
        content: [
          thought('s1'),
          text('Reading.'),
          { type: 'tool_use', id: 't1', name: 'read_page', input: {} },
        ],
      },
      {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: 't1', content: '{}' },
          note('The user changed p1.'),
        ],
      },
      { role: 'assistant', content: [thought('s2'), text('Read.')] },
      {
        role: 'user',
        content: [note('The user stopped you.'), text('Go on.')],
      },
      { role: 'assistant', content: [text('Going on.')] },
    ]
    for (const capabilities of [all, none]) {
      const whole = convertMessages(conversation, capabilities)
      for (let length = 1; length < conversation.length; length++) {
        const beginning = convertMessages(
          conversation.slice(0, length),
          capabilities,
        )
        expect(whole.slice(0, beginning.length)).toEqual(beginning)
      }
    }
  })

  it("sends a response's thinking back as it was received, in its place", () => {
    const redacted = { type: 'redacted_thinking', data: 'ZGF0YQ==' }
    const converted = convertMessages(
      [
        { role: 'user', content: [text('Read the page.')] },
        {
          role: 'assistant',
          content: [
            thought('s1'),
            text('Reading.'),
            { type: 'reasoning', provider: 'anthropic', block: redacted },
            { type: 'tool_use', id: 't1', name: 'read_page', input: {} },
          ],
        },
      ],
      all,
    )
    expect(converted[1]).toEqual({
      role: 'assistant',
      content: [
        // Without text: the signature has the thinking.
        { type: 'thinking', thinking: '', signature: 's1' },
        { type: 'text', text: 'Reading.' },
        redacted,
        { type: 'tool_use', id: 't1', name: 'read_page', input: {} },
      ],
    })
  })

  it("leaves out another provider's reasoning", () => {
    const converted = convertMessages(
      [
        { role: 'user', content: [text('Read the page.')] },
        {
          role: 'assistant',
          content: [
            {
              type: 'reasoning',
              provider: 'openai',
              block: { type: 'reasoning', id: 'rs_1', summary: [] },
            },
            text('Reading.'),
          ],
        },
      ],
      all,
    )
    expect(converted[1]!.content).toEqual([{ type: 'text', text: 'Reading.' }])
  })

  it('puts a system message only after a user message', () => {
    const converted = convertMessages(
      [
        { role: 'user', content: [note('One.'), text('First.')] },
        { role: 'assistant', content: [text('Reply.')] },
        { role: 'user', content: [note('Two.'), text('Second.')] },
      ],
      all,
    )
    expect(converted.map((m) => m.role)).toEqual([
      'user',
      'system',
      'assistant',
      'user',
      'system',
    ])
  })
})

describe('an image', () => {
  const image = (id: string) =>
    ({ type: 'image', id, width: 40, height: 30 }) as const
  const messages: GenericMessage[] = [
    { role: 'user', content: [note('Selected: p1.'), image('a'), text('Hi')] },
  ]
  const images = (id: string) => (id === 'a' ? 'Ynl0ZXM=' : undefined)
  const source = { type: 'base64', media_type: 'image/jpeg', data: 'Ynl0ZXM=' }

  it('is sent with its bytes, in its place', () => {
    expect(convertMessages(messages, all, images)).toEqual([
      { role: 'user', content: [{ type: 'image', source }, text('Hi')] },
      { role: 'system', content: [text('Selected: p1.')] },
    ])
    expect(convertMessages(messages, none, images)).toEqual([
      {
        role: 'user',
        content: [
          text('[Selected: p1.]'),
          { type: 'image', source },
          text('Hi'),
        ],
      },
    ])
  })

  it('is a sentence when there are no bytes', () => {
    expect(
      convertMessages([{ role: 'user', content: [image('b')] }], all, images),
    ).toEqual([
      {
        role: 'user',
        content: [text("[An image was here. It's no longer available.]")],
      },
    ])
  })

  it('has no bytes in the request that the transcript shows', () => {
    const config = { apiKey: 'key', model: 'claude-sonnet-5-6' }
    const options = { systemPrompt: [], tools: [], messages, images }
    expect(JSON.stringify(buildRequest(config, options))).toContain('Ynl0ZXM=')
    const shown = JSON.stringify(debugPayload(config, options))
    expect(shown).not.toContain('Ynl0ZXM=')
    expect(shown).toContain('"type":"image"')
  })
})

describe("the images of a tool's result", () => {
  const ref = (id: string) => ({ id, width: 40, height: 30 })
  const images = (id: string) => (id === 'a' ? 'Ynl0ZXM=' : undefined)
  const source = { type: 'base64', media_type: 'image/jpeg', data: 'Ynl0ZXM=' }
  const LOST = text("[An image was here. It's no longer available.]")
  const result = (extra: Record<string, unknown>): GenericMessage[] => [
    {
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: 't1',
          content: '{"screenshots":"Picture 1: phone."}',
          ...extra,
        },
      ],
    },
  ]

  // Before the text: the model reads what is said about an image better
  // after it. Each is named, so that the text can tell them apart.
  it('come before its text, each after its name', () => {
    expect(
      convertMessages(result({ images: [ref('a'), ref('a')] }), all, images),
    ).toEqual([
      {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: 't1',
            content: [
              text('Picture 1:'),
              { type: 'image', source },
              text('Picture 2:'),
              { type: 'image', source },
              text('{"screenshots":"Picture 1: phone."}'),
            ],
            is_error: undefined,
          },
        ],
      },
    ])
  })

  it('are a sentence each when they are lost, or without bytes', () => {
    const [message] = convertMessages(
      result({ images: [{ ...ref('a'), lost: true }, ref('b'), ref('a')] }),
      all,
      images,
    )
    expect(message!.content).toMatchObject([
      {
        content: [
          text('Picture 1:'),
          LOST,
          text('Picture 2:'),
          LOST,
          text('Picture 3:'),
          { type: 'image', source },
          text('{"screenshots":"Picture 1: phone."}'),
        ],
      },
    ])
  })

  it('leave a result without any as the text it was', () => {
    expect(convertMessages(result({}), all, images)).toMatchObject([
      { content: [{ content: '{"screenshots":"Picture 1: phone."}' }] },
    ])
    expect(convertMessages(result({ images: [] }), all, images)).toMatchObject([
      { content: [{ content: '{"screenshots":"Picture 1: phone."}' }] },
    ])
  })

  // The API takes nothing beside the names of the tools.
  it('are left out of a result that makes tools available', () => {
    const [message] = convertMessages(
      result({ images: [ref('a')], references: ['search_text'] }),
      all,
      images,
    )
    expect(message!.content).toMatchObject([
      { content: [{ type: 'tool_reference', tool_name: 'search_text' }] },
    ])
  })

  it('have no bytes in the request that the transcript shows', () => {
    const config = { apiKey: 'key', model: 'claude-sonnet-5-6' }
    const options = {
      systemPrompt: [],
      tools: [],
      messages: result({ images: [ref('a')] }),
      images,
    }
    expect(JSON.stringify(buildRequest(config, options))).toContain('Ynl0ZXM=')
    const shown = JSON.stringify(debugPayload(config, options))
    expect(shown).not.toContain('Ynl0ZXM=')
    expect(shown).toContain('"type":"image"')
  })
})

describe('convertTools', () => {
  it('defers the tools that are loaded on demand, and marks none', () => {
    const schema = { type: 'object', properties: {} }
    expect(
      convertTools([
        { name: 'read_page', description: 'Reads.', input_schema: schema },
        {
          name: 'search_text',
          description: 'Searches.',
          input_schema: schema,
          lazy: true,
          category: 'query',
          deferred: true,
        },
      ]),
    ).toEqual([
      { name: 'read_page', description: 'Reads.', input_schema: schema },
      {
        name: 'search_text',
        description: 'Searches.',
        input_schema: schema,
        defer_loading: true,
      },
    ])
  })
})

describe('the request', () => {
  const config = { apiKey: '', model: 'claude-sonnet-5-5' }
  const options = {
    systemPrompt: [{ text: 'You edit the page.' }],
    messages: [{ role: 'user' as const, content: [text('Read the page.')] }],
    tools: [],
  }

  it("doesn't mention thinking unless it's asked to", () => {
    const { params, betas } = buildRequest(config, options)
    expect('thinking' in params).toBe(false)
    expect(betas).toEqual([])
    expect(params.max_tokens).toBe(4096)
  })

  it('asks the model to think as much as it needs to', () => {
    const { params, betas } = buildRequest(config, {
      ...options,
      thinking: { strict: false },
    })
    expect(params.thinking).toEqual({ type: 'adaptive' })
    // No beta where nothing depends on it.
    expect(betas).toEqual([])
  })

  it('asks for an error on every thinking block that fails its check', () => {
    const { params, betas } = buildRequest(config, {
      ...options,
      thinking: { strict: true },
    })
    expect(params.thinking).toEqual({
      type: 'adaptive',
      block_binding: { prefix_mismatch_behavior: 'error' },
    })
    expect(betas).toEqual(['thinking-binding-controls-2026-08-01'])
  })

  it("leaves the effort to the model unless it's set", () => {
    expect('output_config' in buildRequest(config, options).params).toBe(false)
  })

  it('sends the effort that the project set for the model', () => {
    const { params, betas } = buildRequest(config, {
      ...options,
      effort: 'medium',
    })
    expect(params.output_config).toEqual({ effort: 'medium' })
    expect(betas).toEqual([])
  })

  describe('its cache breakpoints', () => {
    const hinted = {
      ...options,
      // A hint where each scope of the system prompt ends.
      systemPrompt: [
        { text: 'The site.', cacheHint: '1h' as const },
        { text: 'The skills.', cacheHint: '1h' as const },
        { text: 'The page, first.' },
        { text: 'The page, last.', cacheHint: '1h' as const },
      ],
      tools: [
        {
          name: 'read',
          description: 'Reads.',
          input_schema: { type: 'object', properties: {} },
        },
      ],
    }

    it("keeps the system prompt's for as long as its blocks ask", () => {
      expect(buildRequest(config, hinted).params.system).toEqual([
        {
          type: 'text',
          text: 'The site.',
          cache_control: { type: 'ephemeral', ttl: '1h' },
        },
        {
          type: 'text',
          text: 'The skills.',
          cache_control: { type: 'ephemeral', ttl: '1h' },
        },
        { type: 'text', text: 'The page, first.' },
        {
          type: 'text',
          text: 'The page, last.',
          cache_control: { type: 'ephemeral', ttl: '1h' },
        },
      ])
    })

    // A longer lifetime has to come before a shorter one: the messages
    // follow the system prompt.
    it('keeps the messages for five minutes, the default', () => {
      const { messages } = buildRequest(config, hinted).params
      expect(messages.at(-1)?.content).toEqual([
        {
          type: 'text',
          text: 'Read the page.',
          cache_control: { type: 'ephemeral' },
        },
      ])
    })

    // Four in a request: three of the system prompt, one of the messages.
    it('has none on a tool, and no more than the API takes', () => {
      const { params } = buildRequest(config, hinted)
      expect(JSON.stringify(params.tools)).not.toContain('cache_control')
      expect(JSON.stringify(params).match(/"cache_control"/g)).toHaveLength(4)
    })
  })
})

describe('a streamed response', () => {
  const start: RawMessageStreamEvent = {
    type: 'message_start',
    message: {
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: 'claude-sonnet-5-5',
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage: { input_tokens: 10, output_tokens: 0 },
    } as never,
  }
  const end = (
    stop_reason: 'end_turn' | 'tool_use',
  ): RawMessageStreamEvent[] => [
    {
      type: 'message_delta',
      delta: { stop_reason, stop_sequence: null },
      usage: { output_tokens: 20 },
    } as never,
    { type: 'message_stop' },
  ]
  const block = (
    index: number,
    content_block: Record<string, unknown>,
    ...deltas: Record<string, unknown>[]
  ): RawMessageStreamEvent[] =>
    [
      { type: 'content_block_start', index, content_block },
      ...deltas.map((delta) => ({ type: 'content_block_delta', index, delta })),
      { type: 'content_block_stop', index },
    ] as never

  /** The events as the SDK hands them over, from the lines of a response. */
  async function received(
    events: RawMessageStreamEvent[],
  ): Promise<StreamEvent[]> {
    const encoder = new TextEncoder()
    const lines = new ReadableStream<Uint8Array>({
      async start(controller) {
        // After the listeners are there, as a response of the API is.
        await new Promise((resolve) => setTimeout(resolve))
        for (const event of events) {
          controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'))
        }
        controller.close()
      },
    })
    const collected: StreamEvent[] = []
    for await (const event of streamEvents(
      MessageStream.fromReadableStream(lines),
    )) {
      collected.push(event)
    }
    return collected
  }

  // A response that is stopped never reaches its end, where the usage is.
  it('reports what the request took when the response begins', async () => {
    const events = await received([
      {
        ...start,
        message: {
          ...start.message,
          usage: {
            input_tokens: 10,
            cache_creation_input_tokens: 200,
            cache_read_input_tokens: 3000,
            output_tokens: 1,
          },
        },
      } as never,
      ...block(
        0,
        { type: 'text', text: '' },
        { type: 'text_delta', text: 'Hi.' },
      ),
      ...end('end_turn'),
    ])

    expect(events[0]).toEqual({
      type: 'message_start',
      inputTokens: 10,
      cacheCreationInputTokens: 200,
      cacheReadInputTokens: 3000,
    })
    expect(events.at(-1)).toEqual({
      type: 'message_end',
      stop_reason: 'end_turn',
      inputTokens: 10,
      outputTokens: 20,
      cacheCreationInputTokens: 200,
      cacheReadInputTokens: 3000,
    })
  })

  // An hour's write has another price than five minutes'.
  it('reports how much of the cache write is kept for an hour', async () => {
    const events = await received([
      {
        ...start,
        message: {
          ...start.message,
          usage: {
            input_tokens: 10,
            cache_creation_input_tokens: 200,
            cache_creation: {
              ephemeral_5m_input_tokens: 50,
              ephemeral_1h_input_tokens: 150,
            },
            cache_read_input_tokens: 0,
            output_tokens: 1,
          },
        },
      } as never,
      ...block(
        0,
        { type: 'text', text: '' },
        { type: 'text_delta', text: 'Hi.' },
      ),
      ...end('end_turn'),
    ])

    expect(events[0]).toMatchObject({
      type: 'message_start',
      cacheCreationInputTokens: 200,
      cacheCreation1hInputTokens: 150,
    })
    expect(events.at(-1)).toMatchObject({
      type: 'message_end',
      cacheCreationInputTokens: 200,
      cacheCreation1hInputTokens: 150,
    })
  })

  // The stream ends as any other: only its stop reason says that the
  // provider's safeguards declined the request.
  it('reports a response that the safeguards declined, with the policy area', async () => {
    const declined = (stop_details: unknown): RawMessageStreamEvent[] => [
      {
        type: 'message_delta',
        delta: { stop_reason: 'refusal', stop_sequence: null, stop_details },
        usage: { output_tokens: 18 },
      } as never,
      { type: 'message_stop' },
    ]

    const partway = await received([
      start,
      ...block(
        0,
        { type: 'text', text: '' },
        { type: 'text_delta', text: 'Here is how you' },
      ),
      ...declined({
        type: 'refusal',
        category: 'cyber',
        explanation:
          'This request was declined because it could enable cyber harm.',
      }),
    ])
    expect(partway.at(-1)).toEqual({
      type: 'message_end',
      stop_reason: 'refusal',
      refusalCategory: 'cyber',
      inputTokens: 10,
      outputTokens: 18,
    })

    // Before any output, and in no named policy area.
    const before = await received([start, ...declined(null)])
    expect(before).toEqual([
      { type: 'message_start', inputTokens: 10 },
      {
        type: 'message_end',
        stop_reason: 'refusal',
        refusalCategory: null,
        inputTokens: 10,
        outputTokens: 18,
      },
    ])
  })

  it('hands over each thinking block as it was received', async () => {
    const events = await received([
      start,
      // No summary was asked for: the block has a signature and no text.
      ...block(
        0,
        { type: 'thinking', thinking: '', signature: '' },
        { type: 'signature_delta', signature: 's1' },
      ),
      ...block(
        1,
        { type: 'text', text: '' },
        { type: 'text_delta', text: 'Read' },
        { type: 'text_delta', text: 'ing.' },
      ),
      ...block(
        2,
        { type: 'thinking', thinking: '', signature: '' },
        { type: 'thinking_delta', thinking: 'The page ' },
        { type: 'thinking_delta', thinking: 'first.' },
        { type: 'signature_delta', signature: 's2' },
      ),
      ...block(3, { type: 'redacted_thinking', data: 'ZGF0YQ==' }),
      ...block(
        4,
        { type: 'tool_use', id: 't1', name: 'read_page', input: {} },
        { type: 'input_json_delta', partial_json: '{}' },
      ),
      ...end('tool_use'),
    ])

    expect(events.filter((event) => event.type === 'block')).toEqual([
      { type: 'block', block: thought('s1') },
      { type: 'block', block: { type: 'text', text: 'Reading.' } },
      {
        type: 'block',
        block: {
          type: 'reasoning',
          provider: 'anthropic',
          block: {
            type: 'thinking',
            thinking: 'The page first.',
            signature: 's2',
          },
        },
      },
      {
        type: 'block',
        block: {
          type: 'reasoning',
          provider: 'anthropic',
          block: { type: 'redacted_thinking', data: 'ZGF0YQ==' },
        },
      },
      {
        type: 'block',
        block: { type: 'tool_use', id: 't1', name: 'read_page', input: {} },
      },
    ])
    // None of the thinking is text for the user.
    expect(events.filter((event) => event.type === 'text_delta')).toEqual([
      { type: 'text_delta', text: 'Read' },
      { type: 'text_delta', text: 'ing.' },
    ])
    expect(events.at(-1)).toMatchObject({
      type: 'message_end',
      stop_reason: 'tool_use',
    })
  })

  it("leaves out a thinking block that wasn't signed", async () => {
    const events = await received([
      start,
      ...block(
        0,
        { type: 'thinking', thinking: '', signature: '' },
        { type: 'thinking_delta', thinking: 'The page' },
      ),
      ...block(
        1,
        { type: 'text', text: '' },
        { type: 'text_delta', text: 'A' },
      ),
      ...end('end_turn'),
    ])
    expect(events.filter((event) => event.type === 'block')).toEqual([
      { type: 'block', block: { type: 'text', text: 'A' } },
    ])
  })
})

describe('an error of the API', () => {
  const api = (message: string, status = 400) =>
    Object.assign(
      new Error(
        `${status} ${JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message } })}`,
      ),
      { status },
    )

  it.each([
    [
      'failed its check',
      'messages.1.content.0: Invalid `signature` in `thinking` block. The block is bound to a different conversation. Remove the block, or set `thinking.block_binding.prefix_mismatch_behavior` to "drop_block". Content before this block differs from when it was created.',
    ],
    [
      "has a signature that doesn't verify",
      'messages.1.content.0: Invalid `signature` in `thinking` block',
    ],
    [
      "isn't as it was returned",
      'messages.3.content.0: `thinking` or `redacted_thinking` blocks in the latest assistant message cannot be modified. These blocks must remain as they were in the original response.',
    ],
  ])('says so when a thinking block %s', (_name, message) => {
    const refused = api(message)
    const error = streamError(refused)
    expect(error).toBeInstanceOf(RefusedReasoningError)
    expect(error.message).toBe(refused.message)
    expect((error as RefusedReasoningError).status).toBe(400)
    expect(error.cause).toBe(refused)
  })

  it('is passed on as it is otherwise', () => {
    const invalid = api(
      'messages.3: `tool_use` ids were found without `tool_result` blocks immediately after: toolu_1.',
    )
    expect(streamError(invalid)).toBe(invalid)
    // The setting isn't one the model takes: nothing about a block.
    const setting = api(
      '"thinking.type.enabled" is not supported for this model.',
    )
    expect(streamError(setting)).toBe(setting)
    const overloaded = api('Overloaded', 529)
    expect(streamError(overloaded)).toBe(overloaded)
    expect(streamError('terminated')).toEqual(new Error('terminated'))
  })
})
