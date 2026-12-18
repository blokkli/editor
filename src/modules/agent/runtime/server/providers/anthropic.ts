import Anthropic from '@anthropic-ai/sdk'
import type {
  MessageParam,
  TextBlockParam,
  Tool,
} from '@anthropic-ai/sdk/resources/messages'
import type {
  AIProvider,
  GenericMessage,
  ProviderConfig,
  StreamOptions,
  StreamEvent,
} from './types'
import type { ClientToolDefinition } from '../../shared/types'
import type { SystemPromptBlock } from '../system-prompts/types'
import type { MessageStreamParams } from '@anthropic-ai/sdk/resources'
import { toolUseEvent } from './toolUse'
import { noteAsText } from '../helpers/notes'

/**
 * Convert generic messages to Anthropic's MessageParam format.
 */
function convertMessages(messages: GenericMessage[]): MessageParam[] {
  return messages.map((msg) => {
    if (typeof msg.content === 'string') {
      return {
        role: msg.role,
        content: msg.content,
      }
    }

    // Convert content blocks (skip reasoning blocks — they're OpenAI-specific)
    const content = msg.content
      .filter((block) => block.type !== 'reasoning')
      .map((block) => {
        switch (block.type) {
          case 'text':
          case 'skill':
            return { type: 'text' as const, text: block.text }
          case 'note':
            return { type: 'text' as const, text: noteAsText(block) }
          case 'tool_use':
            return {
              type: 'tool_use' as const,
              id: block.id,
              name: block.name,
              input: block.input,
            }
          case 'tool_result':
            return {
              type: 'tool_result' as const,
              tool_use_id: block.tool_use_id,
              content: block.content,
              is_error: block.is_error,
            }
        }
      })

    return {
      role: msg.role,
      content,
    }
  }) as MessageParam[]
}

/**
 * Places a cache breakpoint on the last block of the last message, so that the
 * conversation up to it is read from the cache on the next request: within a
 * turn's tool loop, every call but the newest. The fourth breakpoint, after the
 * system prompt's two and the tools' one (Anthropic allows four).
 */
function withCacheBreakpoint(messages: MessageParam[]): MessageParam[] {
  const last = messages.at(-1)
  if (!last) return messages
  const content =
    typeof last.content === 'string'
      ? [{ type: 'text' as const, text: last.content }]
      : last.content
  const block = content.at(-1)
  // An empty text block takes no breakpoint (the API refuses it).
  if (!block || (block.type === 'text' && !block.text)) return messages
  const marked = {
    ...block,
    cache_control: { type: 'ephemeral' as const },
  } as (typeof content)[number]
  return [
    ...messages.slice(0, -1),
    { ...last, content: [...content.slice(0, -1), marked] },
  ]
}

/**
 * Convert system prompt blocks to Anthropic's TextBlockParam format.
 * Blocks with cacheHint get cache_control for prompt caching.
 */
function convertSystemPrompt(blocks: SystemPromptBlock[]): TextBlockParam[] {
  return blocks.map((block) => {
    const param: TextBlockParam = { type: 'text', text: block.text }
    if (block.cacheHint) {
      ;(
        param as TextBlockParam & { cache_control?: { type: string } }
      ).cache_control = {
        type: block.cacheHint,
      }
    }
    return param
  })
}

/**
 * Convert client tool definitions to Anthropic's Tool format.
 * Places a cache_control breakpoint on the last tool so that the
 * system prompt + tools prefix is cached across turns.
 */
function convertTools(tools: ClientToolDefinition[]): Tool[] {
  return tools.map((tool, i) => {
    const converted: Tool = {
      name: tool.name,
      description: tool.description,
      input_schema: tool.input_schema as Tool['input_schema'],
    }
    if (i === tools.length - 1) {
      converted.cache_control = { type: 'ephemeral' }
    }
    return converted
  })
}

/**
 * Anthropic/Claude AI provider implementation.
 */
export class AnthropicProvider implements AIProvider {
  readonly name = 'anthropic'

  async *createStream(
    config: ProviderConfig,
    options: StreamOptions,
  ): AsyncIterable<StreamEvent> {
    const client = new Anthropic({ apiKey: config.apiKey })

    const messages = withCacheBreakpoint(convertMessages(options.messages))
    const tools = convertTools(options.tools)

    const requestParams: MessageStreamParams = {
      model: config.model,
      max_tokens: options.maxTokens ?? 4096,
      system: convertSystemPrompt(options.systemPrompt),
      messages,
      tools,
      ...(options.toolChoice === 'any'
        ? { tool_choice: { type: 'any' as const } }
        : {}),
    }

    if (import.meta.dev) {
      yield { type: 'debug_request', payload: requestParams }
    }

    // Pass the abort signal into the SDK so cancellation tears down the
    // underlying HTTP request immediately, rather than only being noticed when
    // the next stream event arrives (the in-loop `signal.aborted` poll below).
    const stream = client.messages.stream(requestParams, {
      signal: options.signal,
    })

    // Track whether a terminal `message_end` was emitted. Only `message_stop`
    // emits one; if the stream ends without it (abrupt disconnect) we emit a
    // fallback after the loop so the agent loop never hangs waiting for it.
    let messageEnded = false

    // The block that is being received. `content_block_stop` carries neither
    // its type nor its content, so both are collected here and handed over
    // as one block when it is complete.
    let open:
      | { type: 'text'; text: string }
      | { type: 'tool_use'; id: string; name: string; json: string }
      | null = null

    try {
      for await (const event of stream) {
        // Check abort signal
        if (options.signal?.aborted) {
          break
        }

        // Map Anthropic events to generic StreamEvents
        switch (event.type) {
          case 'content_block_start':
            if (event.content_block.type === 'text') {
              open = { type: 'text', text: event.content_block.text }
            } else if (event.content_block.type === 'tool_use') {
              open = {
                type: 'tool_use',
                id: event.content_block.id,
                name: event.content_block.name,
                json: '',
              }
              yield { type: 'tool_use_start', id: open.id, name: open.name }
            }
            break

          case 'content_block_delta':
            if (event.delta.type === 'text_delta' && open?.type === 'text') {
              open.text += event.delta.text
              yield { type: 'text_delta', text: event.delta.text }
            } else if (
              event.delta.type === 'input_json_delta' &&
              open?.type === 'tool_use'
            ) {
              open.json += event.delta.partial_json
            }
            break

          case 'content_block_stop':
            if (open?.type === 'text') {
              yield { type: 'block', block: open }
            } else if (open?.type === 'tool_use') {
              yield toolUseEvent(open.id, open.name, open.json)
            }
            open = null
            break

          case 'message_stop': {
            // Get stop reason and usage from the final message
            const finalMessage = await stream.finalMessage()
            yield {
              type: 'message_end',
              stop_reason: finalMessage.stop_reason as
                | 'end_turn'
                | 'tool_use'
                | 'max_tokens'
                | 'stop',
              // Anthropic's `input_tokens` already excludes cached tokens
              // (cache reads/writes are reported separately below), so it is
              // emitted raw. OpenAI's `input_tokens` includes cached tokens, so
              // that provider subtracts them — both ultimately emit the
              // non-cached input count for `inputTokens`.
              inputTokens: finalMessage.usage?.input_tokens,
              outputTokens: finalMessage.usage?.output_tokens,
              cacheCreationInputTokens:
                finalMessage.usage?.cache_creation_input_tokens ?? undefined,
              cacheReadInputTokens:
                finalMessage.usage?.cache_read_input_tokens ?? undefined,
            }
            messageEnded = true
            break
          }
        }
      }

      // Recovery guard: if the stream ended without a `message_stop` (e.g. an
      // abrupt disconnect) and we weren't aborted, emit a terminal event so the
      // agent loop terminates cleanly instead of hanging. Mirrors the OpenAI
      // provider's end-of-stream recovery.
      if (!messageEnded && !options.signal?.aborted) {
        yield { type: 'message_end', stop_reason: 'end_turn' }
      }
    } catch (error) {
      yield { type: 'error', error: error as Error }
    }
  }
}

/**
 * Create an Anthropic provider instance.
 */
export function createAnthropicProvider(): AIProvider {
  return new AnthropicProvider()
}
