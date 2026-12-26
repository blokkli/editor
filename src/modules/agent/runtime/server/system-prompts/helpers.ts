import type { BlockBundleContentField, EditMode } from '../../shared/types'

/** What each edit mode means for the user. */
export const EDIT_MODES: Record<EditMode, string> = {
  editing: 'the user can change everything on the page.',
  translating:
    "the page is open in a translation. Only its texts can be changed, to translate them. Paragraphs are added, moved and deleted in the page's original language, which the user opens themselves.",
  readonly:
    "the user can't change this page: they may not edit it, or someone else is working on it.",
  review: "the user reviews the page and can't change it.",
}

/** The modes something is limited to, or null when it's for all of them. */
function limitedTo(modes: EditMode[]): EditMode[] | null {
  const all = Object.keys(EDIT_MODES)
  if (!modes.length || all.every((mode) => modes.includes(mode as EditMode))) {
    return null
  }
  return modes
}

/**
 * In which edit modes something is available, as a sentence: nothing when
 * in all of them.
 */
export function formatModes(modes: EditMode[]): string {
  const names = limitedTo(modes)?.map((mode) => `"${mode}"`)
  if (!names) return ''
  return names.length === 1
    ? `Only in the edit mode ${names[0]}.`
    : `Only in the edit modes ${names.slice(0, -1).join(', ')} and ${names.at(-1)}.`
}

/** The same for a line of a list: `(editing, translating)`. */
export function formatModeMark(modes: EditMode[]): string {
  const names = limitedTo(modes)
  return names ? `(${names.join(', ')})` : ''
}

/** A text on one line. */
export function onOneLine(text: string): string {
  return text.trim().replace(/\s*\n\s*/g, ' ')
}

/** A text that ends as a sentence does. */
export function asSentence(text: string): string {
  const line = onOneLine(text)
  return /[.!?]$/.test(line) ? line : `${line}.`
}

/** How a list names an item: `\`id\` (Label)`. */
export function formatName(id: string, label?: string): string {
  return label && label !== id ? `\`${id}\` (${label})` : `\`${id}\``
}

/** A line of a list: `- \`id\` (Label): what it is`. */
export function formatItem(item: {
  id: string
  label?: string
  description?: string
}): string {
  const name = formatName(item.id, item.label)
  const description = item.description && onOneLine(item.description)
  return description ? `- ${name}: ${description}` : `- ${name}`
}

/** What a list of tools is grouped by: what its tools do. */
const TOOL_GROUPS: ['query' | 'mutation', string][] = [
  ['query', 'They read:'],
  ['mutation', 'They change the page:'],
]

/**
 * Tools as lists: those that read, then those that change the page. A tool's
 * line is its name and what it's for (its summary, or else its description),
 * and what `mark` adds for it. Its whole description and its parameters are
 * for who calls it. A group without a tool is left out.
 */
export function formatToolGroups<
  T extends {
    name: string
    description: string
    summary?: string
    category: 'query' | 'mutation'
  },
>(tools: T[], mark?: (tool: T) => string): string[] {
  return TOOL_GROUPS.flatMap(([category, heading]) => {
    const lines = tools
      .filter((tool) => tool.category === category)
      .map((tool) =>
        [
          formatItem({
            id: tool.name,
            description: tool.summary ?? tool.description,
          }),
          mark?.(tool),
        ]
          .filter(Boolean)
          .join(' '),
      )
    return lines.length ? [[heading, '', ...lines].join('\n')] : []
  })
}

/** A text and the list it introduces, or null for a list without lines. */
export function formatList(intro: string, lines: string[]): string | null {
  return lines.length ? [intro, '', ...lines].join('\n') : null
}

/**
 * Format a content field as a prompt line.
 */
export function formatContentField(field: BlockBundleContentField): string {
  const kind = field.readOnly ? `${field.type}, read-only` : field.type
  if (field.type === 'reference' || field.type === 'link') {
    return `- ${field.name} (${kind}): ${field.allowed.map((a) => `${a.type} [${a.bundles.join(', ')}]`).join(', ')}`
  }
  return `- ${field.name} (${kind})`
}
