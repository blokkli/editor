import type { InjectionKey, Ref } from 'vue'

/** A `<Step>`, as its `<Steps>` knows it. */
export type StepEntry = {
  /** Its index among the steps: the renderer's, which a new tree may change. */
  index: () => number | undefined
  el: HTMLElement
}

/** What a `<Steps>` gives its `<Step>`s. */
export type StepsContext = {
  /** The active step's index. */
  active: Readonly<Ref<number>>
  register: (entry: StepEntry) => void
  unregister: (entry: StepEntry) => void
}

export const INJECT_STEPS: InjectionKey<StepsContext> = Symbol('bkcSteps')

/**
 * The active step, from each step's top (null: it has no box, as in an
 * inactive tab): the last one whose top is at or above the line, in index
 * order, or the first with a box when none is. Null when no step has a box:
 * the state stays.
 */
export function activeStep(
  tops: (number | null | undefined)[],
  line: number,
): number | null {
  let first: number | null = null
  let last: number | null = null
  tops.forEach((top, index) => {
    if (top === null || top === undefined) return
    first ??= index
    if (top <= line) last = index
  })
  return last ?? first
}

/**
 * The step a visual belongs to, from its inherited `--i` (the guide's way to
 * tie a visual to a step): a whole number below the count. Null for anything
 * else, a visual of no step.
 */
export function visualStep(value: string, count: number): number | null {
  const trimmed = value.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const index = Number(trimmed)
  return index < count ? index : null
}

/**
 * The line's place, as a whole percentage of the viewport's height from its
 * top, and the observer's margins for a root of no height there. Rounded, so
 * that the two margins add up to exactly 100%.
 */
export function lineMargins(offset: number): { top: number; margin: string } {
  const top = Math.round(Math.min(Math.max(offset, 0), 1) * 100)
  return { top, margin: `-${top}% 0px -${100 - top}% 0px` }
}
