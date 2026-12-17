// How wide a placed image is shown, how it's cropped and when it loads: from
// its box as the editor measured it when the composition was written
// (`measured`), in the frame around the composition (`frame` in tokens.ts).
// The renderer computes it when it renders, so a changed frame applies
// without writing again. Without a measurement: an old tree's `:image-style`,
// else the frame's width. No imports outside this folder (types aside).

import type { CompositionBreakpoint, CompositionFrameWidth } from '../types'
import type {
  CompositionChildNode,
  CompositionImageStyle,
  CompositionNode,
} from './format'
import { nodesInOrder } from './format'
import type { MeasuredImage, MeasuredRange } from './measured'
import { frameLines, NARROWEST_WINDOW, toPx, WIDEST_WINDOW } from './frame'
import type { FrameLine } from './frame'

/** One crop of the image, for the window widths in its `media`. */
export type CompositionImageSource = {
  /** `(min-width: 832px)`: from that window width on. None on the narrowest. */
  media?: string
  /** The `sizes` attribute for these window widths. */
  sizes: string
  /**
   * Width over height of the crop to load: the tallest shape its box takes
   * here. None where the box takes the image's own height: uncropped.
   */
  ratio?: number
  /** The narrowest the image is shown at here, in CSS pixels. */
  minWidth: number
  /** The widest. */
  maxWidth: number
}

/** What a placed image's component gets. */
export type CompositionImagePlacement = {
  /**
   * A `<source>` each, the widest windows first: at least one. The last has
   * no `media`.
   */
  sources: CompositionImageSource[]
  /** The `sizes` attribute for every window width: an `<img>` without crops. */
  sizes: string
  /**
   * The `sizes` attribute for a file of this shape (width over height),
   * uncropped: where its box is narrower than the file, the image covers the
   * box wider than it (`object-fit: cover`), and so loads wider.
   */
  sizesFor: (fileRatio: number) => string
  /** The widest the image is shown at, in CSS pixels. */
  maxWidth: number
  /** In the page's first screen: not loaded lazily. */
  eager: boolean
  /** The largest image of the first screen: `fetchpriority="high"`. */
  priority: boolean
}

/**
 * How far below the composition's top an image loads with the page, when
 * the composition is at the top of the page: a phone's screen, and the
 * page's header above the composition.
 */
export const FIRST_SCREEN = 800

/** How much a box's shape may change within one crop: 10 %. */
const SHAPE_SPREAD = 1.1

/** The widest an image is loaded at, in CSS pixels. */
const MAX_WIDTH = 4096

/**
 * Ratios are stored to 4 decimals: a file within that of its box has the
 * box's shape (a 4:3 file in a box stored as 1.3333).
 */
const RATIO_PRECISION = 0.0001

/**
 * From a window width on, up to the next: the image is `p × window + q` px
 * wide, its box of the shape `ratio` (none: it takes the image's height).
 */
type WindowRange = {
  from: number
  to: number
  p: number
  q: number
  ratio?: number
  /** Not shown at these window widths. */
  hidden: boolean
}

/** Rounded up to `digits` decimals, past float noise. */
function roundUp(value: number, digits = 0): number {
  const factor = 10 ** digits
  return Math.ceil(value * factor - 1e-6) / factor + 0
}

function clampWidth(value: number): number {
  return Math.min(MAX_WIDTH, Math.max(1, Math.ceil(value - 1e-6)))
}

/** The range of the box at a width: the last that starts at or below it. */
function rangeAt(ranges: MeasuredRange[], width: number): MeasuredRange {
  return ranges.filter((r) => r.from <= width).at(-1) ?? ranges[0]!
}

function windowRange(
  from: number,
  to: number,
  range: MeasuredRange,
  line: FrameLine,
): WindowRange {
  const [a, b] = range.width
  return {
    from,
    to,
    p: a * line.p,
    q: a * line.q + b,
    ...(range.ratio !== undefined ? { ratio: range.ratio } : {}),
    hidden: a === 0 && b === 0,
  }
}

/**
 * The image's width per window range: its box's ranges are over the
 * composition's width, which the frame gives per window width (a line per
 * range of its own); a box in the top layer follows the window itself.
 */
function windowRanges(image: MeasuredImage, lines: FrameLine[]): WindowRange[] {
  const ranges = image.ranges
  if (!ranges.length) return []
  const result: WindowRange[] = []
  if (image.by === 'window') {
    ranges.forEach((range, i) => {
      const from = i === 0 ? 0 : range.from
      const to = ranges[i + 1]?.from ?? Infinity
      result.push(windowRange(from, to, range, { from, p: 1, q: 0 }))
    })
  } else {
    lines.forEach((line, i) => {
      const to = lines[i + 1]?.from ?? Infinity
      // Where the composition reaches the start of one of the box's ranges.
      const starts = new Set([line.from])
      if (line.p > 0) {
        for (const range of ranges.slice(1)) {
          const window = Math.ceil((range.from - line.q) / line.p - 1e-9)
          if (window > line.from && window < to) starts.add(window)
        }
      }
      const sorted = [...starts].sort((x, y) => x - y)
      sorted.forEach((from, j) => {
        const range = rangeAt(ranges, line.p * from + line.q)
        result.push(windowRange(from, sorted[j + 1] ?? to, range, line))
      })
    })
  }
  // Neighbours with the same line and shape are one range.
  return result.reduce<WindowRange[]>((merged, range) => {
    const previous = merged.at(-1)
    if (
      previous &&
      previous.p === range.p &&
      previous.q === range.q &&
      previous.ratio === range.ratio
    ) {
      previous.to = range.to
    } else {
      merged.push({ ...range })
    }
    return merged
  }, [])
}

/** The window widths a range's widths are read at: from 320 to 1920 px. */
function endsOf(range: WindowRange): [number, number] {
  const start =
    range.from < NARROWEST_WINDOW && range.to > NARROWEST_WINDOW
      ? NARROWEST_WINDOW
      : range.from
  const end = Number.isFinite(range.to)
    ? range.to
    : Math.max(range.from, WIDEST_WINDOW)
  return [start, end]
}

/** A range's size in the `sizes` attribute, its width times `factor`. */
function sizeOf(range: WindowRange, factor = 1): string {
  const p = range.p * factor
  const q = range.q * factor
  const [start, end] = endsOf(range)
  if (Math.max(p * start + q, p * end + q) <= 1) return '1px'
  if (p === 0) return `${clampWidth(q)}px`
  const vw = roundUp(p * 100, 2)
  const px = roundUp(q)
  if (!px) return `${vw}vw`
  return `calc(${vw}vw ${px < 0 ? '-' : '+'} ${Math.abs(px)}px)`
}

/**
 * The `sizes` attribute of some window ranges, the widest first: the
 * narrowest without a condition (it starts at 0, or the source's media
 * starts it).
 */
function joinSizes(
  ranges: WindowRange[],
  size: (range: WindowRange) => string,
): string {
  const entries: { from: number; size: string }[] = []
  for (const range of ranges) {
    const value = size(range)
    if (entries.at(-1)?.size === value) continue
    entries.push({ from: range.from, size: value })
  }
  return entries
    .map((entry, i) =>
      i === 0 ? entry.size : `(min-width: ${entry.from}px) ${entry.size}`,
    )
    .reverse()
    .join(', ')
}

/** The narrowest and widest the image is shown at in some window ranges. */
function widthsOf(ranges: WindowRange[]): [number, number] {
  const shown = ranges.filter((range) => !range.hidden)
  if (!shown.length) return [1, 1]
  const widths = shown.flatMap((range) =>
    endsOf(range).map((window) => range.p * window + range.q),
  )
  return [clampWidth(Math.min(...widths)), clampWidth(Math.max(...widths))]
}

/**
 * Whether a range is cropped like a group: a hidden range goes with any,
 * one without a shape with those without, a shape within 10 % of theirs.
 */
function sameCrop(group: WindowRange[], range: WindowRange): boolean {
  if (range.hidden) return true
  const shaped = group.filter((r) => !r.hidden)
  if (!shaped.length) return true
  if (range.ratio === undefined) {
    return shaped.every((r) => r.ratio === undefined)
  }
  const ratios = shaped.map((r) => r.ratio)
  if (ratios.some((ratio) => ratio === undefined)) return false
  const all = [...(ratios as number[]), range.ratio]
  return Math.max(...all) / Math.min(...all) <= SHAPE_SPREAD + 1e-9
}

function sourcesOf(ranges: WindowRange[]): CompositionImageSource[] {
  const groups: WindowRange[][] = []
  for (const range of ranges) {
    const group = groups.at(-1)
    if (group && sameCrop(group, range)) group.push(range)
    else groups.push([range])
  }
  return groups
    .map((group) => {
      const ratios = group.flatMap((r) =>
        !r.hidden && r.ratio !== undefined ? [r.ratio] : [],
      )
      const [minWidth, maxWidth] = widthsOf(group)
      const from = group[0]!.from
      return {
        ...(from > 0 ? { media: `(min-width: ${from}px)` } : {}),
        sizes: joinSizes(group, (r) => sizeOf(r)),
        ...(ratios.length ? { ratio: Math.min(...ratios) } : {}),
        minWidth,
        maxWidth,
      }
    })
    .reverse()
}

/**
 * An image's sizes and crops, and its area on a phone (to find the largest
 * of the first screen).
 */
function placeImage(
  image: MeasuredImage,
  lines: FrameLine[],
): {
  placement: Omit<CompositionImagePlacement, 'eager' | 'priority'>
  area: number
} {
  const ranges = windowRanges(image, lines)
  const sizes = joinSizes(ranges, (r) => sizeOf(r))
  const sources = sourcesOf(ranges)
  const onPhone =
    ranges.filter((r) => r.from <= NARROWEST_WINDOW).at(-1) ?? ranges[0]
  const width = onPhone
    ? Math.max(0, onPhone.p * NARROWEST_WINDOW + onPhone.q)
    : 0
  return {
    placement: {
      sources,
      sizes,
      sizesFor: (fileRatio) => {
        if (!Number.isFinite(fileRatio) || fileRatio <= 0) return sizes
        return joinSizes(ranges, (r) =>
          sizeOf(
            r,
            r.ratio !== undefined && fileRatio > r.ratio + RATIO_PRECISION
              ? fileRatio / r.ratio
              : 1,
          ),
        )
      },
      maxWidth: Math.max(...sources.map((source) => source.maxWidth)),
    },
    area: (width * width) / (onPhone?.ratio ?? 1),
  }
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
  return Number.isFinite(ratio) && ratio > 0
    ? Math.round(ratio * 10000) / 10000
    : undefined
}

/**
 * An old tree's `:image-style` as the box's ranges over the composition's
 * width: the agent's share (a percentage) or length at each of the
 * composition's breakpoints, cropped at its ratio.
 */
function rangesFromStyle(
  style: CompositionImageStyle,
  breakpointDefinitions: Record<string, CompositionBreakpoint>,
): MeasuredRange[] {
  const breakpoints = Object.entries(breakpointDefinitions)
    .map(([id, b]) => ({ id, min: toPx(b.minWidth) }))
    .filter((b) => b.min > 0)
    .sort((a, b) => a.min - b.min)
  const ratio = parseRatio(style.ratio)
  const ranges: MeasuredRange[] = []
  for (const from of [0, ...breakpoints.map((b) => b.min)]) {
    const active = breakpoints.filter((b) => b.min <= from).map((b) => b.id)
    const value = resolveAt(style.width, active) ?? '100%'
    let width: [number, number]
    if (value.endsWith('%')) {
      const share = Number.parseFloat(value)
      width = [
        Number.isFinite(share) ? Math.min(Math.max(share, 0), 100) / 100 : 1,
        0,
      ]
    } else {
      width = [0, Math.ceil(toPx(value))]
    }
    const previous = ranges.at(-1)
    if (
      previous &&
      previous.width[0] === width[0] &&
      previous.width[1] === width[1]
    ) {
      continue
    }
    ranges.push({ from, width, ...(ratio ? { ratio } : {}) })
  }
  return ranges
}

/** As wide as the composition, uncropped: its frame's width. */
const FRAME_WIDTH: MeasuredImage = {
  by: 'composition',
  top: 0,
  ranges: [{ from: 0, width: [1, 0] }],
}

/**
 * The placement of each paragraph a composition places, by its node: an
 * image's sizes, crops and loading.
 *
 * - Measured (`readMeasured`): its box in the frame. At the top of the page
 *   (`atTop`), an image within the first screen loads with it, and the
 *   largest of them on a phone first; elsewhere, all lazily.
 * - Else an old tree's `:image-style`: the agent's widths and crop, and its
 *   `priority` if the output has no measurement.
 * - Else the frame's width, uncropped and lazily: too large, never blurry.
 */
export function placeImages(input: {
  /** The checked tree. */
  tree: CompositionNode[]
  measured: ReadonlyMap<string, MeasuredImage> | null
  frame: CompositionFrameWidth | undefined
  breakpoints: Record<string, CompositionBreakpoint>
  atTop?: boolean
}): (node: CompositionChildNode) => CompositionImagePlacement {
  const lines = frameLines(input.frame)
  const byKey = new Map<string, CompositionImagePlacement>()
  let largest: { key: string; area: number } | null = null

  for (const node of nodesInOrder(input.tree)) {
    if (node.kind !== 'child' || byKey.has(node.key)) continue
    const image = input.measured?.get(node.key)
    if (image) {
      const { placement, area } = placeImage(image, lines)
      const eager =
        !!input.atTop && image.by === 'composition' && image.top <= FIRST_SCREEN
      byKey.set(node.key, { ...placement, eager, priority: false })
      if (eager && area > 0 && (!largest || area > largest.area)) {
        largest = { key: node.key, area }
      }
    } else if (node.imageStyle) {
      const ranges = rangesFromStyle(node.imageStyle, input.breakpoints)
      const first = !input.measured && node.imageStyle.priority === true
      byKey.set(node.key, {
        ...placeImage({ ...FRAME_WIDTH, ranges }, lines).placement,
        eager: first,
        priority: first,
      })
    }
  }
  if (largest) byKey.get(largest.key)!.priority = true

  const fallback: CompositionImagePlacement = {
    ...placeImage(FRAME_WIDTH, lines).placement,
    eager: false,
    priority: false,
  }
  return (node) => byKey.get(node.key) ?? fallback
}
