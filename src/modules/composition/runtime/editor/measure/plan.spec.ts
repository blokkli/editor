import { describe, expect, it } from 'vitest'
import { planSamples } from './plan'
import type { CompositionFrameConfig } from '../../types'

// The sandbox's frames (blokkli/composition/tokens.ts): `content` leaves room
// for a sidebar from 1024 px, so it narrows there (960 px at 1023, 576 at
// 1024); `wide` stops at 1200 px; `full` is the window.
const SANDBOX: CompositionFrameConfig = {
  option: 'width',
  widths: {
    content: {
      description: 'The text column',
      ranges: {
        0: { vw: 100, px: -32 },
        768: { vw: 100, px: -64 },
        1024: { vw: 100, px: -448 },
        1280: { vw: 100, px: -544 },
        1296: { px: 752 },
      },
    },
    wide: {
      description: 'The wide container',
      ranges: {
        0: { vw: 100, px: -32 },
        768: { vw: 100, px: -64 },
        1024: { vw: 100, px: -96 },
        1296: { px: 1200 },
      },
    },
    full: { description: 'The window', ranges: { 0: { vw: 100 } } },
  },
}

function windowAt(samples: { width: number; window: number }[], width: number) {
  return samples.find((sample) => sample.width === width)?.window
}

describe('planSamples', () => {
  it('samples every 2 px from the narrowest to the widest of all frames', () => {
    const { byComposition } = planSamples(SANDBOX, 'wide')
    // content and wide at a 320 px window; full at 1920.
    expect(byComposition[0]!.width).toBe(288)
    expect(byComposition.at(-1)!.width).toBe(1920)
    expect(byComposition[1]!.width - byComposition[0]!.width).toBe(2)
    expect(byComposition).toHaveLength(817)
  })

  it("takes each width's window from the composition's frame", () => {
    const { byComposition } = planSamples(SANDBOX, 'wide')
    expect(windowAt(byComposition, 288)).toBe(320)
    // 704 px at 736 and again at 768: the smallest counts.
    expect(windowAt(byComposition, 704)).toBe(736)
    expect(windowAt(byComposition, 1000)).toBe(1096)
    expect(windowAt(byComposition, 1200)).toBe(1296)
  })

  it("takes another frame's window beyond the composition's", () => {
    const { byComposition } = planSamples(SANDBOX, 'wide')
    // wide stops at 1200: full is that wide at that window.
    expect(windowAt(byComposition, 1202)).toBe(1202)
    expect(windowAt(byComposition, 1920)).toBe(1920)
  })

  it('takes the smallest window of a frame that narrows', () => {
    const { byComposition } = planSamples(SANDBOX, 'content')
    // 700 px: at a 732 px window, and again with the sidebar at 1148.
    expect(windowAt(byComposition, 700)).toBe(732)
    // 752 px at 816, before it stops there from 1296.
    expect(windowAt(byComposition, 752)).toBe(816)
    // content is 959 px at most (at 1023): wide is 960 at 1056.
    expect(windowAt(byComposition, 960)).toBe(1056)
  })

  it('samples the windows from 320 to 1920 for the top layer', () => {
    const { byWindow } = planSamples(SANDBOX, 'wide')
    expect(byWindow).toHaveLength(801)
    expect(byWindow[0]).toEqual({ window: 320, width: 288 })
    expect(byWindow.find((s) => s.window === 1500)).toEqual({
      window: 1500,
      width: 1200,
    })
  })

  it('takes the widest frame for a value without one', () => {
    const { byWindow } = planSamples(SANDBOX, 'narrow')
    expect(byWindow.find((s) => s.window === 1500)?.width).toBe(1500)
  })

  it('samples the window up to 1920 px without a frame', () => {
    const { byComposition, byWindow } = planSamples(undefined, undefined)
    expect(byComposition[0]).toEqual({ width: 320, window: 320 })
    expect(byComposition.at(-1)).toEqual({ width: 1920, window: 1920 })
    expect(byWindow.at(-1)).toEqual({ window: 1920, width: 1920 })
  })

  it('samples one frame for every composition', () => {
    const { byComposition } = planSamples(
      { ranges: { 0: { vw: 100, px: -32 }, 1232: { px: 1200 } } },
      undefined,
    )
    expect(byComposition[0]).toEqual({ width: 288, window: 320 })
    expect(byComposition.at(-1)).toEqual({ width: 1200, window: 1232 })
  })
})
