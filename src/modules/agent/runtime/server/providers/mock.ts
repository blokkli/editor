import type {
  AIProvider,
  ProviderConfig,
  StreamEvent,
  StreamOptions,
} from './types'
import type {
  GenericContentBlock,
  MockScript,
  MockUsage,
} from '../../shared/types'

/**
 * Internal turn representation derived from a script's `agent` entries.
 * The wire format is the snapshot shape (MockScript) for easy paste-from-
 * transcript; this type only exists inside the mock provider.
 */
type MockTurn = {
  text?: string
  toolUses?: Array<{
    id: string
    name: string
    input: Record<string, unknown>
  }>
  usage?: MockUsage
  /** The response reaches its output limit. */
  cutOff?: boolean
  /** The request fails after the content, with this message. */
  error?: string
  /** The provider's safeguards decline the request, after the content. */
  refused?: boolean
}

function toolUseFromBlock(
  block: Extract<GenericContentBlock, { type: 'tool_use' }>,
) {
  return {
    id: block.id,
    name: block.name,
    input: (block.input ?? {}) as Record<string, unknown>,
  }
}

function normaliseScript(script: MockScript): MockTurn[] {
  const turns: MockTurn[] = []
  for (const entry of script) {
    // An entry the server wrote itself is no response of the model.
    if (entry.type !== 'agent' || entry.harness) continue
    if (typeof entry.content === 'string') {
      turns.push({
        text: entry.content,
        usage: entry.usage,
        cutOff: entry.cutOff,
        error: entry.error,
        refused: entry.refused,
      })
      continue
    }
    const textParts: string[] = []
    const toolUses: MockTurn['toolUses'] = []
    for (const block of entry.content) {
      if (block.type === 'text' || block.type === 'skill') {
        textParts.push(block.text)
      } else if (block.type === 'tool_use') {
        toolUses.push(toolUseFromBlock(block))
      }
    }
    turns.push({
      text: textParts.length ? textParts.join('') : undefined,
      toolUses: toolUses.length ? toolUses : undefined,
      usage: entry.usage,
      cutOff: entry.cutOff,
      error: entry.error,
      refused: entry.refused,
    })
  }
  return turns
}

/**
 * Build a mock provider that replays a scripted conversation. The mock is
 * stateless across `createStream` calls: the entry to play is the request's
 * `turn`, the number of responses the model has given in the conversation so
 * far (the first entry without one, as for a field edit stream). Entries
 * marked `harness` aren't played: a transcript has them for the calls the
 * server made itself.
 *
 * When the script is exhausted (turn index >= number of agent turns in the
 * script), the provider yields a single `message_end { end_turn }` and exits,
 * which terminates the Session loop.
 *
 * An entry with `cutOff` ends with `max_tokens`: after its text, or inside
 * the last of its tool calls, which then has no block.
 * An entry with `error` ends with an `error` event in place of
 * `message_end`: the request failed after what it had written.
 * An entry with `refused` ends with `refusal` after its content: the
 * provider's safeguards declined the request.
 *
 * A `message_end` reports its entry's `usage`, if it has one, and a
 * `message_start` before the response what of it the request took: as a
 * provider that reports it when a response begins.
 *
 * A request for a summary (`purpose`) is answered with the script's `summary`
 * entry, or with a fixed sentence: it's no response of the conversation, so
 * it doesn't take an entry of the script's turns.
 */
/**
 * The beginning of a response whose entry has a usage: what the request
 * took, before anything of the response.
 */
function* began(usage: MockUsage | undefined): Iterable<StreamEvent> {
  if (usage?.inputTokens === undefined) return
  yield {
    type: 'message_start',
    inputTokens: usage.inputTokens,
    cacheCreationInputTokens: usage.cacheCreationInputTokens,
    cacheCreation1hInputTokens: usage.cacheCreation1hInputTokens,
    cacheReadInputTokens: usage.cacheReadInputTokens,
  }
}

/**
 * An image without its bytes is an error of the server: it either has them,
 * or says in the image's place that it's gone.
 */
function assertImages({ messages, images }: StreamOptions): void {
  for (const { content } of messages) {
    if (typeof content === 'string') continue
    for (const block of content) {
      const named =
        block.type === 'image'
          ? [block]
          : block.type === 'tool_result'
            ? (block.images ?? []).filter((image) => !image.lost)
            : []
      for (const { id } of named) {
        if (images?.(id)) continue
        throw new Error(`The request has no bytes of the image "${id}".`)
      }
    }
  }
}

export function createMockProvider(script: MockScript): AIProvider {
  const agentTurns = normaliseScript(script)
  const summary = script.find((entry) => entry.type === 'summary')

  return {
    name: 'mock',
    // As the current models: the tests run the main path.
    capabilities: () => ({
      deferredTools: true,
      systemMessages: true,
      thinking: true,
    }),
    async *createStream(
      _config: ProviderConfig,
      options: StreamOptions,
    ): AsyncIterable<StreamEvent> {
      if (options.signal?.aborted) return
      assertImages(options)

      if (options.purpose === 'summary') {
        yield* began(summary?.usage)
        yield {
          type: 'block',
          block: {
            type: 'text',
            text: summary?.content ?? 'The summary of the conversation.',
          },
        }
        yield {
          type: 'message_end',
          stop_reason: 'end_turn',
          ...summary?.usage,
        }
        return
      }

      const turn = agentTurns[options.turn ?? 0]

      if (!turn) {
        yield { type: 'message_end', stop_reason: 'end_turn' }
        return
      }

      yield* began(turn.usage)

      if (turn.text) {
        if (options.signal?.aborted) return
        yield { type: 'text_delta', text: turn.text }
        yield { type: 'block', block: { type: 'text', text: turn.text } }
      }

      const calls = turn.toolUses ?? []
      for (const [index, tu] of calls.entries()) {
        if (options.signal?.aborted) return
        yield { type: 'tool_use_start', id: tu.id, name: tu.name }
        // The limit is reached while the last call's input is written: the
        // call is never complete.
        if (turn.cutOff && index === calls.length - 1) break
        yield { type: 'block', block: { type: 'tool_use', ...tu } }
      }

      if (options.signal?.aborted) return
      if (turn.error) {
        yield { type: 'error', error: new Error(turn.error) }
        return
      }
      if (turn.refused) {
        yield {
          type: 'message_end',
          stop_reason: 'refusal',
          refusalCategory: null,
          ...turn.usage,
        }
        return
      }
      yield {
        type: 'message_end',
        stop_reason: turn.cutOff
          ? 'max_tokens'
          : calls.length
            ? 'tool_use'
            : 'end_turn',
        ...turn.usage,
      }
    },
  }
}
