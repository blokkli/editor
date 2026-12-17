import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fitRanges } from './fit'
import type { FitPoint } from './fit'
import type { MeasuredRange } from '../../shared/measured'
import { measuredFor, readMeasured } from '../../shared/measured'

// The jubilee page's compositions, measured with stand-ins every 2 px of the
// composition's width (the dialog: of the window's) on 2026-12-16: a year
// card (4:3, a grid of 1 to 3 columns), `band` (a grid row next to text, its
// shape changing with it), a slide card, and the dialog.
const FIXTURE = JSON.parse(
  readFileSync(
    new URL('./__fixtures__/jubilee-samples.json', import.meta.url),
    'utf8',
  ),
) as Record<string, { by: string; points: string }>

function pointsOf(key: string): FitPoint[] {
  return FIXTURE[key]!.points.split(';').map((point) => {
    const [x, width, height] = point.split(' ').map(Number)
    return { x: x!, width: width!, height: height! }
  })
}

/** The range that applies at `x`: the last that starts at or before it. */
function rangeAt(ranges: MeasuredRange[], x: number): MeasuredRange {
  return ranges.filter((range) => range.from <= x).at(-1)!
}

function widthAt(ranges: MeasuredRange[], x: number): number {
  const [a, b] = rangeAt(ranges, x).width
  return a * x + b
}

/** At most this much above a sample: the tolerance, or 1 px, and rounding. */
function allowance(width: number, tolerance: number): number {
  return Math.max(1, width * tolerance) + 0.02
}

/** By how much the ranges are too large at the worst sample. */
function largestOverestimate(ranges: MeasuredRange[], points: FitPoint[]) {
  return Math.max(...points.map((p) => widthAt(ranges, p.x) / p.width - 1))
}

describe('fitRanges', () => {
  it.each([
    ['year-1227', 3, 0.03],
    ['band', 6, 0.03],
    ['memories-image', 7, 0.03],
    ['dialog', 5, 0.06],
  ])('fits %s in %i ranges', (key, count, tolerance) => {
    const fitted = fitRanges(pointsOf(key))
    expect(fitted.ranges).toHaveLength(count)
    expect(fitted.tolerance).toBe(tolerance)
  })

  it.each(['year-1227', 'band', 'memories-image', 'dialog'])(
    'never fits %s below a sample, nor more than the tolerance above',
    (key) => {
      const points = pointsOf(key)
      const { ranges, tolerance } = fitRanges(points)
      for (const point of points) {
        const width = widthAt(ranges, point.x)
        // Floating point aside: 479.99999999999994 for 480.
        expect(width).toBeGreaterThanOrEqual(point.width - 1e-9)
        expect(width - point.width).toBeLessThanOrEqual(
          allowance(point.width, tolerance),
        )
      }
    },
  )

  it.each(['year-1227', 'band', 'memories-image', 'dialog'])(
    "crops %s at each range's tallest shape, within 10 % of every sample",
    (key) => {
      const points = pointsOf(key)
      const { ranges, tolerance } = fitRanges(points)
      const spread = (tolerance / 0.03) * 0.1
      for (const point of points) {
        const { ratio } = rangeAt(ranges, point.x)
        expect(ratio).toBeDefined()
        const shape = point.width / point.height
        expect(ratio!).toBeLessThanOrEqual(shape)
        expect(shape / ratio!).toBeLessThanOrEqual(1 + spread + 0.001)
      }
    },
  )

  it('starts the first range at 0, the others at their first sample', () => {
    const { ranges } = fitRanges(pointsOf('year-1227'))
    expect(ranges.map((range) => range.from)).toEqual([0, 490, 768])
  })

  it('gives values the renderer reads', () => {
    const images = Object.fromEntries(
      Object.entries(FIXTURE).map(([key, { by }]) => [
        key,
        { by, top: 0, ranges: fitRanges(pointsOf(key)).ranges },
      ]),
    )
    const read = readMeasured(
      { for: measuredFor('signature'), images },
      'signature',
      Object.keys(images),
    )
    expect(read?.size).toBe(4)
  })

  it('fits a width that jumps at every sample in one range, too large', () => {
    const points = Array.from({ length: 801 }, (_, n) => ({
      x: 320 + 2 * n,
      width: 300 + ((n * 7) % 13) * 9,
      height: 0,
    }))
    const { ranges } = fitRanges(points)
    expect(ranges).toEqual([{ from: 0, width: [0, 408] }])
    expect(largestOverestimate(ranges, points)).toBeCloseTo(0.36, 2)
  })

  it('fits a shape going from 1:1 to 3:1 in ranges of one crop each', () => {
    const points = Array.from({ length: 801 }, (_, n) => ({
      x: 320 + 2 * n,
      width: 320 + 2 * n,
      height: (320 + 2 * n) / (1 + n / 400),
    }))
    const { ranges, tolerance } = fitRanges(points)
    expect(ranges).toHaveLength(6)
    expect(tolerance).toBe(0.06)
    expect(largestOverestimate(ranges, points)).toBeLessThan(0.001)
  })

  it('fits the widths where the box is not shown as [0, 0]', () => {
    const points = Array.from({ length: 200 }, (_, n) => {
      const x = 320 + 2 * n
      return x < 600 || x >= 700
        ? { x, width: 0, height: 0 }
        : { x, width: x / 2, height: x / 2 }
    })
    expect(fitRanges(points).ranges).toEqual([
      { from: 0, width: [0, 0] },
      { from: 600, width: [0.5, 0], ratio: 1 },
      { from: 700, width: [0, 0] },
    ])
  })

  it('gives no ratio where the box takes the image’s height', () => {
    const points = Array.from({ length: 100 }, (_, n) => ({
      x: 320 + 2 * n,
      width: 320 + 2 * n,
      height: 0,
    }))
    expect(fitRanges(points).ranges).toEqual([{ from: 0, width: [1, 0] }])
  })

  it('fits a box that narrows as the composition widens at its widest', () => {
    const points = Array.from({ length: 100 }, (_, n) => ({
      x: 320 + 2 * n,
      width: 500 - n,
      height: 0,
    }))
    const { ranges } = fitRanges(points)
    for (const range of ranges) {
      expect(range.width[0]).toBeGreaterThanOrEqual(0)
    }
    for (const point of points) {
      expect(widthAt(ranges, point.x)).toBeGreaterThanOrEqual(
        point.width - 1e-9,
      )
    }
  })

  it('fits a box shown at every other sample in one range at its widest', () => {
    const points = Array.from({ length: 100 }, (_, n) => ({
      x: 320 + 2 * n,
      width: n % 2 ? 0 : 200 + n,
      height: n % 2 ? 0 : 100,
    }))
    expect(fitRanges(points).ranges).toEqual([
      { from: 0, width: [0, 298], ratio: 2 },
    ])
  })

  it('fits samples in any order, the first of a width counting', () => {
    const points = [
      { x: 400, width: 400, height: 300 },
      { x: 300, width: 300, height: 225 },
      { x: 400, width: 999, height: 1 },
    ]
    expect(fitRanges(points).ranges).toEqual([
      { from: 0, width: [1, 0], ratio: 1.3333 },
    ])
  })
})
