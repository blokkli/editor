// How wide an image is shown, from what the agent wrote (`:image-style`) and
// how wide the frame around a composition makes it (`frame` in tokens.ts):
// the renderer computes it when it renders, so a changed frame applies
// without compiling again. No imports outside this folder (types aside).

import type { CompositionBreakpoint, CompositionFrameWidth } from '../types'
import type { CompositionImageStyle } from './format'
import { frameLines, frameWidthAt, toPx, WIDEST_WINDOW } from './frame'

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

/** A share of `px`, as the `sizes` attribute writes it. */
function pxTerm(px: number): string {
  const rounded = Math.round(px)
  return rounded < 0 ? ` - ${-rounded}px` : ` + ${rounded}px`
}

/**
 * The image's sizes per window width: its share of the composition (a
 * percentage, or a fixed length) at each of the composition's breakpoints,
 * and the composition's width at each window width, from its frame.
 */
export function computePlacement(
  style: CompositionImageStyle,
  frame: CompositionFrameWidth | undefined,
  breakpointDefinitions: Record<string, CompositionBreakpoint>,
): CompositionImagePlacement {
  const lines = frameLines(frame)

  const breakpoints = Object.entries(breakpointDefinitions)
    .map(([id, b]) => ({ id, min: toPx(b.minWidth) }))
    .filter((b) => b.min > 0)
    .sort((a, b) => a.min - b.min)

  // The window widths where something changes: the frame, or a breakpoint of
  // the composition.
  const points = new Set<number>([0])
  lines.forEach((line, i) => {
    const next = lines[i + 1]?.from ?? Infinity
    points.add(line.from)
    if (line.p === 0) return
    for (const b of breakpoints) {
      const w = Math.ceil((b.min - line.q) / line.p)
      if (w > line.from && w < next) points.add(w)
    }
  })
  const starts = [...points].sort((a, b) => a - b)

  type Range = { from: number; size: string; width: number }
  const ranges: Range[] = []
  starts.forEach((from, i) => {
    const to = starts[i + 1] ?? Infinity
    const line = lines.filter((l) => l.from <= from).at(-1) ?? lines[0]!
    const width = frameWidthAt(lines, from)
    const active = breakpoints.filter((b) => b.min <= width).map((b) => b.id)
    const value = resolveAt(style.width, active) ?? '100%'
    // The widest the composition gets in the range: at its end, or, when it
    // grows without end, at the widest window.
    const largest = Math.max(
      0,
      line.p * (Number.isFinite(to) ? to : Math.max(from, WIDEST_WINDOW)) +
        line.q,
    )
    let range: Range
    if (value.endsWith('%')) {
      const share = Math.min(Math.max(Number.parseFloat(value), 0), 100) / 100
      const vw = round(share * line.p * 100)
      const size =
        line.p === 0
          ? `${Math.ceil(share * line.q)}px`
          : Math.round(share * line.q)
            ? `calc(${vw}vw${pxTerm(share * line.q)})`
            : `${vw}vw`
      range = { from, size, width: Math.ceil(share * largest) }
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
