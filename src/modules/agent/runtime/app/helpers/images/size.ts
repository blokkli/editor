/**
 * The longest edge of an image that the agent gets, in pixels: what the
 * models with the best sight look at. They scale down what is larger, and
 * refuse more than 3,000 in a conversation of many images.
 */
export const MAX_EDGE = 2576

export type Size = { width: number; height: number }

/** The size of an image whose longer edge is `maxEdge` at most. */
export function fittedSize(size: Size, maxEdge: number = MAX_EDGE): Size {
  const scale = Math.min(1, maxEdge / Math.max(size.width, size.height))
  return {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
  }
}
