import Anthropic from '@anthropic-ai/sdk'
import type { MessageStream } from '@anthropic-ai/sdk/lib/MessageStream'
import type {
  ContentBlock,
  ImageBlockParam,
  MessageParam,
  TextBlockParam,
  Tool,
} from '@anthropic-ai/sdk/resources/messages'
import { RefusedReasoningError } from './types'
import type {
  AIProvider,
  GenericContentBlock,
  GenericMessage,
  GenericReasoningBlock,
  ProviderCapabilities,
  ProviderConfig,
  StreamOptions,
  StreamEvent,
} from './types'
import type {
  ClientToolDefinition,
  GenericToolResultBlock,
} from '../../shared/types'
import type { SystemPromptBlock } from '../system-prompts/types'
import type { MessageStreamParams } from '@anthropic-ai/sdk/resources'
import { toolUseEvent } from './toolUse'
import {
  hiddenBytes,
  IMAGE_MEDIA_TYPE,
  LOST_IMAGE,
  pictureName,
} from '../helpers/images'
import type { ImageSource } from '../helpers/images'
import { noteAsText } from '../helpers/notes'

/**
 * What a response of a Claude model may be asked for, of the models that
 * allow it. Less than a model's maximum (128,000 for most): nothing the
 * agent writes needs more, and the limit is what a response that runs away
 * can cost.
 */
const OUTPUT_TOKENS = 64_000

/**
 * What Anthropic's API does with a model, read from the model's name
 * (`claude-<family>-<major>[-<minor>][-<date>]`). A name that doesn't read
 * like one gets none of it: every tool in full, every note as text, no
 * request to think, the default output limit.
 *
 * - Deferred tools and tool references: Opus, Sonnet and Haiku from 4.5 on,
 *   every Fable and Mythos ("Tool search tool", model compatibility).
 * - System messages among the messages: Opus from 4.8 on, Sonnet and Haiku
 *   from 5.5 on, every Fable and Mythos ("Mid-conversation system messages").
 * - Thinking that is bound to the request: Opus, Sonnet and Haiku from 5.5
 *   on, Fable and Mythos from 5.1 on ("Prefix checks on thinking blocks").
 * - {@link OUTPUT_TOKENS} of output: Opus, Sonnet and Haiku from 4.5 on,
 *   every Fable and Mythos ("Output limit" in "Thinking configuration": each
 *   allows 64,000 or 128,000).
 * - An effort: Opus from 4.5 on, Sonnet from 4.6 on, Haiku from 5.5 on, every
 *   Fable and Mythos ("Effort", the models it supports).
 *
 * No request forces a tool call: Opus and Sonnet from 5.5 on and Fable and
 * Mythos from 5.1 on "return a 400 error for both types regardless of
 * thinking settings" ("Forcing tool use" in "Define tools"), and a forced
 * call has no thinking.
 */
export function anthropicCapabilities(model: string): ProviderCapabilities {
  const match =
    /claude-(fable|mythos|opus|sonnet|haiku)-(\d+)(?:-(\d{1,2})(?!\d))?/.exec(
      model,
    )
  if (!match) {
    return { deferredTools: false, systemMessages: false, thinking: false }
  }
  const family = match[1]
  const version = Number(match[2]) * 100 + Number(match[3] ?? 0)
  if (family === 'fable' || family === 'mythos') {
    return {
      deferredTools: true,
      systemMessages: true,
      thinking: version > 500,
      outputTokens: OUTPUT_TOKENS,
      effort: true,
    }
  }
  const effortFrom = family === 'opus' ? 405 : family === 'sonnet' ? 406 : 505
  return {
    deferredTools: version >= 405,
    systemMessages: version >= (family === 'opus' ? 408 : 505),
    thinking: version >= 505,
    ...(version >= 405 ? { outputTokens: OUTPUT_TOKENS } : {}),
    ...(version >= effortFrom ? { effort: true } : {}),
  }
}

type BlockParam = Exclude<MessageParam['content'], string>[number]

/** The name reasoning blocks of this provider are recorded under. */
const PROVIDER = 'anthropic'

/**
 * A thinking block of a response, to be recorded: the block as the API
 * returned it, which is how it has to be sent back. Its text is empty unless
 * a summary was asked for (the signature has the thinking), so a block
 * without text is as complete as any. One without a signature was never
 * finished, and the API takes none back.
 */
function reasoningBlock(block: ContentBlock): GenericReasoningBlock | null {
  const complete =
    (block.type === 'thinking' && !!block.signature) ||
    block.type === 'redacted_thinking'
  return complete
    ? { type: 'reasoning', provider: PROVIDER, block: { ...block } }
    : null
}

function convertBlock(
  block: GenericContentBlock,
  capabilities: ProviderCapabilities,
  images?: ImageSource,
): BlockParam {
  switch (block.type) {
    case 'text':
    case 'skill':
      return { type: 'text', text: block.text }
    case 'reasoning':
      // As it was received.
      return block.block as unknown as BlockParam
    case 'note':
      return { type: 'text', text: noteAsText(block) }
    case 'image':
      return imageBlock(images?.(block.id))
    case 'tool_use':
      return {
        type: 'tool_use',
        id: block.id,
        name: block.name,
        input: block.input,
      }
    case 'tool_result':
      return {
        type: 'tool_result',
        tool_use_id: block.tool_use_id,
        // The API adds the tools' definitions where the result names them,
        // and takes no text beside the names.
        content:
          capabilities.deferredTools && block.references?.length
            ? block.references.map((name) => ({
                type: 'tool_reference' as const,
                tool_name: name,
              }))
            : resultContent(block, images),
        is_error: block.is_error,
      }
  }
}

/** An image with its bytes, or the sentence that stands for a lost one. */
function imageBlock(
  data: string | undefined,
): TextBlockParam | ImageBlockParam {
  return data
    ? {
        type: 'image',
        source: { type: 'base64', media_type: IMAGE_MEDIA_TYPE, data },
      }
    : { type: 'text', text: LOST_IMAGE }
}

/**
 * What a tool returned: its text, after its images if it has any. Each image
 * comes after its name, by which the text can tell them apart, and the text
 * last: the model reads what is said about an image better after it.
 */
function resultContent(
  block: GenericToolResultBlock,
  images?: ImageSource,
): string | (TextBlockParam | ImageBlockParam)[] {
  if (!block.images?.length) return block.content
  return [
    ...block.images.flatMap((image, index) => [
      { type: 'text' as const, text: pictureName(index) },
      imageBlock(image.lost ? undefined : images?.(image.id)),
    ]),
    { type: 'text', text: block.content },
  ]
}

/**
 * Convert generic messages to Anthropic's MessageParam format.
 *
 * The notes of a user message are sent as one message of the system right
 * after it, where the model takes one: the API allows it only there, after a
 * user message and before the model's. They are text of the user message
 * where it doesn't, when the note holds text from the page (`data`), and when
 * the message has nothing else (a message can't be empty).
 *
 * A response's thinking is sent back in its place, as it was received: the
 * API checks that it comes back after what it was produced after.
 *
 * A message converts to the same blocks whatever follows it, so the
 * conversion of a conversation begins with the conversion of its beginning.
 */
export function convertMessages(
  messages: GenericMessage[],
  capabilities: ProviderCapabilities,
  images?: ImageSource,
): MessageParam[] {
  const result: MessageParam[] = []

  for (const message of messages) {
    if (typeof message.content === 'string') {
      result.push({ role: message.role, content: message.content })
      continue
    }

    // Another provider's reasoning is nothing this API can read.
    const blocks = message.content.filter(
      (block) => block.type !== 'reasoning' || block.provider === PROVIDER,
    )
    const notes =
      message.role === 'user' && capabilities.systemMessages
        ? blocks.filter((block) => block.type === 'note').filter((n) => !n.data)
        : []
    const apart = notes.length < blocks.length ? notes : []

    result.push({
      role: message.role,
      content: blocks
        .filter((block) => block.type !== 'note' || !apart.includes(block))
        .map((block) => convertBlock(block, capabilities, images)),
    })
    if (apart.length) {
      result.push({
        role: 'system',
        content: apart.map((note) => ({ type: 'text', text: note.text })),
      })
    }
  }

  return result
}

/**
 * Places a cache breakpoint on the last block of the last message of the
 * user or the model, so that the conversation up to it is read from the cache
 * on the next request: within a turn's tool loop, every call but the newest.
 * It comes after the system prompt's breakpoints (Anthropic allows four in a
 * request) and is kept five minutes, the default: only this conversation
 * reads it, and a lifetime can't be longer than one before it.
 */
function withCacheBreakpoint(messages: MessageParam[]): MessageParam[] {
  const index = messages.findLastIndex((message) => message.role !== 'system')
  const last = messages[index]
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
  return messages.with(index, {
    ...last,
    content: [...content.slice(0, -1), marked],
  })
}

/**
 * Convert system prompt blocks to Anthropic's TextBlockParam format. A block
 * with a cache hint is a breakpoint, kept for as long as the hint says.
 */
function convertSystemPrompt(blocks: SystemPromptBlock[]): TextBlockParam[] {
  return blocks.map((block) => ({
    type: 'text',
    text: block.text,
    ...(block.cacheHint
      ? { cache_control: { type: 'ephemeral', ttl: block.cacheHint } }
      : {}),
  }))
}

/**
 * Convert client tool definitions to Anthropic's Tool format. A deferred
 * tool is declared with `defer_loading`: the model gets its definition where
 * a tool result refers to it. No tool carries a cache breakpoint (a deferred
 * one can't, and the system prompt's covers the tools before it).
 */
export function convertTools(tools: ClientToolDefinition[]): Tool[] {
  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    input_schema: tool.input_schema as Tool['input_schema'],
    ...(tool.deferred ? { defer_loading: true } : {}),
  }))
}

/**
 * The beta that lets a request say what happens with a thinking block that
 * fails the API's check.
 */
const BINDING_BETA = 'thinking-binding-controls-2026-08-01'

type RequestParams = MessageStreamParams & {
  thinking?: {
    type: 'adaptive'
    block_binding?: { prefix_mismatch_behavior: 'error' }
  }
}

/**
 * The request for a stream, and the betas it needs.
 *
 * Without `thinking`, the request doesn't mention it, and the model does what
 * it does by default. With it, the model is asked to think as much as it
 * needs to. `strict` adds that a thinking block which fails the API's check
 * (something before it changed since the model produced it) is an error:
 * without that, some models let such a block through with no error at all.
 */
export function buildRequest(
  config: ProviderConfig,
  options: StreamOptions,
): { params: RequestParams; betas: string[] } {
  const strict = !!options.thinking?.strict
  const params: RequestParams = {
    model: config.model,
    max_tokens: options.maxTokens ?? 4096,
    system: convertSystemPrompt(options.systemPrompt),
    messages: withCacheBreakpoint(
      convertMessages(
        options.messages,
        anthropicCapabilities(config.model),
        options.images,
      ),
    ),
    tools: convertTools(options.tools),
    ...(options.thinking
      ? {
          thinking: {
            type: 'adaptive' as const,
            ...(strict
              ? {
                  block_binding: { prefix_mismatch_behavior: 'error' as const },
                }
              : {}),
          },
        }
      : {}),
    // Without it, the model's own default applies.
    ...(options.effort ? { output_config: { effort: options.effort } } : {}),
  }
  return { params, betas: strict ? [BINDING_BETA] : [] }
}

/** The request as the transcript shows it: without the images' bytes. */
export function debugPayload(
  config: ProviderConfig,
  options: StreamOptions,
): RequestParams {
  return buildRequest(config, { ...options, images: hiddenBytes }).params
}

/**
 * How the API says that it refuses a thinking block which a request sends
 * back. The errors have no code: the API's documentation gives these
 * sentences to recognise them by.
 */
const REFUSED_THINKING = [
  // Something before the block changed since the model produced it. The
  // message goes on after this sentence, and its end can change.
  'The block is bound to a different conversation',
  // The block itself isn't what the API returned.
  'Invalid `signature` in `thinking` block',
  'blocks in the latest assistant message cannot be modified',
]

/**
 * An error of a request, as the loop gets it. The API's refusal of a thinking
 * block gets a type of its own: the request is valid without the thinking.
 */
export function streamError(error: unknown): Error {
  if (!(error instanceof Error)) return new Error(String(error))
  const refused =
    (error as { status?: unknown }).status === 400 &&
    REFUSED_THINKING.some((sentence) => error.message.includes(sentence))
  return refused ? new RefusedReasoningError(error) : error
}

/**
 * The events of a response, as the loop takes them.
 */
export async function* streamEvents(
  stream: MessageStream,
  signal?: AbortSignal,
): AsyncIterable<StreamEvent> {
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

  // The complete blocks as the SDK put them together, by their place in the
  // response. A thinking block is handed over as that: it's sent back as it
  // was received, and nothing of it is for the user.
  const complete = new Map<number, ContentBlock>()
  stream.on('streamEvent', (event, snapshot) => {
    if (event.type !== 'content_block_stop') return
    const block = snapshot.content[event.index]
    if (block) complete.set(event.index, block)
  })

  try {
    for await (const event of stream) {
      // Check abort signal
      if (signal?.aborted) {
        break
      }

      // Map Anthropic events to generic StreamEvents
      switch (event.type) {
        // The input side of the usage is complete here: the output's
        // comes with the response's end, which a stop doesn't reach.
        case 'message_start': {
          const usage = event.message.usage
          if (typeof usage?.input_tokens === 'number') {
            yield {
              type: 'message_start',
              inputTokens: usage.input_tokens,
              cacheCreationInputTokens:
                usage.cache_creation_input_tokens ?? undefined,
              cacheCreation1hInputTokens:
                usage.cache_creation?.ephemeral_1h_input_tokens ?? undefined,
              cacheReadInputTokens: usage.cache_read_input_tokens ?? undefined,
            }
          }
          break
        }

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

        case 'content_block_stop': {
          if (open?.type === 'text') {
            yield { type: 'block', block: open }
          } else if (open?.type === 'tool_use') {
            yield toolUseEvent(open.id, open.name, open.json)
          } else {
            const received = complete.get(event.index)
            const reasoning = received && reasoningBlock(received)
            if (reasoning) yield { type: 'block', block: reasoning }
          }
          open = null
          break
        }

        case 'message_stop': {
          // Get stop reason and usage from the final message
          const finalMessage = await stream.finalMessage()
          // The safeguards declined the request: a response as any other,
          // which only its stop reason tells apart. Its details can be
          // missing, and its category can be one that isn't known here.
          const refused = finalMessage.stop_reason === 'refusal'
          yield {
            type: 'message_end',
            stop_reason: finalMessage.stop_reason as
              | 'end_turn'
              | 'tool_use'
              | 'max_tokens'
              | 'stop'
              | 'refusal',
            ...(refused
              ? { refusalCategory: finalMessage.stop_details?.category ?? null }
              : {}),
            // Anthropic's `input_tokens` already excludes cached tokens
            // (cache reads/writes are reported separately below), so it is
            // emitted raw. OpenAI's `input_tokens` includes cached tokens, so
            // that provider subtracts them — both ultimately emit the
            // non-cached input count for `inputTokens`.
            inputTokens: finalMessage.usage?.input_tokens,
            outputTokens: finalMessage.usage?.output_tokens,
            cacheCreationInputTokens:
              finalMessage.usage?.cache_creation_input_tokens ?? undefined,
            cacheCreation1hInputTokens:
              finalMessage.usage?.cache_creation?.ephemeral_1h_input_tokens ??
              undefined,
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
    if (!messageEnded && !signal?.aborted) {
      yield { type: 'message_end', stop_reason: 'end_turn' }
    }
  } catch (error) {
    yield { type: 'error', error: streamError(error) }
  }
}

/**
 * Anthropic/Claude AI provider implementation.
 */
export class AnthropicProvider implements AIProvider {
  readonly name = PROVIDER

  capabilities(model: string): ProviderCapabilities {
    return anthropicCapabilities(model)
  }

  async *createStream(
    config: ProviderConfig,
    options: StreamOptions,
  ): AsyncIterable<StreamEvent> {
    const client = new Anthropic({ apiKey: config.apiKey })
    const { params, betas } = buildRequest(config, options)

    if (import.meta.dev) {
      yield {
        type: 'debug_request',
        payload: debugPayload(config, options),
      }
    }

    // Pass the abort signal into the SDK so cancellation tears down the
    // underlying HTTP request immediately, rather than only being noticed when
    // the next stream event arrives (the in-loop `signal.aborted` poll).
    //
    // A beta goes out as the header that the SDK's beta methods send for
    // `betas`: their stream has types of its own, and nothing else differs.
    const stream = client.messages.stream(params, {
      signal: options.signal,
      ...(betas.length
        ? { headers: { 'anthropic-beta': betas.join(',') } }
        : {}),
    })

    yield* streamEvents(stream, options.signal)
  }
}

/**
 * Create an Anthropic provider instance.
 */
export function createAnthropicProvider(): AIProvider {
  return new AnthropicProvider()
}
