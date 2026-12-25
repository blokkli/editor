import type { TranscriptSystemPrompt } from '../../shared/types'
import type {
  CacheLifetime,
  SystemPromptBlock,
  SystemPromptContext,
  SystemPromptDefinition,
} from '../system-prompts/types'
import { debugPrompt, systemPrompts } from '#blokkli-build/agent-server'

/** A rendered section of the system prompt. */
type Section = TranscriptSystemPrompt & {
  cacheGroup: NonNullable<SystemPromptDefinition['cacheGroup']>
}

/**
 * How long the system prompt is cached. A conversation begins when an editor
 * comes back to a page or opens the next one, which is often more than five
 * minutes after the last one: an hour keeps what conversations share. The
 * messages, which only their own conversation reads, are kept five minutes.
 */
const HEAD_LIFETIME: CacheLifetime = '1h'

/** A section without a group is written from the page: the safe guess. */
function groupOf(sp: SystemPromptDefinition): Section['cacheGroup'] {
  return sp.cacheGroup ?? 'per-page'
}

/**
 * Renders the sections of the system prompt: the static ones first, then the
 * page's, each group by weight. A section that returns nothing is left out.
 */
function renderSections(
  context: Omit<SystemPromptContext, 'isDebugMode'>,
): Section[] {
  const promptContext: SystemPromptContext = {
    ...context,
    isDebugMode: !!(import.meta.dev && debugPrompt),
  }

  const order = (sp: SystemPromptDefinition) =>
    groupOf(sp) === 'static' ? 0 : 1

  return systemPrompts
    .toSorted((a, b) => order(a) - order(b) || a.weight - b.weight)
    .flatMap((sp) => {
      const content = sp.getPrompt(promptContext)?.trim()
      if (!content) return []
      return [{ id: sp.id, name: sp.title, content, cacheGroup: groupOf(sp) }]
    })
}

/**
 * The system prompt of a conversation: its blocks as a provider sends them,
 * and its sections for the transcript.
 *
 * A cache hint is on the last static block and on the last block: the first
 * is a beginning that every conversation shares, the second covers the
 * tools and the whole system prompt of this one.
 */
export function buildSystemPrompt(
  context: Omit<SystemPromptContext, 'isDebugMode'>,
): { blocks: SystemPromptBlock[]; sections: TranscriptSystemPrompt[] } {
  const sections = renderSections(context)

  const blocks = sections.map((section, i): SystemPromptBlock => {
    const next = sections[i + 1]
    const endsGroup = !next || next.cacheGroup !== section.cacheGroup
    return {
      text: section.name
        ? `## ${section.name}\n\n${section.content}`
        : section.content,
      ...(endsGroup ? { cacheHint: HEAD_LIFETIME } : {}),
    }
  })

  return {
    blocks,
    sections: sections.map(({ id, name, content }) => ({ id, name, content })),
  }
}
