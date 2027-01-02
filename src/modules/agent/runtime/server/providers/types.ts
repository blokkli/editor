import type {
  AgentModelEffort,
  ClientToolDefinition,
  GenericMessage,
  GenericReasoningBlock,
  GenericTextBlock,
  GenericToolUseBlock,
} from '../../shared/types'
import type { ImageSource } from '../helpers/images'
import type { SystemPromptBlock } from '../system-prompts/types'

// Re-export generic message types from shared (moved there for client access)
export type {
  GenericTextBlock,
  GenericToolUseBlock,
  GenericToolResultBlock,
  GenericReasoningBlock,
  GenericContentBlock,
  GenericMessage,
} from '../../shared/types'

// ============================================================================
// Stream Event Types
// ============================================================================

/**
 * A block of a response, as the provider received it. A tool call's input is
 * an object: the API takes nothing else back.
 */
export type ResponseBlock =
  | GenericTextBlock
  | (GenericToolUseBlock & { input: Record<string, unknown> })
  | GenericReasoningBlock

/**
 * Normalized stream events that all providers emit.
 * The agent handler processes these uniformly regardless of provider.
 *
 * A response reaches the conversation as `block` events: each block once,
 * when it is complete, and as it was received. `text_delta` and
 * `tool_use_start` are for the editor's user, who sees the response while it
 * is written.
 */
export type StreamEvent =
  | { type: 'text_delta'; text: string }
  | { type: 'tool_use_start'; id: string; name: string }
  | {
      type: 'block'
      block: ResponseBlock
      /**
       * A tool call whose input wasn't a JSON object: it's recorded with an
       * empty input, and can't be run.
       */
      malformed?: true
    }
  | {
      /**
       * What the request took of the model's context, where the provider
       * reports it when the response begins (Anthropic does). A response
       * that is stopped never reaches `message_end`, which has it too.
       */
      type: 'message_start'
      inputTokens: number
      cacheCreationInputTokens?: number
      /** How many of the written tokens are kept for an hour. */
      cacheCreation1hInputTokens?: number
      cacheReadInputTokens?: number
    }
  | {
      type: 'message_end'
      /**
       * `refusal`: the provider's safeguards declined the request. The
       * response succeeded, and has no answer or a part of one: nothing of
       * it is to be used.
       */
      stop_reason: 'end_turn' | 'tool_use' | 'max_tokens' | 'stop' | 'refusal'
      /**
       * The policy area a refusal was for, as the provider names it (`cyber`).
       * Null when it names none.
       */
      refusalCategory?: string | null
      inputTokens?: number
      outputTokens?: number
      cacheCreationInputTokens?: number
      /** How many of the written tokens are kept for an hour. */
      cacheCreation1hInputTokens?: number
      cacheReadInputTokens?: number
    }
  | { type: 'error'; error: Error }
  | { type: 'debug_request'; payload: unknown }

// ============================================================================
// Provider Configuration
// ============================================================================

/**
 * Configuration passed to provider when creating a stream.
 */
export type ProviderConfig = {
  /** API key for the provider */
  apiKey: string
  /** Model to use (provider-specific) */
  model: string
}

/**
 * Options for creating a stream.
 */
export type StreamOptions = {
  /** System prompt blocks with optional cache hints */
  systemPrompt: SystemPromptBlock[]
  /** Conversation messages */
  messages: GenericMessage[]
  /** The bytes of the images that the messages have. */
  images?: ImageSource
  /** Available tools */
  tools: ClientToolDefinition[]
  /** Maximum tokens to generate */
  maxTokens?: number
  /** Abort signal for cancellation */
  signal?: AbortSignal
  /**
   * How much the model thinks and writes, if the project set it for the
   * model. The same for every request of a conversation: another level can
   * miss the cache of the messages.
   */
  effort?: AgentModelEffort
  /**
   * How many responses the model has given in this conversation before this
   * request. Only the mock provider reads it: it plays its script by it.
   */
  turn?: number
  /**
   * Set for the request that asks for a summary of the conversation. Only
   * the mock provider reads it: it answers with its script's summary.
   */
  purpose?: 'summary'
  /**
   * Asks the model to think as much as it needs to. Only for a model whose
   * capabilities say so, and the same for every request of a conversation:
   * another setting misses the cache of the messages.
   *
   * `strict`: reasoning that was produced after another beginning of the
   * conversation than the one it's sent with is an error on every model,
   * instead of on some. For where tests run: it shows that a request changed
   * what an earlier one sent.
   */
  thinking?: { strict: boolean }
}

/**
 * The provider refused a request because of reasoning it sends back:
 * something before that reasoning isn't what it was when the model produced
 * it, or the reasoning isn't what the provider returned. The same request
 * without the earlier responses' reasoning is valid.
 */
export class RefusedReasoningError extends Error {
  /** An error of the API, not one in transit. */
  readonly status = 400

  constructor(cause: Error) {
    super(cause.message, { cause })
    this.name = 'RefusedReasoningError'
  }
}

// ============================================================================
// Provider Interface
// ============================================================================

/**
 * What a provider can do with a model. A conversation is built for these
 * once, when it begins.
 */
export type ProviderCapabilities = {
  /**
   * A tool can be declared without its definition reaching the model: a
   * tool result refers to it by name, and the provider's API adds the
   * definition there. Without it, every tool is declared in full.
   */
  deferredTools: boolean
  /**
   * A message of the system can stand among the messages. Notes are sent as
   * one; without it, they are text of the user's message.
   */
  systemMessages: boolean
  /**
   * The model thinks as much as it needs to when asked (adaptive thinking),
   * and what it thinks is bound to the request: valid only after the system
   * prompt, the tools and the messages it was produced after. The loop asks
   * such a model to think (`StreamOptions.thinking`). Another model's
   * reasoning is kept and sent back all the same, whenever it returns some.
   */
  thinking: boolean
  /**
   * How many output tokens a response may be asked for, where the provider
   * knows that the model allows as many: the model's thinking counts, and a
   * limit above the model's own fails the request. Without it, a request
   * asks for the default (`outputLimit` in `helpers/models.ts`).
   */
  outputTokens?: number
  /**
   * A request may name an effort (`StreamOptions.effort`): for a request
   * that sets one by itself, like the routing's. Naming one to a model that
   * takes none fails the request.
   */
  effort?: boolean
}

/**
 * Interface that all AI providers must implement.
 */
export interface AIProvider {
  /** Provider name for identification */
  readonly name: string

  /** What the provider can do with this model. */
  capabilities(model: string): ProviderCapabilities

  /**
   * Create a stream of events for the given messages.
   * The provider converts generic messages to its native format,
   * calls the API, and yields normalized StreamEvents.
   */
  createStream(
    config: ProviderConfig,
    options: StreamOptions,
  ): AsyncIterable<StreamEvent>
}
