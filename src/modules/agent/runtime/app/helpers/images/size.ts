/**
 * The longest edge of an image that the agent gets, in pixels. The models
 * scale down what is larger, and those with the smallest limits refuse it
 * in a conversation of many images.
 */
export const MAX_EDGE = 2000

export type Size = { width: number; height: number }

/** The size of an image whose longer edge is `maxEdge` at most. */
export function fittedSize(size: Size, maxEdge: number = MAX_EDGE): Size {
  const scale = Math.min(1, maxEdge / Math.max(size.width, size.height))
  return {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
  }
}
