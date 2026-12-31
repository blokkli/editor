import { describe, expect, test } from 'vitest'
import { calculateShownShare } from './index'

/** The part of a window that shows the page: 764 × 620, from (50, 50). */
const AREA = { x: 50, y: 50, width: 764, height: 620 }

describe('calculateShownShare', () => {
  test('a rectangle in the area is shown whole', () => {
    expect(
      calculateShownShare({ x: 100, y: 100, width: 300, height: 200 }, AREA),
    ).toBe(1)
  })

  test('a rectangle that is half out of the area is shown by half', () => {
    expect(
      calculateShownShare({ x: 100, y: 570, width: 300, height: 200 }, AREA),
    ).toBe(0.5)
  })

  test('a rectangle outside of the area is not shown', () => {
    expect(
      calculateShownShare({ x: 100, y: 700, width: 300, height: 200 }, AREA),
    ).toBe(0)
  })

  test('a rectangle that covers the area is shown as much as it can be', () => {
    expect(
      calculateShownShare({ x: 0, y: 0, width: 1280, height: 1120 }, AREA),
    ).toBe(1)
  })

  test('a rectangle wider than the area counts by its height', () => {
    // A block of the page's width, under a sidebar on its right.
    expect(
      calculateShownShare({ x: 0, y: 100, width: 1280, height: 200 }, AREA),
    ).toBe(1)
    expect(
      calculateShownShare({ x: 0, y: 570, width: 1280, height: 200 }, AREA),
    ).toBe(0.5)
  })

  test('a rectangle taller than the area that leaves half of it free', () => {
    expect(
      calculateShownShare({ x: 100, y: 360, width: 300, height: 1120 }, AREA),
    ).toBe(0.5)
  })

  test('nothing is shown of or in an empty rectangle', () => {
    expect(
      calculateShownShare({ x: 100, y: 100, width: 0, height: 200 }, AREA),
    ).toBe(0)
    expect(
      calculateShownShare(
        { x: 100, y: 100, width: 300, height: 200 },
        { x: 50, y: 50, width: 0, height: 0 },
      ),
    ).toBe(0)
  })
})
