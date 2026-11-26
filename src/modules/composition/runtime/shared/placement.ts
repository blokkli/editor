// How wide an image is shown, from what the agent wrote (`:image-style`) and
// the site's current layout: the renderer computes it when it renders, so a
// changed layout applies without compiling again. No imports outside this
// folder (types aside).

import type { CompositionBreakpoint, CompositionLayout } from '../types'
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

/**
 * The image's sizes per window width: its share of the composition (a
 * percentage, or a fixed length) at each of the composition's breakpoints,
 * and the composition's width at each window width (the window less the
 * layout's inset, at most its largest width).
 */
export function computePlacement(
  style: CompositionImageStyle,
  layout: CompositionLayout | undefined,
  breakpointDefinitions: Record<string, CompositionBreakpoint>,
): CompositionImagePlacement {
  const resolved = layout ?? { maxWidth: 1920, inset: [{ from: 0, inset: 0 }] }
  const insets = [...resolved.inset].sort((a, b) => a.from - b.from)
  if (!insets.length || insets[0]!.from > 0)
    insets.unshift({ from: 0, inset: 0 })
  const insetAt = (w: number) =>
    insets.filter((i) => i.from <= w).at(-1)?.inset ?? 0

  const breakpoints = Object.entries(breakpointDefinitions)
    .map(([id, b]) => ({ id, min: toPx(b.minWidth) }))
    .filter((b) => b.min > 0)
    .sort((a, b) => a.min - b.min)

  // The window widths where something changes: the inset, a breakpoint of the
  // composition, the composition's largest width.
  const points = new Set<number>([0])
  insets.forEach((entry, i) => {
    const next = insets[i + 1]?.from ?? Infinity
    points.add(entry.from)
    for (const w of [
      ...breakpoints.map((b) => b.min + entry.inset),
      resolved.maxWidth + entry.inset,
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
    const width = Math.min(from - inset, resolved.maxWidth)
    const active = breakpoints.filter((b) => b.min <= width).map((b) => b.id)
    const value = resolveAt(style.width, active) ?? '100%'
    const largest = Math.min(to - inset, resolved.maxWidth)
    let range: Range
    if (value.endsWith('%')) {
      const share = Math.min(Math.max(Number.parseFloat(value), 0), 100) / 100
      const capped = from - inset >= resolved.maxWidth
      const size = capped
        ? `${Math.ceil(share * resolved.maxWidth)}px`
        : inset
          ? `calc(${round(share * 100)}vw - ${Math.round(share * inset)}px)`
          : `${round(share * 100)}vw`
      range = {
        from,
        size,
        width: Math.ceil(
          share * (Number.isFinite(largest) ? largest : resolved.maxWidth),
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
