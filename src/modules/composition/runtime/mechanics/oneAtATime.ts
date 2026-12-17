/**
 * The "one at a time" engine behind `<Tabs>` (and `<Slides>` and `<Choice>`
 * later): which item is shown first, and where a key moves to. The widgets
 * bring the roles, the focus and the markup.
 */

/** The item whose value is `initial`; the first without one, or if unknown. */
export function initialIndex(
  values: string[],
  initial: string | undefined,
): number {
  const index = initial === undefined ? -1 : values.indexOf(initial)
  return index === -1 ? 0 : index
}

export type KeyOptions = {
  loop: boolean
  rtl?: boolean
  /** `both`: ArrowDown and ArrowUp move too, as in a radio group. */
  arrows?: 'horizontal' | 'both'
}

/**
 * Where a key moves to from `index`: the arrows to the next or previous item
 * (swapped from right to left), Home and End to the first and last. Without
 * `loop`, the arrows stop at the ends. Null for any other key.
 */
export function keyTarget(
  index: number,
  count: number,
  key: string,
  options: KeyOptions,
): number | null {
  if (count < 1) return null
  const forward = options.rtl ? 'ArrowLeft' : 'ArrowRight'
  const back = options.rtl ? 'ArrowRight' : 'ArrowLeft'
  const both = options.arrows === 'both'
  const next = key === forward || (both && key === 'ArrowDown')
  const previous = key === back || (both && key === 'ArrowUp')
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  if (next) {
    if (index + 1 < count) return index + 1
    return options.loop ? 0 : index
  }
  if (previous) {
    if (index > 0) return index - 1
    return options.loop ? count - 1 : index
  }
  return null
}
