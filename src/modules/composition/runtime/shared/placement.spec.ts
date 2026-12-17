import { describe, it, expect } from 'vitest'
import type { CompositionBreakpoint, CompositionFrameWidth } from '../types'
import type {
  CompositionChildNode,
  CompositionImageStyle,
  CompositionNode,
} from './format'
import { MEASURED_TOP_HIDDEN } from './measured'
import type { MeasuredImage } from './measured'
import { FIRST_SCREEN, placeImages } from './placement'

// The sandbox's wide container: 75rem at most, gutters of 16, 32 and 48 px.
const WIDE: CompositionFrameWidth = {
  ranges: {
    0: { vw: 100, px: -32 },
    768: { vw: 100, px: -64 },
    1024: { vw: 100, px: -96 },
    1296: { px: 1200 },
  },
}

// A text column that narrows at 1280 px: 10, then 8 of 12 columns.
const SMALL: CompositionFrameWidth = {
  ranges: {
    0: { vw: 100, px: -32 },
    768: { vw: 83.33, px: -29 },
    1024: { vw: 83.33, px: -57 },
    1280: { vw: 66.67, px: -56 },
    1380: { px: 864 },
  },
}

// The whole window: the composition's width is the window's.
const FULL: CompositionFrameWidth = { ranges: { 0: { vw: 100 } } }

const BREAKPOINTS = {
  sm: { label: 'S', minWidth: '30rem' },
  md: { label: 'M', minWidth: '48rem' },
  lg: { label: 'L', minWidth: '64rem' },
}

function child(key: string, imageStyle?: CompositionImageStyle) {
  return {
    kind: 'child',
    key,
    bundle: 'image',
    ...(imageStyle ? { imageStyle } : {}),
  } satisfies CompositionChildNode
}

function image(
  ranges: MeasuredImage['ranges'],
  top = 0,
  by: MeasuredImage['by'] = 'composition',
): MeasuredImage {
  return { by, top, ranges }
}

/** The placement of one image, measured, in a frame. */
function measuredPlacement(
  measured: MeasuredImage,
  frame: CompositionFrameWidth | undefined = WIDE,
) {
  const node = child('a')
  return placeImages({
    tree: [node],
    measured: new Map([['a', measured]]),
    frame,
    breakpoints: BREAKPOINTS,
  })(node)
}

/** The placement of one image without a measurement: its style, or none. */
function unmeasuredPlacement(
  style: CompositionImageStyle | undefined,
  frame: CompositionFrameWidth | undefined,
  breakpoints: Record<string, CompositionBreakpoint> = BREAKPOINTS,
) {
  const node = child('a', style)
  return placeImages({ tree: [node], measured: null, frame, breakpoints })(node)
}

describe('placeImages: the measured box in its frame', () => {
  it('composes the frame and the box into sizes per window width', () => {
    // A year's picture: as wide as the composition, half of it less 24 px
    // from 768 px.
    const placement = measuredPlacement(
      image([
        { from: 0, width: [1, 0], ratio: 1.3333 },
        { from: 768, width: [0.5, -24], ratio: 1.3333 },
      ]),
    )
    const sizes =
      '(min-width: 1296px) 576px, (min-width: 1024px) calc(50vw - 72px), (min-width: 832px) calc(50vw - 56px), (min-width: 768px) calc(100vw - 64px), calc(100vw - 32px)'
    expect(placement.sizes).toBe(sizes)
    expect(placement.sources).toEqual([
      { sizes, ratio: 1.3333, minWidth: 288, maxWidth: 768 },
    ])
    expect(placement.maxWidth).toBe(768)
  })

  it('gives a source per shape, the widest windows first', () => {
    // 4:3, then 16:9 from a composition of 768 px: a window of 832 px.
    const placement = measuredPlacement(
      image([
        { from: 0, width: [1, 0], ratio: 1.3333 },
        { from: 768, width: [1, 0], ratio: 1.7777 },
      ]),
    )
    expect(placement.sizes).toBe(
      '(min-width: 1296px) 1200px, (min-width: 1024px) calc(100vw - 96px), (min-width: 768px) calc(100vw - 64px), calc(100vw - 32px)',
    )
    expect(placement.sources).toEqual([
      {
        media: '(min-width: 832px)',
        sizes:
          '(min-width: 1296px) 1200px, (min-width: 1024px) calc(100vw - 96px), calc(100vw - 64px)',
        ratio: 1.7777,
        minWidth: 768,
        maxWidth: 1200,
      },
      {
        sizes: '(min-width: 768px) calc(100vw - 64px), calc(100vw - 32px)',
        ratio: 1.3333,
        minWidth: 288,
        maxWidth: 768,
      },
    ])
  })

  it('widens the sizes for a file wider than its box, which it covers uncropped', () => {
    const placement = measuredPlacement(
      image([{ from: 0, width: [0.5, 0], ratio: 1 }]),
    )
    expect(placement.sizes).toBe(
      '(min-width: 1296px) 600px, (min-width: 1024px) calc(50vw - 48px), (min-width: 768px) calc(50vw - 32px), calc(50vw - 16px)',
    )
    expect(placement.sizesFor(1.5)).toBe(
      '(min-width: 1296px) 900px, (min-width: 1024px) calc(75vw - 72px), (min-width: 768px) calc(75vw - 48px), calc(75vw - 24px)',
    )
    // A file as wide as its box or narrower, or no shape: the box's sizes.
    expect(placement.sizesFor(1)).toBe(placement.sizes)
    expect(placement.sizesFor(0.75)).toBe(placement.sizes)
    expect(placement.sizesFor(Number.NaN)).toBe(placement.sizes)

    // A box that takes the image's height: the file shows at its width.
    const free = measuredPlacement(image([{ from: 0, width: [0.5, 0] }]))
    expect(free.sizesFor(1.5)).toBe(free.sizes)

    // A 4:3 box, its ratio stored to 4 decimals, and a 4:3 file: the same.
    const four = measuredPlacement(
      image([{ from: 0, width: [1, 0], ratio: 1.3333 }]),
    )
    expect(four.sizesFor(4 / 3)).toBe(four.sizes)
  })

  it('follows a frame that narrows, back into an earlier range of the box', () => {
    // Full width up to a composition of 900 px, half of it from there: the
    // column reaches 900 px only between 1149 and 1280 px.
    const placement = measuredPlacement(
      image([
        { from: 0, width: [1, 0] },
        { from: 900, width: [0.5, 0] },
      ]),
      SMALL,
    )
    expect(placement.sizes).toBe(
      '(min-width: 1380px) 864px, (min-width: 1280px) calc(66.67vw - 56px), (min-width: 1149px) calc(41.67vw - 28px), (min-width: 1024px) calc(83.33vw - 57px), (min-width: 768px) calc(83.33vw - 29px), calc(100vw - 32px)',
    )
  })

  it('takes the window for an image in the top layer, not the frame', () => {
    // A dialog: 80 % of the window, 400 px at most.
    const placement = measuredPlacement(
      image(
        [
          { from: 0, width: [0.8, 0], ratio: 1.5 },
          { from: 500, width: [0, 400], ratio: 1.5 },
        ],
        MEASURED_TOP_HIDDEN,
        'window',
      ),
    )
    expect(placement.sizes).toBe('(min-width: 500px) 400px, 80vw')
    expect(placement.sources).toEqual([
      {
        sizes: '(min-width: 500px) 400px, 80vw',
        ratio: 1.5,
        minWidth: 256,
        maxWidth: 400,
      },
    ])
  })

  it('crops a source at its tallest shape, and starts another past 10 %', () => {
    const placement = measuredPlacement(
      image([
        { from: 0, width: [1, 0], ratio: 1.5 },
        // Not shown: no box to crop for.
        { from: 600, width: [0, 0] },
        { from: 900, width: [0.5, 0], ratio: 1.4 },
        { from: 1200, width: [0.5, 0], ratio: 1 },
      ]),
      FULL,
    )
    expect(placement.sizes).toBe(
      '(min-width: 900px) 50vw, (min-width: 600px) 1px, 100vw',
    )
    expect(placement.sources).toEqual([
      {
        media: '(min-width: 1200px)',
        sizes: '50vw',
        ratio: 1,
        minWidth: 600,
        maxWidth: 960,
      },
      {
        sizes: '(min-width: 900px) 50vw, (min-width: 600px) 1px, 100vw',
        ratio: 1.4,
        minWidth: 320,
        maxWidth: 600,
      },
    ])
  })

  it('keeps the widths it reads within 1 and 4096 px', () => {
    const placement = measuredPlacement(
      image([{ from: 0, width: [2, 4096] }]),
      FULL,
    )
    expect(placement.sizes).toBe('calc(200vw + 4096px)')
    expect(placement.sources[0]).toMatchObject({
      minWidth: 4096,
      maxWidth: 4096,
    })
    expect(placement.maxWidth).toBe(4096)
  })
})

describe('placeImages: without a measurement', () => {
  it("gives a placed paragraph without one the frame's width, uncropped", () => {
    const placement = unmeasuredPlacement(undefined, WIDE)
    const sizes =
      '(min-width: 1296px) 1200px, (min-width: 1024px) calc(100vw - 96px), (min-width: 768px) calc(100vw - 64px), calc(100vw - 32px)'
    expect(placement.sizes).toBe(sizes)
    expect(placement.sources).toEqual([
      { sizes, minWidth: 288, maxWidth: 1200 },
    ])
    expect(placement.sizesFor(2)).toBe(sizes)
    expect(placement).toMatchObject({ eager: false, priority: false })
  })

  it('sizes an image the measurement left out without it, and loads it lazily', () => {
    const measured = child('measured')
    const styled = child('styled', { width: '50%', priority: true })
    const plain = child('plain')
    const placementOf = placeImages({
      tree: [measured, styled, plain],
      measured: new Map([['measured', image([{ from: 0, width: [0.5, 0] }])]]),
      frame: WIDE,
      breakpoints: BREAKPOINTS,
      atTop: true,
    })
    // Its old style still sizes it; its priority doesn't: the measurement
    // decides the loading.
    expect(placementOf(styled).sizes).toBe(placementOf(measured).sizes)
    expect(placementOf(styled)).toMatchObject({
      eager: false,
      priority: false,
    })
    expect(placementOf(plain).sizes).toBe(
      '(min-width: 1296px) 1200px, (min-width: 1024px) calc(100vw - 96px), (min-width: 768px) calc(100vw - 64px), calc(100vw - 32px)',
    )
  })

  it("sizes an old tree's image by the agent's widths at each breakpoint", () => {
    const placement = unmeasuredPlacement(
      { width: { base: '100%', md: '50%' }, ratio: '4/3' },
      WIDE,
    )
    expect(placement.sizes).toBe(
      '(min-width: 1296px) 600px, (min-width: 1024px) calc(50vw - 48px), (min-width: 832px) calc(50vw - 32px), (min-width: 768px) calc(100vw - 64px), calc(100vw - 32px)',
    )
    expect(placement.maxWidth).toBe(768)
    expect(placement.sources.map((s) => s.ratio)).toEqual([1.3333])
    expect(placement).toMatchObject({ eager: false, priority: false })
  })

  it("takes an old tree's fixed length", () => {
    const placement = unmeasuredPlacement({ width: '20rem' }, WIDE)
    expect(placement.sizes).toBe('320px')
    expect(placement.maxWidth).toBe(320)
    expect(placement.sources[0]!.ratio).toBeUndefined()
  })

  it("loads an old tree's image with priority first", () => {
    const placement = unmeasuredPlacement({ priority: true }, WIDE)
    expect(placement).toMatchObject({ eager: true, priority: true })
  })

  it('takes the whole window up to 1920 px without a frame', () => {
    const placement = unmeasuredPlacement({}, undefined)
    expect(placement.sizes).toBe('(min-width: 1920px) 1920px, 100vw')
    expect(placement.maxWidth).toBe(1920)
  })

  it('follows the frame from range to range', () => {
    const placement = unmeasuredPlacement(
      {},
      {
        ranges: {
          0: { vw: 100 },
          600: { vw: 100, px: -40 },
          1040: { px: 1000 },
        },
      },
      {},
    )
    expect(placement.sizes).toBe(
      '(min-width: 1040px) 1000px, (min-width: 600px) calc(100vw - 40px), 100vw',
    )
  })

  it('takes a share of a frame that narrows', () => {
    const placement = unmeasuredPlacement(
      { width: { base: '100%', md: '50%' } },
      {
        ranges: {
          0: { vw: 100, px: -32 },
          768: { vw: 83.33, px: -29 },
          1280: { vw: 66.67, px: -56 },
          1380: { px: 864 },
        },
      },
    )
    expect(placement.sizes).toBe(
      '(min-width: 1380px) 432px, (min-width: 1280px) calc(33.34vw - 28px), (min-width: 957px) calc(41.67vw - 14px), (min-width: 768px) calc(83.33vw - 29px), calc(100vw - 32px)',
    )
  })

  it('leaves out frame entries that are no width', () => {
    const placement = unmeasuredPlacement(
      {},
      {
        ranges: {
          0: { vw: 100 },
          1000: { px: 1000 },
          500: { vw: -10 },
          ['x' as unknown as number]: { px: 10 },
        },
      },
      {},
    )
    expect(placement.sizes).toBe('(min-width: 1000px) 1000px, 100vw')
  })
})

describe('placeImages: loading', () => {
  const hero = child('hero')
  const side = child('side')
  const below = child('below')
  const inTab = child('in-tab')
  const tree: CompositionNode[] = [hero, side, below, inTab]
  const measured = new Map([
    ['hero', image([{ from: 0, width: [1, 0], ratio: 1.3333 }], 0)],
    ['side', image([{ from: 0, width: [0.5, 0], ratio: 1 }], 500)],
    [
      'below',
      image([{ from: 0, width: [1, 0], ratio: 1 }], FIRST_SCREEN + 100),
    ],
    [
      'in-tab',
      image([{ from: 0, width: [1, 0], ratio: 1 }], MEASURED_TOP_HIDDEN),
    ],
  ])

  function loading(atTop: boolean) {
    const placementOf = placeImages({
      tree,
      measured,
      frame: WIDE,
      breakpoints: BREAKPOINTS,
      atTop,
    })
    return Object.fromEntries(
      [hero, side, below, inTab].map((node) => {
        const { eager, priority } = placementOf(node)
        return [node.key, { eager, priority }]
      }),
    )
  }

  it('loads everything lazily below the top of the page', () => {
    expect(loading(false)).toEqual({
      hero: { eager: false, priority: false },
      side: { eager: false, priority: false },
      below: { eager: false, priority: false },
      'in-tab': { eager: false, priority: false },
    })
  })

  it('loads the first screen at the top of the page, the largest first', () => {
    expect(loading(true)).toEqual({
      hero: { eager: true, priority: true },
      side: { eager: true, priority: false },
      below: { eager: false, priority: false },
      'in-tab': { eager: false, priority: false },
    })
  })

  it('counts a box without a shape as a square, and picks the first of equals', () => {
    const first = child('first')
    const second = child('second')
    const shaped = child('shaped')
    const placementOf = placeImages({
      tree: [shaped, first, second],
      measured: new Map([
        // 288 × 216 px on a phone.
        ['shaped', image([{ from: 0, width: [1, 0], ratio: 1.3333 }])],
        // 288 × 288 px, counted as a square.
        ['first', image([{ from: 0, width: [1, 0] }])],
        ['second', image([{ from: 0, width: [1, 0] }])],
      ]),
      frame: WIDE,
      breakpoints: BREAKPOINTS,
      atTop: true,
    })
    expect(
      [shaped, first, second].map((node) => placementOf(node).priority),
    ).toEqual([false, true, false])
  })
})
