import { MAX_IMAGE_DATA } from '#blokkli/agent/shared/types'
import { fittedSize, MAX_EDGE } from './size'
import type { Size } from './size'

/** An image as the agent gets it: a JPEG, named by the SHA-256 of its bytes. */
export type PreparedImage = Size & { id: string; blob: Blob }

/** Base64 has four characters for three bytes. */
const MAX_BYTES = Math.floor(MAX_IMAGE_DATA / 4) * 3

/**
 * How an image is encoded: the first of these whose result fits. Almost
 * every image fits with the first, and any with the last.
 */
const ENCODINGS = [
  { maxEdge: MAX_EDGE, quality: 0.9 },
  { maxEdge: MAX_EDGE, quality: 0.75 },
  { maxEdge: MAX_EDGE, quality: 0.6 },
  { maxEdge: 1400, quality: 0.6 },
  { maxEdge: 1000, quality: 0.6 },
]

/** Whether the browser can name an image: not on a page served over http. */
export function canPrepareImages(): boolean {
  return !!globalThis.crypto?.subtle
}

/**
 * Makes the agent's image of a file, or of what a canvas shows. It's always
 * encoded anew, which leaves out what else a file has (a photo's place and
 * time). Null for a file that the browser can't read as an image.
 */
export async function prepareImage(
  source: Blob | HTMLCanvasElement,
): Promise<PreparedImage | null> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(source)
  } catch {
    return null
  }
  try {
    for (const { maxEdge, quality } of ENCODINGS) {
      const size = fittedSize(bitmap, maxEdge)
      const blob = await encode(bitmap, size, quality)
      if (blob && blob.size <= MAX_BYTES) {
        return { ...size, id: await sha256(blob), blob }
      }
    }
    return null
  } finally {
    bitmap.close()
  }
}

function encode(
  bitmap: ImageBitmap,
  size: Size,
  quality: number,
): Promise<Blob | null> {
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const context = canvas.getContext('2d')
  if (!context) return Promise.resolve(null)
  // A JPEG has no transparency: what shows through would be black.
  context.fillStyle = 'white'
  context.fillRect(0, 0, size.width, size.height)
  context.imageSmoothingQuality = 'high'
  context.drawImage(bitmap, 0, 0, size.width, size.height)
  return new Promise((resolve) => {
    canvas.toBlob(resolve, 'image/jpeg', quality)
  })
}

async function sha256(blob: Blob): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
}

/** The bytes of an image, base64-encoded. */
export function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      // "data:image/jpeg;base64,…"
      const url = String(reader.result)
      resolve(url.slice(url.indexOf(',') + 1))
    }
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}
