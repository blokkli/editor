import type { EditMode, StablePageContext } from '../../shared/types'
import type { ResolvedSkill } from '../skills/types'

/** A tool of the conversation, as a system prompt can name it. */
export type SystemPromptTool = {
  name: string
  description: string
  /** The edit modes in which the tool can be called. */
  modes: EditMode[]
  /**
   * The model loads the tool with `load_tools` before it uses it. No tool
   * is where the provider can't defer tools: all are then declared in full.
   */
  deferred: boolean
}

/**
 * What a system prompt section is written from. The system prompt is
 * rendered once, when a conversation begins, and sent as it is from then
 * on: a request has to begin as the one before it did. So the context holds
 * nothing that changes while a conversation runs. What does (the page's
 * title, status and language, the edit mode, the plan's progress, what is
 * loaded) reaches the model with the messages.
 */
export type SystemPromptContext = {
  pageContext: StablePageContext
  /** Every skill of the page. */
  resolvedSkills: ResolvedSkill[]
  /** Every tool of the conversation. */
  tools: SystemPromptTool[]
  isDebugMode: boolean
}

export type SystemPromptDefinition = {
  id: string
  title: string
  weight: number
  /**
   * Cache group for prompt caching optimization.
   * - 'static': the same for every page and user.
   * - 'per-page' (the default): written from the page's context.
   *
   * Prompts are sorted by cache group (static → per-page), then by weight.
   * So the static sections are a beginning that every conversation shares,
   * for both Anthropic (explicit breakpoints) and OpenAI (automatic prefix
   * caching).
   */
  cacheGroup?: 'static' | 'per-page'
  getPrompt: (context: Readonly<SystemPromptContext>) => string | null
}

/**
 * How long a provider keeps what it cached, counted from when it was last
 * read: five minutes or an hour. An hour's write costs more.
 */
export type CacheLifetime = '5m' | '1h'

/**
 * A single block in the structured system prompt.
 * Providers use cacheHint to apply provider-specific caching strategies.
 */
export type SystemPromptBlock = {
  text: string
  /**
   * When set, the request up to and including this block can be cached, for
   * this long. A longer lifetime can't follow a shorter one.
   */
  cacheHint?: CacheLifetime
}
