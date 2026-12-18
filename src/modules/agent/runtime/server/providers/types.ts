import type {
  ClientToolDefinition,
  GenericMessage,
  GenericReasoningBlock,
  GenericTextBlock,
  GenericToolUseBlock,
} from '../../shared/types'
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
      type: 'message_end'
      stop_reason: 'end_turn' | 'tool_use' | 'max_tokens' | 'stop'
      inputTokens?: number
      outputTokens?: number
      cacheCreationInputTokens?: number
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
  /** Available tools */
  tools: ClientToolDefinition[]
  /** Maximum tokens to generate */
  maxTokens?: number
  /** Abort signal for cancellation */
  signal?: AbortSignal
  /** Force tool use. 'any' = model must call a tool. */
  toolChoice?: 'auto' | 'any'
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
