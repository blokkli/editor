import type { BlockBundleContentField, EditMode } from '../../shared/types'

/** What the user can do in each edit mode. */
export const EDIT_MODE_DESCRIPTIONS: Record<EditMode, string> = {
  editing:
    'The user has full editing access and can make any changes to the page structure and content.',
  translating:
    'The user is translating the page content. They can only edit content text fields to provide translations. Structural changes (adding, deleting, moving paragraphs) are not allowed.',
  readonly:
    'The user has read-only access. No changes can be made to the page. You can only answer questions about the content.',
  review:
    'The user is reviewing the page. No changes can be made. You can only answer questions about the content.',
}

/**
 * In which edit modes something is available, for a list: nothing when in
 * all of them.
 */
export function formatModes(modes: EditMode[]): string {
  const all = Object.keys(EDIT_MODE_DESCRIPTIONS)
  if (!modes.length || all.every((mode) => modes.includes(mode as EditMode))) {
    return ''
  }
  const names = modes.map((mode) => `"${mode}"`)
  return names.length === 1
    ? `Only in the edit mode ${names[0]}.`
    : `Only in the edit modes ${names.slice(0, -1).join(', ')} and ${names.at(-1)}.`
}

/**
 * Format a list of items as `### \`id\` - label` with optional descriptions.
 * Optionally includes intro/outro text.
 *
 * Returns null when the items array is empty.
 */
export function formatItems(
  items: { id: string; label: string; description?: string }[],
  intro?: string,
  outro?: string,
): string | null {
  if (items.length === 0) {
    return null
  }

  const lines: string[] = []

  if (intro) {
    lines.push(intro, '')
  }

  for (const item of items) {
    const heading =
      item.label && item.label !== item.id
        ? `### \`${item.id}\` - ${item.label}`
        : `### \`${item.id}\``
    lines.push(heading)
    if (item.description) {
      lines.push(item.description)
    }
    lines.push('')
  }

  if (outro) {
    lines.push(outro)
  }

  return lines.join('\n')
}

/**
 * Format a content field as a prompt line.
 */
export function formatContentField(field: BlockBundleContentField): string {
  const readOnly = field.readOnly ? ' (read-only)' : ''
  if (field.type === 'reference' || field.type === 'link') {
    return `- ${field.name} (${field.type})${readOnly}: ${field.allowed.map((a) => `${a.type} [${a.bundles.join(', ')}]`).join(', ')}`
  }
  return `- ${field.name} (${field.type})${readOnly}`
}
