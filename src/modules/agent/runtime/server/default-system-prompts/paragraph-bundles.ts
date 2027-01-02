import type { BlockBundle } from '../../shared/types'
import { defineBlokkliAgentSystemPrompt } from '../system-prompts'
import { asSentence, formatList, formatName } from '../system-prompts/helpers'

/** A bundle's line: what it is, and its fields by name. */
function line(bundle: BlockBundle): string {
  if (bundle.id === 'from_library') {
    return `- ${formatName(bundle.id, 'From Library')}: A reusable paragraph from the library. Its content can't be changed on this page; it can be moved, deleted or detached.`
  }

  const name = formatName(bundle.id, bundle.label)
  const paragraphFields = bundle.paragraphFields.map((field) =>
    field.readOnly ? `${field.name} (read-only)` : field.name,
  )
  const contentFields = bundle.contentFields.map((field) => field.name)

  return [
    bundle.description
      ? `- ${name}: ${asSentence(bundle.description)}`
      : `- ${name}.`,
    paragraphFields.length
      ? `Paragraphs in: ${paragraphFields.join(', ')}.`
      : '',
    contentFields.length ? `Content: ${contentFields.join(', ')}.` : '',
  ]
    .filter(Boolean)
    .join(' ')
}

export default defineBlokkliAgentSystemPrompt({
  id: 'paragraph-bundles',
  title: 'Paragraph types',
  weight: 810,
  scope: 'pageType',
  getPrompt: (context) => {
    return formatList(
      "The bundles that can be used on this page. get_bundle_info says which of them a field takes, and has a bundle's fields in full.",
      context.pageContext.bundles.map(line),
    )
  },
})
