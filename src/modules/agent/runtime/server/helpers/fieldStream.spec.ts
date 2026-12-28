import { describe, expect, it } from 'vitest'
import { fieldStreamEvents, type FieldStreamEvent } from './fieldStream'
import { createUsageTurn } from './models'
import type { StreamEvent } from '../providers/types'

const FIELDS = [
  { uuid: 'a', fieldName: 'field_title' },
  { uuid: 'b', fieldName: 'field_text' },
  { uuid: 'c', fieldName: 'field_text' },
]

async function* streamOf(events: StreamEvent[]): AsyncIterable<StreamEvent> {
  yield* events
}

/** The usage of a response's end, as the route makes it. */
const usageOf = (end: { inputTokens?: number; outputTokens?: number }) =>
  createUsageTurn(end, null)

/** What the editor gets for a response of these stream events. */
async function sent(events: StreamEvent[]): Promise<FieldStreamEvent[]> {
  const result: FieldStreamEvent[] = []
  for await (const event of fieldStreamEvents(
    streamOf(events),
    FIELDS,
    usageOf,
  )) {
    result.push(event)
  }
  return result
}

/**
 * The events' names, with the field each is for. Deltas in a row count once:
 * how many there are depends on how the text arrives.
 */
const names = (events: FieldStreamEvent[]) =>
  events
    .map(({ event, data }) =>
      'uuid' in data ? `${event} ${data.uuid}` : event,
    )
    .filter((name, index, all) => name !== all[index - 1])

describe('fieldStreamEvents', () => {
  it('sends the edits of each field, then done with the usage', async () => {
    const events = await sent([
      {
        type: 'text_delta',
        text: '[[[FIELD:0]]]\n[[[FULL]]]\nA new title\n[[[FIELD:1]]]\n[[[SEARCH]]]\nold\n[[[REPLACE]]]\nnew',
      },
      {
        type: 'message_end',
        stop_reason: 'end_turn',
        inputTokens: 100,
        outputTokens: 20,
      },
    ])

    expect(names(events)).toEqual([
      'field_start a',
      'field_delta a',
      'field_end a',
      'field_start b',
      'replace_delta b',
      // The response ended: its last field is complete.
      'operation_end b',
      'field_end b',
      'done',
    ])
    expect(events.at(-1)).toEqual({
      event: 'done',
      data: { usage: usageOf({ inputTokens: 100, outputTokens: 20 }) },
    })
  })

  it("ends a fully rewritten field with its whole text, a patched one's without", async () => {
    const events = await sent([
      {
        type: 'text_delta',
        text: '[[[FIELD:0]]]\n[[[FULL]]]\nA new title\n[[[FIELD:1]]]\n[[[SEARCH]]]\nold\n[[[REPLACE]]]\nnew\n[[[FIELD:2]]]\n[[[FULL]]]\n<p>A new text.</p>\n',
      },
      { type: 'message_end', stop_reason: 'end_turn' },
    ])

    // Without the line break that separates a text from what follows: the
    // editor stores this value.
    expect(events.filter((e) => e.event === 'field_end')).toStrictEqual([
      {
        event: 'field_end',
        data: { uuid: 'a', fieldName: 'field_title', value: 'A new title' },
      },
      { event: 'field_end', data: { uuid: 'b', fieldName: 'field_text' } },
      {
        event: 'field_end',
        data: {
          uuid: 'c',
          fieldName: 'field_text',
          value: '<p>A new text.</p>',
        },
      },
    ])
  })

  it('leaves the field open that the output limit cut off', async () => {
    const events = await sent([
      {
        type: 'text_delta',
        text: '[[[FIELD:0]]]\n[[[FULL]]]\nA new title\n[[[FIELD:1]]]\n[[[FULL]]]\nA long text that goes on\n',
      },
      { type: 'text_delta', text: 'and on and' },
      {
        type: 'message_end',
        stop_reason: 'max_tokens',
        inputTokens: 100,
        outputTokens: 64000,
      },
    ])

    // The second field has no end: its text isn't complete. The third was
    // never reached.
    expect(names(events)).toEqual([
      'field_start a',
      'field_delta a',
      'field_end a',
      'field_start b',
      'field_delta b',
      'done',
    ])
    expect(events.at(-1)).toEqual({
      event: 'done',
      data: {
        usage: usageOf({ inputTokens: 100, outputTokens: 64000 }),
        cutOff: true,
      },
    })
  })

  it('leaves a replacement open that the output limit cut off', async () => {
    const events = await sent([
      {
        type: 'text_delta',
        text: '[[[FIELD:1]]]\n[[[SEARCH]]]\nfirst\n[[[REPLACE]]]\nFirst\n[[[SEARCH]]]\nsecond\n[[[REPLACE]]]\nThe second, which goes on\n',
      },
      { type: 'text_delta', text: 'and on' },
      { type: 'message_end', stop_reason: 'max_tokens' },
    ])

    // The first replacement is complete. The second isn't, and neither is
    // the field: more replacements could have followed.
    expect(names(events)).toEqual([
      'field_start b',
      'replace_delta b',
      'operation_end b',
      'replace_delta b',
      'done',
    ])
    expect(events.at(-1)).toEqual({ event: 'done', data: { cutOff: true } })
  })

  it('leaves the field open when the provider reports an error', async () => {
    const events = await sent([
      {
        type: 'text_delta',
        text: '[[[FIELD:0]]]\n[[[FULL]]]\nA new title\n[[[FIELD:1]]]\n[[[FULL]]]\nA long text that goes on\n',
      },
      { type: 'text_delta', text: 'and on and' },
      { type: 'error', error: new Error('Overloaded') },
    ])

    // The second field has no end, and the stream none either: it failed.
    expect(names(events)).toEqual([
      'field_start a',
      'field_delta a',
      'field_end a',
      'field_start b',
      'field_delta b',
      'error',
    ])
    expect(events.at(-1)).toEqual({
      event: 'error',
      data: { message: 'Overloaded' },
    })
  })

  it("leaves the field open when the provider's stream throws", async () => {
    async function* failing(): AsyncIterable<StreamEvent> {
      yield {
        type: 'text_delta',
        text: '[[[FIELD:0]]]\n[[[FULL]]]\nA new title\n[[[FIELD:1]]]\n[[[FULL]]]\nA long text that goes on\n',
      }
      yield { type: 'text_delta', text: 'and on and' }
      throw new Error('Connection reset')
    }
    const events: FieldStreamEvent[] = []
    for await (const event of fieldStreamEvents(failing(), FIELDS, usageOf)) {
      events.push(event)
    }

    expect(names(events)).toEqual([
      'field_start a',
      'field_delta a',
      'field_end a',
      'field_start b',
      'field_delta b',
      'error',
    ])
    expect(events.at(-1)).toEqual({
      event: 'error',
      data: { message: 'Connection reset' },
    })
  })

  it('leaves the field open when the provider declines the request', async () => {
    const events = await sent([
      {
        type: 'text_delta',
        text: '[[[FIELD:0]]]\n[[[FULL]]]\nA new title\n[[[FIELD:1]]]\n[[[FULL]]]\nA long te',
      },
      {
        type: 'message_end',
        stop_reason: 'refusal',
        refusalCategory: 'cyber',
        inputTokens: 100,
        outputTokens: 5,
      },
    ])

    // The second field has no end: half a text isn't its new text. And the
    // stream has none either: a response without edits would mean that
    // nothing needs a change.
    expect(names(events)).toEqual([
      'field_start a',
      'field_delta a',
      'field_end a',
      'field_start b',
      'error',
    ])
    // What it wrote until then is billed.
    expect(events.at(-1)).toEqual({
      event: 'error',
      data: {
        message: "The model's provider declined the request.",
        refused: true,
        usage: usageOf({ inputTokens: 100, outputTokens: 5 }),
      },
    })
  })

  it('says that the provider declined a request before any output', async () => {
    const events = await sent([
      { type: 'message_end', stop_reason: 'refusal', refusalCategory: null },
    ])

    expect(events).toEqual([
      {
        event: 'error',
        data: {
          message: "The model's provider declined the request.",
          refused: true,
        },
      },
    ])
  })

  it('says nothing of a limit that a response did not reach', async () => {
    const events = await sent([
      { type: 'text_delta', text: '[[[FIELD:0]]]\n[[[FULL]]]\nA new title' },
      { type: 'message_end', stop_reason: 'end_turn' },
    ])

    expect(events.at(-1)).toEqual({ event: 'done', data: {} })
    expect(events.at(-1)?.data).not.toMatchObject({
      cutOff: expect.anything(),
    })
  })

  /**
   * A complete response leaves out the fields that need no change. One that
   * wrote something else than an edit of a field of the request looks the
   * same to the editor, unless it's told: no field gets an event.
   */
  describe('a response with text that is no edit of a field', () => {
    const done = async (text: string) =>
      (
        await sent([
          { type: 'text_delta', text },
          { type: 'message_end', stop_reason: 'end_turn' },
        ])
      ).at(-1)

    it('says nothing when every part of it is an edit', async () => {
      expect(await done('[[[FIELD:0]]]\n[[[FULL]]]\nA new title')).toEqual({
        event: 'done',
        data: {},
      })
    })

    it('says nothing of a response that is empty', async () => {
      expect(await done('')).toEqual({ event: 'done', data: {} })
    })

    it.each([
      ['has no marker', 'The title is fine as it is.'],
      ['writes a field without its mode', '[[[FIELD:0]]]\nA new title'],
      ['writes a mode without its field', '[[[FULL]]]\nA new title'],
      [
        'writes a field that was not asked for',
        '[[[FIELD:3]]]\n[[[FULL]]]\nA new title',
      ],
      [
        'counts its fields from one',
        '[[[FIELD:1]]]\n[[[FULL]]]\nA new title\n[[[FIELD:2]]]\n[[[FULL]]]\n<p>One</p>\n[[[FIELD:3]]]\n[[[FULL]]]\n<p>Two</p>',
      ],
    ])('says so when the response %s', async (_what, text) => {
      expect(await done(text)).toEqual({
        event: 'done',
        data: { unusedText: true },
      })
    })

    it('sends no event for a field that was not asked for', async () => {
      const events = await sent([
        {
          type: 'text_delta',
          text: '[[[FIELD:0]]]\n[[[FULL]]]\nA new title\n[[[FIELD:7]]]\n[[[FULL]]]\nAnother',
        },
        { type: 'message_end', stop_reason: 'end_turn' },
      ])

      expect(names(events)).toEqual([
        'field_start a',
        'field_delta a',
        'field_end a',
        'done',
      ])
      expect(events.at(-1)?.data).toEqual({ unusedText: true })
    })

    it('leaves it to the limit when the response was cut off', async () => {
      const events = await sent([
        { type: 'text_delta', text: 'The title is fine as it' },
        { type: 'message_end', stop_reason: 'max_tokens' },
      ])

      expect(events.at(-1)).toEqual({ event: 'done', data: { cutOff: true } })
    })
  })
})
