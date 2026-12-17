// The measured widths of an image's box as a few straight lines: what the
// renderer turns into `sizes` and crops.

import { MAX_MEASURED_RANGES } from '../../shared/measured'
import type { MeasuredRange } from '../../shared/measured'

/**
 * A sample: the box at a width (the composition's, or the window's). A width
 * of 0: not shown there. A height of 0: the box takes the image's height.
 */
export type FitPoint = { x: number; width: number; height: number }

/** How far above a sample a range may be at first: 3 %, at least 1 px. */
const TOLERANCE = 0.03

/** How much the box's shape may change within a range at first: one crop. */
const SPREAD = 0.1

/** Past this, the tolerance doesn't double again: one range at the widest. */
const MAX_TOLERANCE = 1

type Line = { a: number; b: number }

function roundDown(value: number, digits: number): number {
  const factor = 10 ** digits
  return Math.floor(value * factor + 1e-9) / factor
}

/** `b` for the slope `a`: the line through the highest sample, to 0.01 px. */
function liftedTo(points: FitPoint[], a: number): Line {
  let b = -Infinity
  for (const p of points) b = Math.max(b, p.width - a * p.x)
  // Rounded up, so that no sample is above the line; -0 as 0.
  return { a, b: Math.ceil(b * 100 - 1e-9) / 100 + 0 }
}

/**
 * The line for a range: through its ends, lifted until no sample is above it,
 * or flat at its widest when that is closer; flat too when the slope is
 * negative (a box that narrows as the composition widens).
 */
function lineFor(points: FitPoint[]): Line {
  const first = points[0]!
  const last = points.at(-1)!
  const flat = liftedTo(points, 0)
  if (last.x === first.x) return flat
  const slope =
    Math.round(((last.width - first.width) / (last.x - first.x)) * 1e4) / 1e4
  if (slope <= 0 || slope > 2) return flat
  const through = liftedTo(points, slope)
  return worstOver(points, through) <= worstOver(points, flat) ? through : flat
}

/** By how much the line is too large at its worst sample, relatively. */
function worstOver(points: FitPoint[], line: Line): number {
  let worst = 0
  for (const p of points) {
    worst = Math.max(worst, (line.a * p.x + line.b - p.width) / p.width)
  }
  return worst
}

/** The box's shape at its tallest: none where it takes the image's height. */
function tallestShape(points: FitPoint[]): number | undefined {
  if (points.some((p) => p.height <= 0)) return undefined
  return roundDown(Math.min(...points.map((p) => p.width / p.height)), 4)
}

/** Whether samples fit in one range: near the line, of about one shape. */
function fits(points: FitPoint[], tolerance: number, spread: number): boolean {
  const takesHeight = points[0]!.height <= 0
  if (points.some((p) => p.height <= 0 !== takesHeight)) return false
  if (!takesHeight) {
    const shapes = points.map((p) => p.width / p.height)
    if (Math.max(...shapes) / Math.min(...shapes) > 1 + spread) return false
  }
  const line = lineFor(points)
  return points.every(
    (p) => line.a * p.x + line.b - p.width <= Math.max(1, p.width * tolerance),
  )
}

function toRange(points: FitPoint[], from: number): MeasuredRange {
  if (points[0]!.width <= 0) return { from, width: [0, 0] }
  const line = lineFor(points)
  const ratio = tallestShape(points)
  return ratio === undefined
    ? { from, width: [line.a, line.b] }
    : { from, width: [line.a, line.b], ratio }
}

/** Each range grows from its first sample while its samples fit. */
function grow(
  points: FitPoint[],
  tolerance: number,
  spread: number,
): MeasuredRange[] {
  const ranges: MeasuredRange[] = []
  let i = 0
  while (i < points.length) {
    const shown = points[i]!.width > 0
    let j = i
    while (j + 1 < points.length) {
      const next = points[j + 1]!
      if (next.width > 0 !== shown) break
      if (shown && !fits(points.slice(i, j + 2), tolerance, spread)) break
      j++
    }
    ranges.push(toRange(points.slice(i, j + 1), i ? points[i]!.x : 0))
    i = j + 1
  }
  return ranges
}

/**
 * The ranges of an image's box: straight lines at or above every sample (never
 * blurry), at most 3 % above any (few wasted bytes), each of about one shape
 * (one crop, cropped at its tallest). With more than 8, both limits double and
 * it fits again; past 100 %, one flat range at the widest box. `tolerance` is
 * the one that fitted.
 */
export function fitRanges(samples: FitPoint[]): {
  ranges: MeasuredRange[]
  tolerance: number
} {
  // The first sample of a width counts.
  const seen = new Map<number, FitPoint>()
  for (const sample of samples) {
    if (!seen.has(sample.x)) seen.set(sample.x, sample)
  }
  const points = [...seen.values()].sort((a, b) => a.x - b.x)
  if (!points.length) return { ranges: [], tolerance: TOLERANCE }

  for (
    let tolerance = TOLERANCE, spread = SPREAD;
    tolerance <= MAX_TOLERANCE;
    tolerance *= 2, spread *= 2
  ) {
    const ranges = grow(points, tolerance, spread)
    if (ranges.length <= MAX_MEASURED_RANGES) {
      return { ranges, tolerance: roundDown(tolerance, 4) }
    }
  }

  const shown = points.filter((p) => p.width > 0)
  if (!shown.length) {
    return { ranges: [{ from: 0, width: [0, 0] }], tolerance: MAX_TOLERANCE }
  }
  const line = liftedTo(shown, 0)
  const ratio = tallestShape(shown)
  return {
    ranges: [
      ratio === undefined
        ? { from: 0, width: [line.a, line.b] }
        : { from: 0, width: [line.a, line.b], ratio },
    ],
    tolerance: MAX_TOLERANCE,
  }
}
