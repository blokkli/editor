import { inject, onBeforeUnmount, onMounted } from '#imports'
import type { InjectionKey, Ref } from 'vue'

/**
 * While editing, an open `<Dialog>` or `<Popover>` is out of the flow, as on
 * the page: the composition's layout stays as its CSS was written for. Not in
 * the top layer, which would cover the editor: fixed inside the composition's
 * wrapper, whose layout containment makes it their frame, so no track or
 * clipped box on the way cuts them off.
 * Above the composition's own positioned content. Without a scroller of their
 * own, which the editor doesn't follow. Inline, so the agent's rules for the
 * open overlay don't move them.
 */
const EDITING_LAYER: Record<string, string> = {
  position: 'fixed',
  'z-index': '2147483647',
  'max-height': 'none',
  overflow: 'visible',
}

/** The dialog: centred over the composition, as the modal is on the page. */
export const EDITING_DIALOG_STYLE: Record<string, string> = {
  ...EDITING_LAYER,
  inset: '0',
  margin: 'auto',
}

/** The dialog's backdrop: the composition dimmed. */
export const EDITING_BACKDROP_STYLE: Record<string, string> = {
  position: 'fixed',
  'z-index': '2147483647',
  inset: '0',
  background: 'rgb(0 0 0 / 0.6)',
}

/**
 * The popover: below its trigger, as on the page (the module's rule there is
 * for `[popover]`). Without anchor positioning, where it would be in the flow.
 * Without room above or below it in the composition, it stays below and
 * reaches past the composition: the browser would move it back inside, over
 * its trigger (`unsafe`). On the page, the window is its frame: it stays in
 * it.
 */
export function editingPopoverStyle(anchor: string): Record<string, string> {
  return {
    ...EDITING_LAYER,
    margin: '0',
    'position-anchor': anchor,
    'position-area': 'block-end span-inline-end',
    'position-try-fallbacks': 'flip-block, flip-inline',
    'align-self': 'unsafe start',
  }
}

/** What the renderer gives an open dialog while editing: its frame. */
export type CompositionFrame = {
  /** The composition is at least this tall, for the dialog it holds. */
  hold: (id: symbol, height: number) => void
  release: (id: symbol) => void
}

export const INJECT_COMPOSITION_FRAME: InjectionKey<CompositionFrame> =
  Symbol('bkcFrame')

/**
 * While editing, the composition grows to hold the open box: centred over a
 * composition smaller than itself, it would cover the blocks around it. The
 * composition's own layout stays; only the space below it grows. Closed, the
 * box has no height, which releases it. On the page, nothing.
 */
export function useHeldInFrame(
  element: Readonly<Ref<HTMLElement | null>>,
): void {
  const frame = inject(INJECT_COMPOSITION_FRAME, null)
  if (!frame) return
  const id = Symbol('bkcHeld')
  let observer: ResizeObserver | null = null
  onMounted(() => {
    const el = element.value
    if (!el) return
    observer = new ResizeObserver(() => {
      if (el.offsetHeight) frame.hold(id, el.offsetHeight)
      else frame.release(id)
    })
    observer.observe(el)
  })
  onBeforeUnmount(() => {
    observer?.disconnect()
    frame.release(id)
  })
}
