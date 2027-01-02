export type AgentProvider = 'anthropic' | 'openai'

// NOTE: kept structurally in sync with `AgentModelDefinition` in
// runtime/shared/types.ts. The two cannot share a file — build and runtime are
// isolated TS projects, so a cross-project import is rejected (TS6307).
export type AgentModelDefinition = {
  name: string
  label: string
  isDefault?: boolean
  routing?: boolean
  pricing?: {
    input: number
    cacheWrite: number
    cacheWrite1h?: number
    cacheRead: number
    output: number
  }
  maxOutputTokens?: number
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max'
  images?: boolean
}

export type AgentModuleOptionsRoutes = {
  agent: string
  fetch: string
  stream: string
  routing: string
}

export type AgentModuleOptions = {
  /**
   * Allowed origins for the fetch endpoint.
   * URLs that the agent is allowed to fetch content from.
   */
  allowedFetchOrigins?: string[]

  /**
   * AI provider to use.
   * - 'anthropic': Uses Anthropic's Claude models (default)
   * - 'openai': Uses OpenAI's GPT models (requires openai npm package)
   *
   * NOTE: The API key needs to be provided at runtime via runtime config:
   *
   * NUXT_BLOKKLI_AGENT_API_KEY=hunter2
   */
  provider: AgentProvider

  /**
   * Available models for the AI provider.
   *
   * At least one model must be defined. The model marked with `isDefault: true`
   * (or the first model if none is marked) is used for conversations.
   */
  models: AgentModelDefinition[]

  /**
   * Debug the system prompt.
   *
   * If true (and only during dev mode), the system prompt is adjusted to explicitly allow asking about internals (such as available MCP tools, the system prompt itself, etc.).
   */
  debugPrompt?: boolean

  /**
   * Default prompt suggestions shown in the welcome screen.
   *
   * These are displayed as clickable buttons when the conversation is empty.
   */
  defaultPrompts?: string[]

  /**
   * The name of the agent as shown to the user.
   */
  agentName?: string

  /**
   * Enable the mock LLM provider for E2E testing.
   *
   * When true, the client may send a `mockScript` in its `init` WebSocket
   * message; the server then replaces the configured LLM provider with a
   * deterministic mock that replays the script's agent turns in order. Leave
   * unset (or false) in production. Independent of `provider` — the real
   * provider stays configured and is used for any connection that does not
   * opt in.
   */
  enableMock?: boolean

  /**
   * How many tokens of the model's context a conversation may take before it
   * starts again from a summary of itself.
   *
   * Nothing of a conversation is shortened or dropped along the way. When a
   * request took more than this (its whole input, as the provider counted
   * it), the model is asked once for a summary, and the conversation goes on
   * from that. Every such cut loses what the summary leaves out, so a lower
   * value loses more, and a higher one costs more per request.
   *
   * At least 50,000: the system prompt, the tools and a single large tool
   * result must fit below it.
   *
   * @default 150000
   */
  contextCeiling?: number

  routes?: Partial<AgentModuleOptionsRoutes>
}

/** The default of {@link AgentModuleOptions.contextCeiling}. */
export const DEFAULT_CONTEXT_CEILING = 150_000

/** The lowest {@link AgentModuleOptions.contextCeiling} a build accepts. */
export const MIN_CONTEXT_CEILING = 50_000
