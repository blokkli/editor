import {
  FieldStreamParser,
  type ParserEvent,
} from '../classes/FieldStreamParser'
import type { StreamEvent } from '../providers/types'
import type { UsageTurn } from '../../shared/types'
import { REFUSED_MESSAGE } from './refusal'

/** A field of a field edit stream's request. */
type StreamField = { uuid: string; fieldName: string }

/**
 * An event of a field edit stream, as the route writes it to the editor
 * (server-sent events).
 */
export type FieldStreamEvent =
  | { event: 'field_start'; data: StreamField & { mode: 'full' | 'patch' } }
  | { event: 'field_delta'; data: StreamField & { value: string } }
  | {
      event: 'replace_delta'
      data: StreamField & { search: string; value: string }
    }
  | {
      event: 'operation_end'
      data: StreamField & { search: string; replace: string }
    }
  /**
   * `value`: the whole text of a field that was written in full, which the
   * editor keeps. The deltas are what is shown meanwhile.
   */
  | { event: 'field_end'; data: StreamField & { value?: string } }
  /**
   * The request failed. Nothing follows, and the open field stays open.
   * `refused`: the provider's safeguards declined it, and the same request
   * would be declined again. What it took until then is its `usage`.
   */
  | {
      event: 'error'
      data: { message: string; refused?: true; usage?: UsageTurn }
    }
  | {
      event: 'done'
      data: {
        usage?: UsageTurn
        /**
         * The response reached its output limit. The field it was writing
         * has no `field_end`: its text isn't complete. A field without a
         * `field_start` may be one the response never got to.
         */
        cutOff?: true
        /**
         * The complete response had text that became no edit of a field of
         * the request: it had no marker, a field's text without its mode, or
         * an edit of a field that wasn't asked for. A field without a
         * `field_start` may then be one that the response meant to change,
         * not one that it left out.
         */
        unusedText?: true
      }
    }

/**
 * The parser's events, each for the field at its index of the request.
 * Returns whether one was for a field that the request doesn't have: it is
 * dropped.
 */
function* ofFields(
  events: ParserEvent[],
  fields: StreamField[],
): Generator<FieldStreamEvent, boolean> {
  let dropped = false
  for (const event of events) {
    const field = fields[event.index]
    if (!field) {
      dropped = true
      continue
    }
    const { uuid, fieldName } = field

    switch (event.type) {
      case 'field_start':
        yield {
          event: 'field_start',
          data: { uuid, fieldName, mode: event.mode },
        }
        break
      case 'full_delta':
        yield {
          event: 'field_delta',
          data: { uuid, fieldName, value: event.value },
        }
        break
      case 'replace_delta':
        yield {
          event: 'replace_delta',
          data: { uuid, fieldName, search: event.search, value: event.value },
        }
        break
      case 'operation_end':
        yield {
          event: 'operation_end',
          data: {
            uuid,
            fieldName,
            search: event.search,
            replace: event.replace,
          },
        }
        break
      case 'field_end':
        yield {
          event: 'field_end',
          data:
            event.value === undefined
              ? { uuid, fieldName }
              : { uuid, fieldName, value: event.value },
        }
        break
    }
  }
  return dropped
}

/**
 * What a field edit stream sends to the editor, for a model's response to
 * the request of `fields`: the edits of each field as they're written, then
 * `done` with the response's usage (`usageOf` makes it of the response's
 * end).
 *
 * A response that reaches its output limit ends in the middle of a field.
 * That field isn't closed, and `done` says that the response was cut off:
 * the editor must not take half a text for a whole one, nor a field that
 * was never reached for one that needs no change.
 *
 * The same holds for a request that fails, whether the provider reports the
 * error or its stream throws: the field stays open, and the stream ends
 * with `error` in place of `done`. And for a request that the provider's
 * safeguards declined (`helpers/refusal.ts`): what it wrote is a part of a
 * text at most, and a response without edits would mean that nothing needs
 * a change.
 *
 * A complete response leaves out the fields that need no change. `done` says
 * when it also had text that became no edit of a field (`unusedText`): the
 * editor can't tell otherwise that something was meant and lost.
 */
export async function* fieldStreamEvents(
  stream: AsyncIterable<StreamEvent>,
  fields: StreamField[],
  usageOf: (
    end: Extract<StreamEvent, { type: 'message_end' }>,
  ) => UsageTurn | undefined,
  signal?: AbortSignal,
): AsyncGenerator<FieldStreamEvent> {
  const parser = new FieldStreamParser()
  let usage: UsageTurn | undefined
  let cutOff = false
  let refused = false
  // Whether an edit was for a field that the request doesn't have.
  let dropped = false

  try {
    for await (const event of stream) {
      if (signal?.aborted) break

      if (event.type === 'text_delta') {
        dropped = (yield* ofFields(parser.feed(event.text), fields)) || dropped
      }

      if (event.type === 'message_end') {
        usage = usageOf(event) ?? usage
        cutOff = event.stop_reason === 'max_tokens'
        refused = event.stop_reason === 'refusal'
      }

      if (event.type === 'error') {
        throw event.error
      }
    }
  } catch (error) {
    // The editor is gone: it stopped the request.
    if (signal?.aborted) return
    yield {
      event: 'error',
      data: { message: error instanceof Error ? error.message : String(error) },
    }
    return
  }

  if (refused) {
    yield {
      event: 'error',
      data: {
        message: REFUSED_MESSAGE,
        refused: true,
        ...(usage ? { usage } : {}),
      },
    }
    return
  }

  if (cutOff) {
    yield { event: 'done', data: { usage, cutOff } }
    return
  }

  // The field that the response was writing ends with the response.
  dropped = (yield* ofFields(parser.flush(), fields)) || dropped

  yield {
    event: 'done',
    data:
      dropped || parser.unusedText ? { usage, unusedText: true } : { usage },
  }
}
