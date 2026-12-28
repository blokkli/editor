import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import { readBlockContentFields } from '../helpers'
import { itemEntityType } from '#blokkli-build/config'
import { searchMatches, type FoundText } from './matches'

export const paramsSchema = z.object({
  query: z
    .string()
    .describe(
      'The text to search for. For regex, use JavaScript regex literal format: /pattern/flags (e.g., "/hello|world/gi" to match either word case-insensitively). Plain text is matched case-insensitively by default.',
    ),
  bundle: z
    .string()
    .optional()
    .describe('Optional: only search in paragraphs of this bundle type'),
  limit: z.coerce
    .number()
    .optional()
    .default(20)
    .describe('Maximum number of results to return (default: 20)'),
})

export const resultSchema = z.object({
  matches: z.array(
    z.object({
      uuid: z.string().describe('The paragraph UUID'),
      bundle: z.string().describe('The paragraph type'),
      source: z
        .enum(['field', 'rendered'])
        .describe(
          '"field": a field of the paragraph has the query. "rendered": only the rendered page has it (content the backend generated, or a component that loads its own data), so the snippet may be in no field.',
        ),
      fieldName: z
        .string()
        .optional()
        .describe('The field that has the query. Only when source is "field".'),
      text: z
        .string()
        .optional()
        .describe(
          'The field\'s whole stored value. Only when source is "field", for a field that is short enough while the result has room.',
        ),
      snippet: z
        .string()
        .optional()
        .describe(
          'A part of the text around the first hit, in place of `text`.',
        ),
      matchCount: z
        .number()
        .describe('How often the query is in this field or paragraph'),
    }),
  ),
  totalMatches: z.number().describe('How many matches there are in all'),
})

export default defineBlokkliAgentTool({
  name: 'search_text',
  summary: "Search the page's texts, also by regular expression.",
  description:
    'Search the texts of the page\'s paragraphs. A paragraph\'s own fields are searched, not those of the paragraphs inside it. Plain text is matched without regard to case; for a regular expression, write /pattern/flags ("/hello|world/gi").\nA match is one field that has the query (`source: "field"`, with its `fieldName`). Its `text` is the field\'s whole stored value: enough to change the field or to answer from, without another read of the paragraph. A long field, and a match after many others, has a `snippet` around the first hit instead: a part of the stored value.\nA paragraph without a hit in its fields is searched as the page renders it (`source: "rendered"`). That `snippet` is what the page shows: it may be in no field, so don\'t use it to change a text.',
  category: 'query',
  lazy: true,
  modes: ['readonly', 'editing', 'translating', 'review'],
  label($t) {
    return $t('aiAgentSearchTextRunning', 'Searching text', { more: true })
  },
  paramsSchema,
  resultSchema,
  execute(ctx, params) {
    const { blocks, dom, element, $t } = ctx.app
    const limit = params.limit ?? 20

    // Check if query is a regex literal (e.g., /pattern/flags)
    const regexLiteralMatch = params.query.match(/^\/(.+)\/([gimsuy]*)$/)

    // Build search regex
    let regex: RegExp
    try {
      if (regexLiteralMatch && regexLiteralMatch[1]) {
        // Parse regex literal format
        const pattern = regexLiteralMatch[1]
        const flags = regexLiteralMatch[2] || 'gi'
        regex = new RegExp(pattern, flags)
      } else {
        // Plain text search: escape special characters, case-insensitive
        const escapedQuery = params.query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        regex = new RegExp(escapedQuery, 'gi')
      }
    } catch {
      // Return error for invalid regex
      return {
        label: $t('aiAgentSearchTextError', 'Invalid regex pattern'),
        result: {
          matches: [],
          totalMatches: 0,
        },
      }
    }

    /**
     * Extract text from a block element, excluding text from nested blocks.
     * Each rendered block wrapper carries `data-bk-uuid` (set by DraggableList);
     * `querySelectorAll` only returns descendants, so the block's own wrapper
     * (the clone root) is preserved while every nested block subtree is dropped.
     */
    const getBlockOwnText = (el?: HTMLElement): string => {
      if (!el) return ''

      // Clone the element to avoid modifying the actual DOM
      const clone = el.cloneNode(true) as HTMLElement

      // Remove all nested block elements (their wrappers carry data-bk-uuid)
      const nestedBlocks = clone.querySelectorAll('[data-bk-uuid]')
      nestedBlocks.forEach((nested) => nested.remove())

      // Get alt/title text from images (only from non-nested content)
      const altTexts = element
        .queryAll(clone, 'img', 'searchTextAlt', (img) => {
          if (img instanceof HTMLImageElement) {
            return [img.alt, img.title].filter(Boolean).join(' ')
          }
        })
        .join(' ')

      return ((clone.textContent ?? '') + ' ' + altTexts).trim()
    }

    // Counted with the global flag: without it (the model writes "/kiosk/i"),
    // `match` returns the first hit with its groups.
    const counting = regex.global
      ? regex
      : new RegExp(regex.source, regex.flags + 'g')
    const hitsIn = (text: string) => text.match(counting)?.length ?? 0

    // Every text that has the query, in the page's order.
    const found: FoundText[] = []

    for (const block of blocks.getAllBlocks()) {
      // Filter by bundle if specified
      if (params.bundle && block.bundle !== params.bundle) continue

      // Stored values first: what the model gets of them is what a field
      // holds, so it can change the field from it.
      let inFields = false
      for (const field of readBlockContentFields(
        ctx.app,
        block.uuid,
        itemEntityType,
        block.bundle,
      )) {
        const matchCount = hitsIn(field.value)
        if (!matchCount) continue
        inFields = true
        found.push({
          uuid: block.uuid,
          bundle: block.bundle,
          source: 'field',
          fieldName: field.fieldName,
          value: field.value,
          matchCount,
        })
      }
      if (inFields) continue

      // Nothing in the fields — fall back to the rendered text. This is what
      // makes the tool find content no field holds (a block that fetches its
      // own data, backend-generated markup), so it stays worth searching; the
      // `source` marker tells the model it cannot edit what it found.
      const text = getBlockOwnText(dom.getDragElement(block))
      const matchCount = hitsIn(text)
      if (matchCount) {
        found.push({
          uuid: block.uuid,
          bundle: block.bundle,
          source: 'rendered',
          value: text,
          matchCount,
        })
      }
    }

    const { matches, totalMatches, paragraphs } = searchMatches(
      found,
      regex,
      limit,
    )

    // Only select the block if exactly one paragraph was found
    const affectedUuids = paragraphs.length === 1 ? paragraphs : undefined

    const label =
      paragraphs.length === 1
        ? $t('aiAgentSearchTextDoneOne', "Found 1 block matching '@query'")
        : $t(
            'aiAgentSearchTextDone',
            "Found @count blocks matching '@query'",
          ).replace('@count', String(paragraphs.length))

    return {
      label: label.replace('@query', params.query),
      result: { matches, totalMatches },
      affectedUuids,
    }
  },
})
