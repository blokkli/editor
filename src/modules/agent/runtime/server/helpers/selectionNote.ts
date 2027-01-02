import type { SelectedBlock } from '../../shared/types'

/**
 * The note that says what was selected in the editor when the user sent a
 * message.
 *
 * Returns null when nothing was selected — and that null is meaningful: the
 * client sends the selection with every message the user writes, so a
 * message of the user without the note tells the LLM that the selection was
 * empty. Tool results and the text the server writes itself are not the
 * user's and never pass through here.
 *
 * The wording is deliberately time-scoped ("when the user sent their
 * message") so an older note further up the history doesn't read as the
 * current selection. It doesn't say who selected: the agent's tools select
 * what they changed, so the selection can be the agent's own.
 */
export function selectionNote(blocks?: SelectedBlock[]): string | null {
  if (!blocks?.length) {
    return null
  }

  const formatted = blocks.map((b) => `${b.bundle} (${b.uuid})`).join(', ')
  return `Selected in the editor when the user sent their message: ${formatted}.`
}

/**
 * What the routing is told of the selection, with a conversation's first
 * message: the types of the selected paragraphs and how many of each. It
 * picks what to load, so it has no use for a UUID.
 *
 * `selected` is the type of each selected paragraph, as the editor sent it,
 * unchecked. A provider sends a note with the system's authority, so only the
 * names the page has (`pageTypes`) get into it: a paragraph of another type
 * is counted without its name.
 *
 * An empty selection is said in words. Null when the editor didn't say what
 * is selected: nothing is told then, since "nothing is selected" would be a
 * guess.
 */
export function selectedTypesNote(
  selected: unknown,
  pageTypes: Iterable<string>,
): string | null {
  if (
    !Array.isArray(selected) ||
    !selected.every((type) => typeof type === 'string')
  ) {
    return null
  }
  if (!selected.length) {
    return 'Nothing is selected in the editor.'
  }

  const known = new Set(pageTypes)
  const counts = new Map<string, number>()
  let others = 0
  for (const type of selected) {
    if (known.has(type)) {
      counts.set(type, (counts.get(type) ?? 0) + 1)
    } else {
      others++
    }
  }

  const groups = [...counts].map(([type, count]): [number, string] => [
    count,
    `of the type "${type}"`,
  ])
  if (others) groups.push([others, 'of another type'])

  // The first group says what is counted.
  const formatted = groups.map(([count, type], index) =>
    index
      ? `${count} ${type}`
      : `${count} ${count === 1 ? 'paragraph' : 'paragraphs'} ${type}`,
  )
  return `Selected in the editor: ${formatted.join(', ')}.`
}
