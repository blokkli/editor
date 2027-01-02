import { inject, onBeforeUnmount } from '#imports'
import type { InjectionKey } from 'vue'

/** Gets the selected blocks inside the composition: their elements. */
export type SelectionHandler = (selected: readonly Element[]) => void

/** What the renderer gives the mechanics while editing. */
export type CompositionSelection = {
  add: (handler: SelectionHandler) => void
  remove: (handler: SelectionHandler) => void
}

export const INJECT_COMPOSITION_SELECTION: InjectionKey<CompositionSelection> =
  Symbol('bkcSelection')

/**
 * While editing: the handler gets the selected blocks inside the composition
 * each time the selection changes, wherever it changed (the structure, search,
 * the history, the keyboard, a click). None when the selection is outside the
 * composition or there is none. Not while dragging, which selects what it
 * presses. Called before the render, so the editor measures the blocks shown.
 * On the page, nothing.
 *
 * It also gets an element that the editor asks to be shown, in place of the
 * selection: the text of a change that is being approved, which needn't be a
 * block. So test what holds an element with `contains()`, and assume nothing
 * else about it.
 */
export function onSelection(handler: SelectionHandler): void {
  const selection = inject(INJECT_COMPOSITION_SELECTION, null)
  if (!selection) return
  selection.add(handler)
  onBeforeUnmount(() => selection.remove(handler))
}

/**
 * While editing: the handler gets the element of a block that becomes the
 * only selected one inside the composition, or an element that the editor
 * asks to be shown (`onSelection`). A placed paragraph in an inactive panel or
 * a closed overlay has no box to point at, so the mechanic shows what holds
 * it: a tab, a slide, an overlay, a step, a side.
 */
export function onReveal(handler: (element: Element) => void): void {
  onSelection((selected) => {
    const [element] = selected
    if (element && selected.length === 1) handler(element)
  })
}

/** The index of the element that holds the target, or -1. */
export function holderIndex(
  elements: Iterable<Pick<Element, 'contains'>>,
  target: Node,
): number {
  let index = 0
  for (const element of elements) {
    if (element.contains(target)) return index
    index++
  }
  return -1
}
