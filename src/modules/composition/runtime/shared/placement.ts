// How wide an image is shown, from what the agent wrote (`:image-style`) and
// how wide the site's container makes a composition (`width` in tokens.ts):
// the renderer computes it when it renders, so a changed width applies
// without compiling again. No imports outside this folder (types aside).

import type { CompositionBreakpoint, CompositionWidth } from '../types'
import type { CompositionImageStyle } from './format'

/** What a placed image's component gets: the sizes the site's image styles fill. */
export type CompositionImagePlacement = {
  /** The `sizes` attribute, in window widths. */
  sizes: string
  /** From a window width on: the largest width the image is shown at, in CSS pixels. */
  widths: { from: number; width: number }[]
  /** The largest of them. */
  maxWidth: number
  /** Width over height of the crop the site loads, if the agent chose one. */
  ratio?: number
  /** Above the fold: loaded first, not lazily. */
  priority: boolean
}

/** `48rem` or `768px` in CSS pixels (16 to the rem). */
function toPx(value: string | undefined): number {
  const match = /^(\d+(?:\.\d+)?)(rem|px)?$/.exec((value ?? '').trim())
  if (!match) return 0
  return Number(match[1]) * (match[2] === 'px' ? 1 : 16)
}

/** The value at a breakpoint: the last one set at or below it. */
function resolveAt(
  value: CompositionImageStyle['width'],
  breakpoints: string[],
): string | undefined {
  if (value === undefined) return undefined
  if (typeof value === 'string') return value
  let result = value.base
  for (const id of breakpoints) {
    if (value[id] !== undefined) result = value[id]
  }
  return result
}

function parseRatio(value: string | undefined): number | undefined {
  const match = /^\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*$/.exec(
    value ?? '',
  )
  if (!match) return undefined
  const ratio = Number(match[1]) / Number(match[2])
  return Number.isFinite(ratio) && ratio > 0 ? ratio : undefined
}

function round(value: number, digits = 2): number {
  const f = 10 ** digits
  return Math.round(value * f) / f
}

/** Without a width: the whole window, up to 1920 px. */
const DEFAULT_MAX = 1920

/** The widest the composition gets. */
function maxOf(width: CompositionWidth | undefined): number {
  return width && width.max > 0 ? width.max : DEFAULT_MAX
}

/**
 * Both gutters together from a window width on, from the smallest: none below
 * the smallest window width that names one. A key or value that is no width
 * is left out.
 */
function insetsOf(
  width: CompositionWidth | undefined,
): { from: number; inset: number }[] {
  const insets = Object.entries(width?.gutters ?? {})
    .map(([from, gutter]) => ({ from: Number(from), inset: 2 * gutter }))
    .filter(
      (i) =>
        Number.isFinite(i.from) &&
        i.from >= 0 &&
        Number.isFinite(i.inset) &&
        i.inset >= 0,
    )
    .sort((a, b) => a.from - b.from)
  if (!insets.length || insets[0]!.from > 0)
    insets.unshift({ from: 0, inset: 0 })
  return insets
}

/** The narrowest window the agent is told about: a small phone. */
const NARROWEST_WINDOW = 320

/**
 * What the agent needs to know of its width: how wide the composition is on
 * a small phone (`window`) and at most, and the breakpoints it never reaches.
 */
export function compositionWidthRange(
  width: CompositionWidth | undefined,
  breakpointDefinitions: Record<string, CompositionBreakpoint>,
): {
  window: number
  narrowest: number
  widest: number
  unreachable: string[]
} {
  const max = maxOf(width)
  const inset =
    insetsOf(width)
      .filter((i) => i.from <= NARROWEST_WINDOW)
      .at(-1)?.inset ?? 0
  return {
    window: NARROWEST_WINDOW,
    narrowest: Math.max(0, Math.min(NARROWEST_WINDOW - inset, max)),
    widest: max,
    unreachable: Object.entries(breakpointDefinitions)
      .filter(([, b]) => toPx(b.minWidth) > max)
      .map(([id]) => id),
  }
}

/**
 * The image's sizes per window width: its share of the composition (a
 * percentage, or a fixed length) at each of the composition's breakpoints,
 * and the composition's width at each window width (the window less both
 * gutters, at most its `max`).
 */
export function computePlacement(
  style: CompositionImageStyle,
  compositionWidth: CompositionWidth | undefined,
  breakpointDefinitions: Record<string, CompositionBreakpoint>,
): CompositionImagePlacement {
  const maxWidth = maxOf(compositionWidth)
  const insets = insetsOf(compositionWidth)
  const insetAt = (w: number) =>
    insets.filter((i) => i.from <= w).at(-1)?.inset ?? 0

  const breakpoints = Object.entries(breakpointDefinitions)
    .map(([id, b]) => ({ id, min: toPx(b.minWidth) }))
    .filter((b) => b.min > 0)
    .sort((a, b) => a.min - b.min)

  // The window widths where something changes: a gutter, a breakpoint of the
  // composition, the composition's largest width.
  const points = new Set<number>([0])
  insets.forEach((entry, i) => {
    const next = insets[i + 1]?.from ?? Infinity
    points.add(entry.from)
    for (const w of [
      ...breakpoints.map((b) => b.min + entry.inset),
      maxWidth + entry.inset,
    ]) {
      if (w >= entry.from && w < next) points.add(w)
    }
  })
  const starts = [...points].sort((a, b) => a - b)

  type Range = { from: number; size: string; width: number }
  const ranges: Range[] = []
  starts.forEach((from, i) => {
    const to = starts[i + 1] ?? Infinity
    const inset = insetAt(from)
    const width = Math.min(from - inset, maxWidth)
    const active = breakpoints.filter((b) => b.min <= width).map((b) => b.id)
    const value = resolveAt(style.width, active) ?? '100%'
    const largest = Math.min(to - inset, maxWidth)
    let range: Range
    if (value.endsWith('%')) {
      const share = Math.min(Math.max(Number.parseFloat(value), 0), 100) / 100
      const capped = from - inset >= maxWidth
      const size = capped
        ? `${Math.ceil(share * maxWidth)}px`
        : inset
          ? `calc(${round(share * 100)}vw - ${Math.round(share * inset)}px)`
          : `${round(share * 100)}vw`
      range = {
        from,
        size,
        width: Math.ceil(
          share * (Number.isFinite(largest) ? largest : maxWidth),
        ),
      }
    } else {
      // A fixed length, the same at every window width.
      const px = Math.ceil(toPx(value))
      range = { from, size: `${px}px`, width: px }
    }
    const previous = ranges.at(-1)
    if (previous && previous.size === range.size) {
      previous.width = Math.max(previous.width, range.width)
    } else {
      ranges.push(range)
    }
  })

  const sizes = [...ranges]
    .reverse()
    .map((r) => (r.from ? `(min-width: ${r.from}px) ${r.size}` : r.size))
    .join(', ')

  const ratio = parseRatio(style.ratio)
  return {
    sizes,
    widths: ranges.map((r) => ({ from: r.from, width: r.width })),
    maxWidth: Math.max(...ranges.map((r) => r.width)),
    ...(ratio ? { ratio: round(ratio, 4) } : {}),
    priority: style.priority === true,
  }
}
