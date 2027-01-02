import type {
  EditMode,
  StablePageContext,
  SystemPromptScope,
} from '../../shared/types'

/** A tool of the conversation, as a system prompt can name it. */
export type SystemPromptTool = {
  name: string
  description: string
  /** What the tool is for, in a sentence, if it says. */
  summary?: string
  /** Whether the tool reads (`query`) or changes the page (`mutation`). */
  category: 'query' | 'mutation'
  /** The edit modes in which the tool can be called. */
  modes: EditMode[]
  /**
   * The model loads the tool with `load_tools` before it uses it. No tool
   * is where the provider can't defer tools: all are then declared in full.
   */
  deferred: boolean
}

/**
 * A skill of the page, as a system prompt can list it. Its text isn't here
 * (it's written from the page, and the model loads it), and its label is the
 * English one, whatever the user's language.
 */
export type SystemPromptSkill = {
  name: string
  label: string
  /** When to use the skill. */
  description: string
  /** The tools that are loaded with it. */
  tools: string[]
}

/**
 * What a section of the scope `site` is written from: nothing of the page.
 * Every conversation of a site gets the same text.
 */
export type SiteSystemPromptContext = {
  /** Every tool of the conversation. */
  tools: SystemPromptTool[]
  isDebugMode: boolean
}

/**
 * What a section of the scope `skills` is written from: also the page's
 * skills. The pages with the same skills get the same text.
 */
export type SkillsSystemPromptContext = SiteSystemPromptContext & {
  /** Every skill of the page. */
  skills: SystemPromptSkill[]
}

/**
 * A page's context without what names the one page: its UUID, and the
 * language it was written in. What the pages of a type have in common.
 */
export type PageTypeContext = Omit<
  StablePageContext,
  'entityUuid' | 'sourceLanguage'
>

/**
 * What a section of the scope `pageType` is written from: also the page's
 * type, with its fields, the paragraph types, the fragments and the search
 * tabs. Not which page it is: the pages of a type get the same text, for the
 * users with the same language of the interface.
 */
export type PageTypeSystemPromptContext = SkillsSystemPromptContext & {
  pageContext: PageTypeContext
}

/**
 * What a section of the scope `page` is written from: also the page itself.
 *
 * The system prompt is rendered once, when a conversation begins, and sent
 * as it is from then on: a request has to begin as the one before it did.
 * So no context holds anything that changes while a conversation runs. What
 * does (the page's title, status and language, the edit mode, the plan's
 * progress, what is loaded) reaches the model with the messages.
 */
export type SystemPromptContext = SkillsSystemPromptContext & {
  pageContext: StablePageContext
}

/** A scope's context. Each has what the scope before it has, and more. */
export type SystemPromptContexts = {
  site: SiteSystemPromptContext
  skills: SkillsSystemPromptContext
  pageType: PageTypeSystemPromptContext
  page: SystemPromptContext
}

type Section<Scope extends SystemPromptScope> = {
  id: string
  title: string
  /** Where the section stands among those of its scope: lower is earlier. */
  weight: number
  getPrompt: (context: Readonly<SystemPromptContexts[Scope]>) => string | null
}

/**
 * A section of the system prompt.
 *
 * Its `scope` says what it's written from, and it gets only that:
 * - `site`: nothing of the page. The same text in every conversation of a
 *   site: a project's rules.
 * - `skills`: the page's skills. For the list of skills.
 * - `pageType`: the page's type, not which page it is. What a project says
 *   about a kind of page.
 * - `page` (the default): the page itself, with its UUID. What names the
 *   one page.
 *
 * The system prompt is the `site` sections, then the `skills` ones, then the
 * `pageType` ones, then the `page` ones, each by weight. A request's
 * beginning is all that a provider's cache reads (Anthropic: with a
 * breakpoint where a scope ends that pages share; OpenAI: by itself), so
 * what more conversations share stands first. A `site` section that got the
 * page's bundle some other way would end, for every conversation, what the
 * site shares.
 *
 * The `page` sections stand last and have no breakpoint of their own: no
 * other page reads them, and a request may have four. A provider caches them
 * with the conversation's messages, for as long as those.
 */
export type SystemPromptDefinition =
  | (Section<'site'> & { scope: 'site' })
  | (Section<'skills'> & { scope: 'skills' })
  | (Section<'pageType'> & { scope: 'pageType' })
  | (Section<'page'> & { scope?: 'page' })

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
