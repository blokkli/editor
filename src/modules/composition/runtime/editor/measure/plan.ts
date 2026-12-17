// Which widths the editor measures a composition at: every composition width
// an editor's choice of frame could give it, each at a window that gives it.

import type { CompositionFrameConfig } from '../../types'
import {
  frameLines,
  frameValues,
  frameWidthAt,
  resolveFrame,
  windowFor,
  WIDEST_WINDOW,
} from '../../shared/frame'
import type { FrameLine } from '../../shared/frame'

/** The narrowest window measured: a small phone. */
export const NARROWEST_WINDOW = 320

/** Between two samples. */
const STEP = 2

/** The composition's width and the window's, both in px. */
export type Sample = { width: number; window: number }

export type SamplePlan = {
  /** Every composition width, each at a window: for images in the flow. */
  byComposition: Sample[]
  /**
   * Every window, each with the composition's width in its frame: for
   * images in the top layer (a dialog, a popover), which the window sizes.
   */
  byWindow: Sample[]
}

/** The smallest window, between the narrowest and the widest, at that width. */
function windowWithin(lines: FrameLine[], width: number): number | null {
  const window = windowFor(lines, width)
  return window !== null &&
    window >= NARROWEST_WINDOW &&
    window <= WIDEST_WINDOW
    ? Math.round(window)
    : null
}

/**
 * The samples for a composition whose frame is `current` (the value of
 * `frame.option`): its widths from the narrowest to the widest of every frame,
 * so that the measurement holds whatever frame an editor picks. Each width's
 * window is the one at which the composition's frame gives it; beyond its
 * reach, another frame's. The site's `vw` and media queries see that window.
 */
export function planSamples(
  config: CompositionFrameConfig | undefined,
  current: string | undefined,
): SamplePlan {
  const own = frameLines(resolveFrame(config, current))
  const all = [own, ...frameValues(config).map((v) => frameLines(v.width))]

  let narrowest = Infinity
  let widest = 0
  for (const lines of all) {
    for (let w = NARROWEST_WINDOW; w <= WIDEST_WINDOW; w++) {
      const width = frameWidthAt(lines, w)
      narrowest = Math.min(narrowest, width)
      widest = Math.max(widest, width)
    }
  }

  const byComposition: Sample[] = []
  const first = Math.max(1, Math.ceil(narrowest))
  const last = Math.floor(widest)
  for (let width = first; width <= last; width += STEP) {
    // A width no frame gives at any window (a frame that jumps) is never seen.
    let window: number | null = null
    for (const lines of all) {
      window = windowWithin(lines, width)
      if (window !== null) break
    }
    if (window !== null) byComposition.push({ width, window })
  }

  const byWindow: Sample[] = []
  for (let window = NARROWEST_WINDOW; window <= WIDEST_WINDOW; window += STEP) {
    byWindow.push({ window, width: frameWidthAt(own, window) })
  }

  return { byComposition, byWindow }
}
