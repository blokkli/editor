/**
 * Elements with this class hold markup that is content: their elements and
 * their styles were written for the page (a composition), not by the site's
 * developers. An analyzer that checks markup applies all of its rules inside.
 */
export const ANALYZE_FULL_CLASS = 'bk-analyze-full'

/**
 * Where an element of the page is, by who can change it:
 *
 * - `markup`: markup that is content, so everything about it can be changed;
 * - `content`: a paragraph or a field of the page, whose values can be changed
 *   but not its component's markup and styles;
 * - `template`: the rest of the document, which is the site's.
 */
export type Place = 'markup' | 'content' | 'template'

/** A paragraph, or a field of the page that the editor edits. */
const CONTENT =
  '[data-bk-uuid], [data-blokkli-editable-field], [data-blokkli-droppable-field]'

export function placeOf(element: Element): Place {
  if (element.closest('.' + ANALYZE_FULL_CLASS)) {
    return 'markup'
  }
  return element.closest(CONTENT) ? 'content' : 'template'
}
