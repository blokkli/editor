/** Stands in the place of an image that the model can't get. */
export const LOST_IMAGE = "[An image was here. It's no longer available.]"

/** What every image is: the editor makes a JPEG of each. */
export const IMAGE_MEDIA_TYPE = 'image/jpeg'

/** The bytes of an image by its id, base64-encoded, where they are there. */
export type ImageSource = (id: string) => string | undefined

/**
 * Stands for the bytes in the copy of a request that the transcript shows:
 * they would be megabytes of it.
 */
export const hiddenBytes: ImageSource = (id) =>
  `[the bytes of ${id.slice(0, 8)}]`
