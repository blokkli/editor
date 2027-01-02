import type { GenericNoteBlock, PageState } from '../../shared/types'

/**
 * How the editor's state is told:
 * - `full`: all of it. With a conversation's first message, since the system
 *   prompt has none of it.
 * - `resumed`: all of it, after a restore: the conversation may have been
 *   written under another mode or language.
 * - `changes`: what differs from what the model was last told.
 */
export type PageStateForm = 'full' | 'resumed' | 'changes'

function published(state: PageState): string {
  if (state.isPublished === null) return ''
  return state.isPublished
    ? ' The page is published.'
    : ' The page is not published.'
}

/**
 * The page's title is text from the page, not a fact of the editor: its note
 * is marked `data`, so that no provider sends it as a message of the system.
 */
function titleNote(text: string): GenericNoteBlock {
  return { type: 'note', text, data: true }
}

/**
 * The notes that tell the model the editor's state (edit mode, content
 * language, published, the page's title), which can change while a
 * conversation runs: taking ownership, publishing, a renamed page. They come
 * with a message of the user, never with tool results.
 *
 * Returns nothing when `changes` are asked for and nothing changed.
 */
export function pageStateNotes(
  prev: PageState | undefined,
  next: PageState,
  form: PageStateForm,
): GenericNoteBlock[] {
  if (form !== 'changes' || !prev) {
    const resumed =
      form === 'resumed'
        ? ' The conversation was resumed: earlier messages may have been written in another state.'
        : ''
    return [
      {
        type: 'note',
        text: `Editor state: the edit mode is "${next.editMode}", the content language is "${next.entityLanguage}".${published(next)}${resumed}`,
      },
      titleNote(`Page title: ${JSON.stringify(next.title)}`),
    ]
  }

  const changes: string[] = []

  if (prev.editMode !== next.editMode) {
    changes.push(
      `the edit mode is now "${next.editMode}" (was "${prev.editMode}")`,
    )
  }

  if (prev.entityLanguage !== next.entityLanguage) {
    changes.push(
      `the content language is now "${next.entityLanguage}" (was "${prev.entityLanguage}")`,
    )
  }

  if (prev.isPublished !== next.isPublished && next.isPublished !== null) {
    changes.push(
      next.isPublished
        ? 'the page is now published'
        : 'the page is now unpublished',
    )
  }

  const notes: GenericNoteBlock[] = []
  if (changes.length) {
    notes.push({
      type: 'note',
      text: `Editor state changed: ${changes.join('; ')}.`,
    })
  }
  if (prev.title !== next.title) {
    notes.push(titleNote(`The page title is now ${JSON.stringify(next.title)}`))
  }
  return notes
}
