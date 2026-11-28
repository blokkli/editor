/**
 * While editing, the content of a `<Dialog>` or a `<Popover>` shows inline
 * after its trigger, as a box in the flow: not shifted by the browser's or the
 * agent's insets (and the containing block of an absolute close button), and
 * without a scroller of its own, which the editor doesn't follow. Inline, so
 * the agent's rules for the open overlay don't move it.
 */
export const EDITING_BOX_STYLE: Record<string, string> = {
  position: 'relative',
  inset: 'auto',
  'max-height': 'none',
  height: 'auto',
  overflow: 'visible',
}
