// The boxes of a composition's images, measured by the editor when it writes
// the composition, stored beside the signed output. Not signed: the renderer
// takes numbers in this shape only, and uses them for the images' sizes, crops
// and loading only. No imports outside this folder (types aside).

/** How wide a placed image's box is from a width on: `a × width + b` px. */
export type MeasuredRange = {
  /** From this width on: the composition's, or the window's (`by`). */
  from: number
  /** `[a, b]`: `a × width + b` px. `[0, 0]`: the image isn't shown. */
  width: [number, number]
  /**
   * The box's shape (width / height) at its tallest in the range. None where
   * the box takes the image's own height.
   */
  ratio?: number
}

export type MeasuredImage = {
  /**
   * What its width follows: the composition's (in the flow), or the window's
   * (the top layer: a dialog, a popover).
   */
  by: 'composition' | 'window'
  /**
   * Its top within the composition, at the least, in px: `MEASURED_TOP_HIDDEN`
   * when it isn't shown as the page loads (an inactive panel, a dialog).
   */
  top: number
  ranges: MeasuredRange[]
}

/** What the editor stores beside the output, as `measured`. */
export type CompositionMeasured = {
  /** The start of the output's signature: a measurement of another is stale. */
  for: string
  /** By the key of the placed paragraph. */
  images: Record<string, MeasuredImage>
}

/** How much of the signature `for` holds: 132 bits. */
export const MEASURED_FOR_LENGTH = 22

/** The most ranges an image has. */
export const MAX_MEASURED_RANGES = 8

/** The top of an image that isn't shown as the page loads. */
export const MEASURED_TOP_HIDDEN = 100000

/** What `for` is for an output with this signature. */
export function measuredFor(signature: string): string {
  return signature.slice(0, MEASURED_FOR_LENGTH)
}

function isNumberIn(value: unknown, min: number, max: number): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max
  )
}

function readRange(value: unknown): MeasuredRange | null {
  if (!value || typeof value !== 'object') return null
  const { from, width, ratio } = value as Record<string, unknown>
  if (!isNumberIn(from, 0, 8192)) return null
  if (!Array.isArray(width) || width.length !== 2) return null
  const [a, b] = width as unknown[]
  if (!isNumberIn(a, 0, 2) || !isNumberIn(b, -4096, 4096)) return null
  if (ratio === undefined) return { from, width: [a, b] }
  if (!isNumberIn(ratio, 0.1, 10)) return null
  return { from, width: [a, b], ratio }
}

function readImage(value: unknown): MeasuredImage | null {
  if (!value || typeof value !== 'object') return null
  const { by, top, ranges } = value as Record<string, unknown>
  if (by !== 'composition' && by !== 'window') return null
  if (!isNumberIn(top, 0, MEASURED_TOP_HIDDEN)) return null
  if (
    !Array.isArray(ranges) ||
    !ranges.length ||
    ranges.length > MAX_MEASURED_RANGES
  ) {
    return null
  }
  const result: MeasuredRange[] = []
  for (const range of ranges as unknown[]) {
    const read = readRange(range)
    const previous = result.at(-1)
    if (!read || (previous && read.from <= previous.from)) return null
    result.push(read)
  }
  return { by, top, ranges: result }
}

/**
 * The measured images of an output, by key: only for the output with this
 * signature, and only keys the tree places. Anything else, and the whole
 * measurement is dropped: the images then get the frame's width.
 */
export function readMeasured(
  value: unknown,
  signature: string,
  placedKeys: Iterable<string>,
): Map<string, MeasuredImage> | null {
  if (!value || typeof value !== 'object') return null
  const { for: forValue, images } = value as Record<string, unknown>
  if (typeof forValue !== 'string' || forValue !== measuredFor(signature)) {
    return null
  }
  if (!images || typeof images !== 'object' || Array.isArray(images)) {
    return null
  }
  const keys = new Set(placedKeys)
  // A map: a key can be any identifier, `constructor` too.
  const result = new Map<string, MeasuredImage>()
  for (const [key, image] of Object.entries(images)) {
    if (!keys.has(key)) return null
    const read = readImage(image)
    if (!read) return null
    result.set(key, read)
  }
  return result
}
