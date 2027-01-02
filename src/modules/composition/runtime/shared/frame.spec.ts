import { describe, expect, it } from 'vitest'
import {
  describeFrameWidth,
  frameLines,
  frameProblems,
  frameWidthAt,
  resolveFrame,
  windowFor,
} from './frame'
import type { CompositionFrameConfig, CompositionFrameWidth } from '../types'

// The sandbox's containers (main.css), as measured in the browser.
const wide: CompositionFrameWidth = {
  description: 'The wide container.',
  ranges: {
    0: { vw: 100, px: -32 },
    768: { vw: 100, px: -64 },
    1024: { vw: 100, px: -96 },
    1296: { px: 1200 },
  },
}
const content: CompositionFrameWidth = {
  description: 'The text column, with room for the sidebar from lg.',
  ranges: {
    0: { vw: 100, px: -32 },
    768: { vw: 100, px: -64 },
    1024: { vw: 100, px: -448 },
    1280: { vw: 100, px: -544 },
    1296: { px: 752 },
  },
}
const full: CompositionFrameWidth = {
  description: 'The whole window.',
  ranges: { 0: { vw: 100 } },
}
// A project's text column: 10 of 12 columns, 8 of 12 from 1280, at most 864.
const small: CompositionFrameWidth = {
  ranges: {
    0: { vw: 100, px: -32 },
    768: { vw: 83.33, px: -29 },
    1024: { vw: 83.33, px: -57 },
    1280: { vw: 66.67, px: -56 },
    1380: { px: 864 },
  },
}
const byOption: CompositionFrameConfig = {
  option: 'width',
  widths: { content, wide, full },
}

describe('frameWidthAt', () => {
  it("gives a container's content width at a window width", () => {
    const lines = frameLines(content)
    expect(
      [320, 767, 768, 1024, 1279, 1280, 1296, 1920].map((w) =>
        frameWidthAt(lines, w),
      ),
    ).toEqual([288, 735, 704, 576, 831, 736, 752, 752])
  })

  it('follows a share of the window, a frame that narrows included', () => {
    const lines = frameLines(small)
    expect(frameWidthAt(lines, 1279)).toBeCloseTo(1008.79, 1)
    expect(frameWidthAt(lines, 1280)).toBeCloseTo(797.38, 1)
    expect(frameWidthAt(lines, 1500)).toBe(864)
  })

  it('takes the whole window up to 1920 px without a frame', () => {
    const lines = frameLines(undefined)
    expect(frameWidthAt(lines, 375)).toBe(375)
    expect(frameWidthAt(lines, 2560)).toBe(1920)
  })

  it('applies the first range from 0, and leaves out entries that are no width', () => {
    const lines = frameLines({
      ranges: {
        600: { vw: 100, px: -40 },
        1040: { px: 1000 },
        // A key that is no window width, a negative share, a width that is no number.
        ['x' as unknown as number]: { px: 5 },
        800: { vw: -10 },
        900: { px: Number.NaN },
      },
    })
    expect(lines).toEqual([
      { from: 0, p: 1, q: -40 },
      { from: 1040, p: 0, q: 1000 },
    ])
  })

  it('never gives a width below 0', () => {
    expect(frameWidthAt(frameLines(wide), 10)).toBe(0)
  })
})

describe('windowFor', () => {
  it('gives the smallest window at which the frame is that wide', () => {
    const lines = frameLines(wide)
    expect(windowFor(lines, 288)).toBe(320)
    expect(windowFor(lines, 1200)).toBe(1296)
    // A frame that narrows is 800 px wide twice: the smallest window counts.
    expect(windowFor(frameLines(small), 800)).toBeCloseTo(994.8, 1)
  })

  it('gives null for a width the frame never has', () => {
    expect(windowFor(frameLines(wide), 1300)).toBeNull()
  })
})

describe('resolveFrame', () => {
  it("picks the option value's frame", () => {
    expect(resolveFrame(byOption, 'content')).toBe(content)
  })

  it('picks the widest for a value without one, and for none', () => {
    expect(resolveFrame(byOption, 'wid')).toBe(full)
    expect(resolveFrame(byOption, undefined)).toBe(full)
    expect(
      resolveFrame({ option: 'width', widths: { content, wide } }, null),
    ).toBe(wide)
  })

  it('gives the only frame whatever the value', () => {
    expect(resolveFrame(wide, 'content')).toBe(wide)
    expect(resolveFrame(undefined, 'content')).toBeUndefined()
  })
})

describe('describeFrameWidth', () => {
  const breakpoints = {
    md: { label: 'M', minWidth: '48rem' },
    lg: { label: 'L', minWidth: '64rem' },
    xl: { label: 'XL', minWidth: '80rem' },
  }

  it('gives its width on a phone, a tablet and a desktop, and the breakpoints out of reach', () => {
    expect(describeFrameWidth(content, breakpoints)).toEqual({
      at: [
        { device: 'phone', window: 320, width: 288 },
        { device: 'tablet', window: 768, width: 704 },
        { device: 'desktop', window: 1440, width: 752 },
      ],
      // Just below lg, before the sidebar takes its room.
      widest: 960,
      grows: false,
      unreachable: ['lg', 'xl'],
    })
  })

  it('says when it grows with the window', () => {
    expect(describeFrameWidth(full, breakpoints)).toMatchObject({
      widest: 1920,
      grows: true,
      unreachable: [],
    })
  })
})

describe('frameProblems', () => {
  it('finds nothing when the values match', () => {
    expect(frameProblems(byOption, ['content', 'wide', 'full'])).toBeNull()
    expect(frameProblems(wide, null)).toBeNull()
  })

  it('names the option compositions lack', () => {
    expect(frameProblems(byOption, null)).toEqual({
      option: 'width',
      missingOption: true,
      values: [],
    })
  })

  it('names the values only one side has', () => {
    expect(frameProblems(byOption, ['content', 'wide', 'narrow'])).toEqual({
      option: 'width',
      missingOption: false,
      values: ['narrow', 'full'],
    })
  })
})
