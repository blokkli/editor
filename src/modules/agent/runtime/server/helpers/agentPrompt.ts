import type {
  StablePageContext,
  SystemPromptScope,
  TranscriptSystemPrompt,
} from '../../shared/types'
import type { ResolvedSkill } from '../skills/types'
import type {
  CacheLifetime,
  PageTypeSystemPromptContext,
  SiteSystemPromptContext,
  SkillsSystemPromptContext,
  SystemPromptBlock,
  SystemPromptContext,
  SystemPromptDefinition,
  SystemPromptTool,
} from '../system-prompts/types'
import { debugPrompt, systemPrompts } from '#blokkli-build/agent-server'

/**
 * How long the system prompt is cached. A conversation begins when an editor
 * comes back to a page or opens the next one, which is often more than five
 * minutes after the last one: an hour keeps what conversations share. The
 * messages, which only their own conversation reads, are kept five minutes.
 */
const HEAD_LIFETIME: CacheLifetime = '1h'

/**
 * The scopes in the system prompt's order: what more conversations share
 * stands before what fewer share.
 */
const SCOPES: SystemPromptScope[] = ['site', 'skills', 'pageType', 'page']

/** What the system prompt is written from. */
type SystemPromptInput = {
  pageContext: StablePageContext
  /** Every skill of the page. */
  skills: ResolvedSkill[]
  /** Every tool of the conversation. */
  tools: SystemPromptTool[]
}

/** A section without a scope is written from the page: the safe guess. */
function scopeOf(sp: SystemPromptDefinition): SystemPromptScope {
  return sp.scope ?? 'page'
}

/**
 * Renders the sections of the system prompt: the site's first, then the list
 * of skills, then the page type's, then the page's, each scope by weight. A
 * section that returns nothing is left out.
 *
 * Each scope's context is an object of its own, with only what the scope is
 * written from: the types keep a section from reading more, and this keeps a
 * section that gets around them from it.
 */
function renderSections(input: SystemPromptInput): TranscriptSystemPrompt[] {
  const site: SiteSystemPromptContext = {
    tools: input.tools,
    isDebugMode: !!(import.meta.dev && debugPrompt),
  }
  const skills: SkillsSystemPromptContext = {
    ...site,
    // Not a skill's text, which is written from the page, nor its label in
    // the user's language: the pages with the same skills share this part.
    skills: input.skills.map((skill) => ({
      name: skill.name,
      label: skill.englishLabel,
      description: skill.description,
      tools: skill.tools,
    })),
  }
  // Without what names the one page: the pages of a type share this part.
  const { entityUuid, sourceLanguage, ...ofType } = input.pageContext
  const pageType: PageTypeSystemPromptContext = {
    ...skills,
    pageContext: ofType,
  }
  const page: SystemPromptContext = {
    ...skills,
    pageContext: input.pageContext,
  }

  const render = (sp: SystemPromptDefinition): string | null => {
    switch (sp.scope) {
      case 'site':
        return sp.getPrompt(site)
      case 'skills':
        return sp.getPrompt(skills)
      case 'pageType':
        return sp.getPrompt(pageType)
      default:
        return sp.getPrompt(page)
    }
  }

  const order = (sp: SystemPromptDefinition) => SCOPES.indexOf(scopeOf(sp))

  return systemPrompts
    .toSorted((a, b) => order(a) - order(b) || a.weight - b.weight)
    .flatMap((sp) => {
      const content = render(sp)?.trim()
      if (!content) return []
      return [{ id: sp.id, name: sp.title, content, scope: scopeOf(sp) }]
    })
}

/**
 * The system prompt of a conversation: its blocks as a provider sends them,
 * and its sections for the transcript.
 *
 * A cache hint is on the last block of each scope that pages share and that
 * has a section. With the tools before them, the first covers what every
 * conversation of the site begins with, the second what the pages with the
 * same skills share, and the third what the pages of a type share. A
 * provider may have four hints in a request, and writes its cache only where
 * one is: the fourth is on the last message. So the page's own sections,
 * which no other page reads, stand after the last hint here, and are cached
 * with the messages.
 */
export function buildSystemPrompt(input: SystemPromptInput): {
  blocks: SystemPromptBlock[]
  sections: TranscriptSystemPrompt[]
} {
  const sections = renderSections(input)

  const blocks = sections.map((section, i): SystemPromptBlock => {
    const next = sections[i + 1]
    const endsScope = !next || next.scope !== section.scope
    const isShared = section.scope !== 'page'
    return {
      text: section.name
        ? `## ${section.name}\n\n${section.content}`
        : section.content,
      ...(endsScope && isShared ? { cacheHint: HEAD_LIFETIME } : {}),
    }
  })

  return { blocks, sections }
}
