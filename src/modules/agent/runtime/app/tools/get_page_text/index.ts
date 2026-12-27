import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import { toMarkdown } from './markdown'

export const paramsSchema = z.object({})

export const resultSchema = z.object({
  source: z
    .literal('rendered')
    .describe(
      'This text is the RENDERED page, not stored field values. The backend transforms text while rendering (text formats, typographic replacements, markers appended to links), and some of this text belongs to no editable field at all. Use it to understand the page; never copy from it into a field update. To edit, read the field with get_content_fields and write what you read.',
    ),
  text: z
    .string()
    .describe(
      'The page rendered as Markdown — exactly what the user sees, in reading order',
    ),
  truncated: z
    .boolean()
    .optional()
    .describe('True when the Markdown exceeded the size cap and was cut off'),
})

/** Mirrors the cap in `server/fetch.ts` so the LLM never gets a wall of text. */
const MAX_LENGTH = 50000

/**
 * Subtrees that aren't part of the readable page (hidden, ARIA-hidden, blocks
 * the editor renders muted, and the head-style/script tags that occasionally
 * end up inside a block template).
 */
const STRIP_SELECTOR = [
  '[hidden]',
  '[aria-hidden="true"]',
  '[data-bk-is-muted="true"]',
  'style',
  'script',
].join(', ')

export default defineBlokkliAgentTool({
  name: 'get_page_text',
  // A line of the system prompt's list: under 180 characters with its name.
  summary:
    'The page as the user sees it, as Markdown: what it says, for a summary, an answer or a review. A review also takes get_page_issues. Not a source for a change.',
  description:
    'Get the rendered page as Markdown: what the user sees, in reading ' +
    'order, with its headings, lists and tables, and with the content of ' +
    'referenced entities (teasers, etc.), since it reads the rendered page. ' +
    'For what the page says: a summary, a review, a question about its ' +
    'content, an intro that matches it. It has no UUIDs: to act on paragraphs, find ' +
    'them with `get_all_page_content`.\n' +
    'This is the rendered page, not the stored field values. The backend ' +
    'rewrites text while rendering, and some of this text belongs to no ' +
    'editable field at all. Never copy a passage from here into a field ' +
    'update: read the field with `get_content_fields` and edit what that ' +
    'returns.',
  category: 'query',
  lazy: true,
  modes: ['readonly', 'editing', 'translating', 'review'],
  label($t) {
    return $t('aiAgentGetPageTextRunning', 'Reading page content', {
      more: true,
    })
  },
  paramsSchema,
  resultSchema,
  async execute(ctx) {
    const { ui, $t } = ctx.app
    const clone = ui.providerElement.cloneNode(true) as HTMLElement
    for (const el of Array.from(clone.querySelectorAll(STRIP_SELECTOR))) {
      el.remove()
    }

    let text = (await toMarkdown(clone.innerHTML)).trim()
    let truncated = false
    if (text.length > MAX_LENGTH) {
      text = text.slice(0, MAX_LENGTH) + '\n\n[TRUNCATED]'
      truncated = true
    }

    return {
      label: $t('aiAgentGetPageTextDone', 'Read page content'),
      result: truncated
        ? { source: 'rendered' as const, text, truncated }
        : { source: 'rendered' as const, text },
    }
  },
})
