import type { SelectedBlock } from '../../shared/types'

/**
 * The note that says what the user had selected in the editor when they
 * sent a message.
 *
 * Returns null when nothing was selected — and that null is meaningful: the
 * client sends the selection with every message the user writes, so a
 * message of the user without the note tells the LLM that the selection was
 * empty. Tool results and the text the server writes itself are not the
 * user's and never pass through here.
 *
 * The wording is deliberately time-scoped ("when they sent their message") so
 * an older note further up the history doesn't read as the current selection.
 */
export function selectionNote(blocks?: SelectedBlock[]): string | null {
  if (!blocks?.length) {
    return null
  }

  const formatted = blocks.map((b) => `${b.bundle} (${b.uuid})`).join(', ')
  return `The user had these paragraphs selected in the editor when they sent their message: ${formatted}.`
}
