// How wide the frame around a composition makes it, at any window width: the
// project describes its containers in tokens.ts (`frame`), the paragraph's
// option picks one. The renderer reads it when it renders, so a container a
// deploy changes applies without compiling again. No imports outside this
// folder (types aside).

import type {
  CompositionBreakpoint,
  CompositionFrameConfig,
  CompositionFrameWidth,
} from '../types'

/** From a window width on, the frame is `p × window + q` wide. */
export type FrameLine = { from: number; p: number; q: number }

/** Without a frame: the whole window, up to 1920 px. */
const DEFAULT_LINES: FrameLine[] = [
  { from: 0, p: 1, q: 0 },
  { from: 1920, p: 0, q: 1920 },
]

/** The widest window the frame's widths are read at, when it grows with it. */
export const WIDEST_WINDOW = 1920

/** The narrowest window the frame's widths are read at: a small phone's. */
export const NARROWEST_WINDOW = 320

/** The windows the agent is told about. */
const AGENT_WINDOWS = [
  { device: 'phone', window: 320 },
  { device: 'tablet', window: 768 },
  { device: 'desktop', window: 1440 },
]

/** `48rem` or `768px` in CSS pixels (16 to the rem). */
export function toPx(value: string | undefined): number {
  const match = /^(\d+(?:\.\d+)?)(rem|px)?$/.exec((value ?? '').trim())
  if (!match) return 0
  return Number(match[1]) * (match[2] === 'px' ? 1 : 16)
}

/**
 * A frame's ranges as lines, from the smallest window width: the first
 * applies from 0. A key that is no window width, or a value whose `vw` or
 * `px` is no number (or a negative `vw`), is left out.
 */
export function frameLines(
  width: CompositionFrameWidth | undefined,
): FrameLine[] {
  const lines = Object.entries(width?.ranges ?? {})
    .map(([from, range]) => ({
      from: Number(from),
      p: (range?.vw ?? 0) / 100,
      q: range?.px ?? 0,
    }))
    .filter(
      (line) =>
        Number.isFinite(line.from) &&
        line.from >= 0 &&
        Number.isFinite(line.p) &&
        line.p >= 0 &&
        Number.isFinite(line.q),
    )
    .sort((a, b) => a.from - b.from)
  if (!lines.length) return DEFAULT_LINES
  lines[0] = { ...lines[0]!, from: 0 }
  return lines
}

/** The line that applies at a window width. */
function lineAt(lines: FrameLine[], window: number): FrameLine {
  return lines.filter((line) => line.from <= window).at(-1) ?? lines[0]!
}

/** The frame's width at a window width, never below 0. */
export function frameWidthAt(lines: FrameLine[], window: number): number {
  const line = lineAt(lines, window)
  return Math.max(0, line.p * window + line.q)
}

/**
 * The smallest window width at which the frame is `width` wide (a frame that
 * narrows is some widths more than once), or null when it never is.
 */
export function windowFor(lines: FrameLine[], width: number): number | null {
  for (const [i, line] of lines.entries()) {
    const to = lines[i + 1]?.from ?? Infinity
    if (line.p === 0) {
      if (line.q === width) return line.from
      continue
    }
    const window = (width - line.q) / line.p
    if (window >= line.from && window < to) return window
  }
  return null
}

/** The frames a config has, by the option's value (null for the only one). */
export function frameValues(
  config: CompositionFrameConfig | undefined,
): { value: string | null; width: CompositionFrameWidth }[] {
  if (!config) return []
  if ('ranges' in config) return [{ value: null, width: config }]
  return Object.entries(config.widths).map(([value, width]) => ({
    value,
    width,
  }))
}

/**
 * The frame a composition is in: the only one, or the one of its option's
 * value. A value without a frame, or none, gets the widest: its images are
 * then too large, never blurry.
 */
export function resolveFrame(
  config: CompositionFrameConfig | undefined,
  value: unknown,
): CompositionFrameWidth | undefined {
  if (!config) return undefined
  if ('ranges' in config) return config
  if (typeof value === 'string' && Object.hasOwn(config.widths, value)) {
    return config.widths[value]
  }
  let widest: CompositionFrameWidth | undefined
  let widestWidth = -1
  for (const width of Object.values(config.widths)) {
    const at = frameWidthAt(frameLines(width), WIDEST_WINDOW)
    if (at > widestWidth) {
      widest = width
      widestWidth = at
    }
  }
  return widest
}

/**
 * What the agent needs to know of a frame's width: how wide it is on a phone,
 * a tablet and a desktop, the widest it gets (or that it grows with the
 * window), and the breakpoints it never reaches.
 */
export function describeFrameWidth(
  width: CompositionFrameWidth | undefined,
  breakpoints: Record<string, CompositionBreakpoint>,
): {
  at: { device: string; window: number; width: number }[]
  widest: number
  grows: boolean
  unreachable: string[]
} {
  const lines = frameLines(width)
  const last = lines.at(-1)!
  const grows = last.p > 0
  // A line is widest at one of its ends: the end of one is where the next
  // starts, read with the line itself.
  const candidates = [frameWidthAt(lines, WIDEST_WINDOW)]
  for (const [i, line] of lines.entries()) {
    const to = lines[i + 1]?.from ?? Math.max(WIDEST_WINDOW, line.from)
    candidates.push(line.p * line.from + line.q, line.p * to + line.q)
  }
  const widest = Math.round(Math.max(0, ...candidates))
  return {
    at: AGENT_WINDOWS.map(({ device, window }) => ({
      device,
      window,
      width: Math.round(frameWidthAt(lines, window)),
    })),
    widest,
    grows,
    unreachable: grows
      ? []
      : Object.entries(breakpoints)
          .filter(([, b]) => toPx(b.minWidth) > widest)
          .map(([id]) => id),
  }
}

/**
 * What doesn't match between a frame per option value and the option of the
 * composition type: the option it lacks, or the values only one side has.
 * `optionValues` is null when the type has no such option. Null when it all
 * matches, or there is one frame for every composition.
 */
export function frameProblems(
  config: CompositionFrameConfig | undefined,
  optionValues: string[] | null,
): { option: string; missingOption: boolean; values: string[] } | null {
  if (!config || 'ranges' in config) return null
  if (optionValues === null) {
    return { option: config.option, missingOption: true, values: [] }
  }
  const entries = Object.keys(config.widths)
  const values = [
    ...optionValues.filter((value) => !entries.includes(value)),
    ...entries.filter((entry) => !optionValues.includes(entry)),
  ]
  return values.length
    ? { option: config.option, missingOption: false, values }
    : null
}
