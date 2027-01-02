import OpenAI from 'openai'
import type {
  ResponseInputContent,
  ResponseInputImage,
  ResponseInputItem,
  ResponseInputText,
  ResponseReasoningItem,
  Tool as ResponseTool,
} from 'openai/resources/responses/responses'
import type {
  AIProvider,
  GenericMessage,
  ProviderCapabilities,
  ProviderConfig,
  StreamOptions,
  StreamEvent,
} from './types'
import type { ClientToolDefinition } from '../../shared/types'
import type { ResponseCreateAndStreamParams } from 'openai/lib/responses/ResponseStream.mjs'
import { toolUseEvent } from './toolUse'
import {
  hiddenBytes,
  IMAGE_MEDIA_TYPE,
  LOST_IMAGE,
  pictureName,
} from '../helpers/images'
import type { ImageSource } from '../helpers/images'
import { noteAsText } from '../helpers/notes'

/** The name reasoning blocks of this provider are recorded under. */
const PROVIDER = 'openai'

/**
 * The content of a user's message: one text, or a list where it has images.
 */
function userContent(
  parts: ResponseInputContent[],
): string | ResponseInputContent[] {
  const texts = parts.flatMap((part) =>
    part.type === 'input_text' ? [part.text] : [],
  )
  return texts.length === parts.length ? texts.join('\n') : parts
}

/** An image with its bytes, or the sentence that stands for a lost one. */
function imagePart(
  data: string | undefined,
): ResponseInputText | ResponseInputImage {
  return data
    ? {
        type: 'input_image',
        image_url: `data:${IMAGE_MEDIA_TYPE};base64,${data}`,
        detail: 'auto',
      }
    : { type: 'input_text', text: LOST_IMAGE }
}

/**
 * Convert generic messages to OpenAI Responses API input items.
 *
 * The Responses API uses a flat list of typed input items instead of role-based
 * messages. Assistant text → EasyInputMessage, tool calls → function_call items,
 * tool results → function_call_output items.
 */
export function convertMessages(
  messages: GenericMessage[],
  images?: ImageSource,
): ResponseInputItem[] {
  const result: ResponseInputItem[] = []

  for (const msg of messages) {
    if (typeof msg.content === 'string') {
      result.push({
        role: msg.role as 'user' | 'assistant',
        content: msg.content,
      })
      continue
    }

    if (msg.role === 'assistant') {
      const textParts: string[] = []

      for (const block of msg.content) {
        if (block.type === 'text' || block.type === 'skill') {
          textParts.push(block.text)
        } else if (block.type === 'reasoning') {
          // Another provider's reasoning is nothing this API can read.
          if (block.provider !== PROVIDER) continue
          // Flush accumulated text before the reasoning item
          if (textParts.length > 0) {
            result.push({
              role: 'assistant',
              content: textParts.join('\n'),
            })
            textParts.length = 0
          }
          // The reasoning item as it was received: its encrypted content is
          // what the API needs for reasoning across requests that it doesn't
          // store (`store: false`).
          result.push(block.block as unknown as ResponseReasoningItem)
        } else if (block.type === 'tool_use') {
          // Flush accumulated text as an assistant message before the tool call
          if (textParts.length > 0) {
            result.push({
              role: 'assistant',
              content: textParts.join('\n'),
            })
            textParts.length = 0
          }
          result.push({
            type: 'function_call',
            call_id: block.id,
            name: block.name,
            arguments: JSON.stringify(block.input),
          })
        }
      }

      if (textParts.length > 0) {
        result.push({
          role: 'assistant',
          content: textParts.join('\n'),
        })
      }
    } else if (msg.role === 'user') {
      let parts: ResponseInputContent[] = []
      const addText = (text: string) => parts.push({ type: 'input_text', text })
      const flush = () => {
        if (!parts.length) return
        result.push({ role: 'user', content: userContent(parts) })
        parts = []
      }

      for (const block of msg.content) {
        if (block.type === 'text' || block.type === 'skill') {
          addText(block.text)
        } else if (block.type === 'note') {
          addText(noteAsText(block))
        } else if (block.type === 'image') {
          parts.push(imagePart(images?.(block.id)))
        } else if (block.type === 'tool_result') {
          // What comes before the tool result
          flush()
          result.push({
            type: 'function_call_output',
            call_id: block.tool_use_id,
            // The text, after the result's images if it has any: each after
            // its name, by which the text can tell them apart.
            output: block.images?.length
              ? [
                  ...block.images.flatMap((image, index) => [
                    { type: 'input_text' as const, text: pictureName(index) },
                    imagePart(image.lost ? undefined : images?.(image.id)),
                  ]),
                  { type: 'input_text', text: block.content },
                ]
              : block.content,
          })
        }
      }

      flush()
    }
  }

  return result
}

/**
 * Convert client tool definitions to OpenAI Responses API tool format.
 * Uses the flat format: { type, name, description, parameters }.
 */
function convertTools(tools: ClientToolDefinition[]): ResponseTool[] {
  return tools.map((tool) => ({
    type: 'function' as const,
    name: tool.name,
    description: tool.description ?? null,
    parameters: tool.input_schema as Record<string, unknown>,
    strict: false,
  }))
}

/**
 * OpenAI provider using the Responses API.
 */
export class OpenAIProvider implements AIProvider {
  readonly name = PROVIDER

  /**
   * None of it is built for this provider: every tool is declared in full, a
   * note is text of the user's message, and no request asks the model to
   * think. The reasoning items it returns are kept and sent back all the same.
   * A request without an effort gets `low`, so nothing needs to name one.
   */
  capabilities(): ProviderCapabilities {
    return { deferredTools: false, systemMessages: false, thinking: false }
  }

  async *createStream(
    config: ProviderConfig,
    options: StreamOptions,
  ): AsyncIterable<StreamEvent> {
    const client = new OpenAI({ apiKey: config.apiKey })

    const input = convertMessages(options.messages, options.images)
    const tools = convertTools(options.tools)
    const instructions = options.systemPrompt.map((b) => b.text).join('\n\n')

    const requestParams: ResponseCreateAndStreamParams = {
      model: config.model,
      instructions,
      input,
      tools: tools.length > 0 ? tools : undefined,
      max_output_tokens: options.maxTokens ?? 4096,
      store: false,
      include: ['reasoning.encrypted_content'],
      parallel_tool_calls: false,
      reasoning: { effort: options.effort ?? 'low', summary: 'auto' },
    }

    if (import.meta.dev) {
      // Without the images' bytes.
      yield {
        type: 'debug_request',
        payload: {
          ...requestParams,
          input: convertMessages(options.messages, hiddenBytes),
        },
      }
    }

    try {
      const stream = await client.responses.create(
        { ...requestParams, stream: true },
        { signal: options.signal },
      )

      let hasFunctionCalls = false
      // The text block and the tool call that are being received: each is
      // handed over as one block when it is complete.
      let text: string | null = null
      let call: { id: string; name: string; json: string } | null = null

      const endText = function* (): Generator<StreamEvent> {
        if (text === null) return
        yield { type: 'block', block: { type: 'text', text } }
        text = null
      }
      const endCall = function* (): Generator<StreamEvent> {
        if (!call) return
        yield toolUseEvent(call.id, call.name, call.json)
        call = null
      }

      for await (const event of stream) {
        if (options.signal?.aborted) break

        switch (event.type) {
          // Text streaming
          case 'response.content_part.added':
            if (event.part.type === 'output_text') {
              text = ''
            }
            break

          case 'response.output_text.delta':
            text = (text ?? '') + event.delta
            yield { type: 'text_delta', text: event.delta }
            break

          case 'response.output_text.done':
            yield* endText()
            break

          // Refusal streaming — map to text events so the user sees the
          // refusal message instead of getting an empty/silent response.
          case 'response.refusal.delta':
            text = (text ?? '') + event.delta
            yield { type: 'text_delta', text: event.delta }
            break

          case 'response.refusal.done':
            yield* endText()
            break

          // Tool call streaming
          case 'response.output_item.added':
            if (event.item.type === 'function_call') {
              hasFunctionCalls = true
              call = {
                id: event.item.call_id,
                name: event.item.name,
                json: '',
              }
              yield { type: 'tool_use_start', id: call.id, name: call.name }
            }
            break

          case 'response.function_call_arguments.delta':
            if (call) call.json += event.delta
            break

          case 'response.function_call_arguments.done':
            yield* endCall()
            break

          // Safety net: if a function_call item completes but we still
          // have an open tool call (e.g. arguments.done was missed),
          // close it here. A reasoning item is handed over when it is
          // complete.
          case 'response.output_item.done':
            if (
              event.item.type === 'function_call' &&
              call?.id === event.item.call_id
            ) {
              yield* endCall()
            } else if (event.item.type === 'reasoning') {
              // The reasoning is part of the response: it's recorded as it
              // was received and sent back with it. Its encrypted content is
              // what the API needs for reasoning across requests that it
              // doesn't store (`store: false`).
              yield {
                type: 'block',
                block: {
                  type: 'reasoning',
                  provider: PROVIDER,
                  block: { ...event.item },
                },
              }
            }
            break

          // Completion
          case 'response.completed': {
            const usage = event.response.usage

            let stopReason: StreamEvent & { type: 'message_end' } =
              undefined as never
            if (hasFunctionCalls) {
              stopReason = buildMessageEnd('tool_use', usage)
            } else if (event.response.status === 'incomplete') {
              stopReason = buildMessageEnd('max_tokens', usage)
            } else {
              stopReason = buildMessageEnd('end_turn', usage)
            }

            yield stopReason
            break
          }

          // Truncated response (max_output_tokens, content filter).
          // Unlike response.completed, this fires when the response
          // could not finish normally. Close any open blocks and yield
          // message_end so Session.ts can continue the agent loop.
          case 'response.incomplete': {
            yield* endText()
            yield* endCall()

            const usage = event.response.usage
            const stopReason = hasFunctionCalls ? 'tool_use' : 'max_tokens'
            yield buildMessageEnd(stopReason, usage)
            break
          }

          case 'response.failed': {
            const errorMsg =
              event.response?.error?.message || 'OpenAI response failed'
            yield {
              type: 'error',
              error: new Error(errorMsg),
            }
            break
          }

          // Streaming error event (distinct from response.failed).
          case 'error':
            yield {
              type: 'error',
              error: new Error(event.message || 'OpenAI stream error'),
            }
            break

          // Lifecycle events — no action needed.
          // Lifecycle, redundant completions, audio, built-in tools,
          // image generation, server-side MCP, custom hosted tools,
          // and internal reasoning/CoT — all not used.
          case 'response.created':
          case 'response.in_progress':
          case 'response.queued':
          case 'response.content_part.done':
          case 'response.output_text.annotation.added':
          case 'response.audio.delta':
          case 'response.audio.done':
          case 'response.audio.transcript.delta':
          case 'response.audio.transcript.done':
          case 'response.code_interpreter_call.completed':
          case 'response.code_interpreter_call.in_progress':
          case 'response.code_interpreter_call.interpreting':
          case 'response.code_interpreter_call_code.delta':
          case 'response.code_interpreter_call_code.done':
          case 'response.file_search_call.completed':
          case 'response.file_search_call.in_progress':
          case 'response.file_search_call.searching':
          case 'response.web_search_call.completed':
          case 'response.web_search_call.in_progress':
          case 'response.web_search_call.searching':
          case 'response.image_generation_call.completed':
          case 'response.image_generation_call.generating':
          case 'response.image_generation_call.in_progress':
          case 'response.image_generation_call.partial_image':
          case 'response.mcp_call.completed':
          case 'response.mcp_call.failed':
          case 'response.mcp_call.in_progress':
          case 'response.mcp_call_arguments.delta':
          case 'response.mcp_call_arguments.done':
          case 'response.mcp_list_tools.completed':
          case 'response.mcp_list_tools.failed':
          case 'response.mcp_list_tools.in_progress':
          case 'response.custom_tool_call_input.delta':
          case 'response.custom_tool_call_input.done':
            console.debug('[blokkli:agent] Unhandled response event: ', event)
            break

          // The reasoning's summary: its item has it when it is complete
          // (`response.output_item.done`).
          case 'response.reasoning_summary_part.added':
          case 'response.reasoning_summary_text.delta':
          case 'response.reasoning_summary_text.done':
          case 'response.reasoning_summary_part.done':
            break

          // Internal reasoning (encrypted CoT) — not used.
          case 'response.reasoning_text.delta':
          case 'response.reasoning_text.done':
            break

          default:
            console.error(
              `[blokkli:agent] Unhandled OpenAI stream event type: ${(event as { type: string }).type}`,
            )
            break
        }
      }

      // Recovery guard: if the stream ended without a terminal event
      // (e.g. abrupt network disconnect), close any open blocks.
      yield* endText()
      yield* endCall()
    } catch (error) {
      yield { type: 'error', error: error as Error }
    }
  }
}

function buildMessageEnd(
  stopReason: 'end_turn' | 'tool_use' | 'max_tokens',
  usage: OpenAI.Responses.ResponseUsage | null | undefined,
): StreamEvent & { type: 'message_end' } {
  const cachedTokens = usage?.input_tokens_details?.cached_tokens ?? 0
  return {
    type: 'message_end',
    stop_reason: stopReason,
    // OpenAI's `input_tokens` includes cached tokens, so subtract them to emit
    // the non-cached input count. (Anthropic's `input_tokens` already excludes
    // cached tokens, so that provider emits it raw — both ultimately report the
    // same non-cached `inputTokens` semantics.)
    inputTokens: usage ? usage.input_tokens - cachedTokens : undefined,
    outputTokens: usage?.output_tokens,
    cacheReadInputTokens: cachedTokens || undefined,
  }
}

/**
 * Create an OpenAI provider instance.
 */
export function createOpenAIProvider(): AIProvider {
  return new OpenAIProvider()
}
