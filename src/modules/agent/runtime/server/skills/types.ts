import type { StablePageContext } from '../../shared/types'

/**
 * Translatable label: either a plain string or an object keyed by language code.
 * When an object, 'en' is required as fallback, other languages are optional.
 */
export type SkillLabel =
  | string
  | {
      en: string
      de?: string
      fr?: string
      it?: string
      gsw_CH?: string
    }

export type StreamTemplateName =
  | 'fix_readability'
  | 'translate'
  | 'rewrite'
  | 'generate_content'

/**
 * Skill definition with context-aware content getter.
 * Used by defineBlokkliAgentSkill() to define skills as TypeScript modules.
 */
export type SkillDefinition = {
  /** Unique identifier (kebab-case) */
  name: string
  /** Human-readable label shown in the conversation UI */
  label: SkillLabel
  /** When to use this skill */
  description: string
  /**
   * Get the skill content for the given page context.
   * Return null if the skill is not applicable for this context.
   *
   * Called once, when a conversation begins. The context holds what stays
   * as it is while the editor is open: not the page's title, status or
   * language, nor the edit mode.
   */
  getContents: (context: StablePageContext) => string | null
  /** Tool names that should be auto-loaded when this skill is activated. */
  tools?: string[]
  /**
   * Stream templates for which this skill's content (from getContents)
   * should be injected into the sub-agent's system prompt.
   *
   * Use this for project-specific writing guidelines, terminology,
   * tone-of-voice rules, or language constraints that the sub-agent should
   * follow when rewriting text.
   */
  streamTemplates?: StreamTemplateName[]
}

/**
 * Resolved skill after getContents has been called.
 * Contains the actual content for display/use.
 */
export type ResolvedSkill = {
  /** Unique identifier (kebab-case) */
  name: string
  /** Human-readable label shown in the conversation UI (localized) */
  label: string
  /** English label for use in the system prompt */
  englishLabel: string
  /** When to use this skill */
  description: string
  /** The resolved content for this context */
  content: string
  /** Tool names to auto-load when this skill is activated. */
  tools: string[]
}
