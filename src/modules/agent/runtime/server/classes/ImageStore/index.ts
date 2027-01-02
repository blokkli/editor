import { createHash } from 'node:crypto'
import {
  MAX_CONVERSATION_IMAGE_DATA,
  MAX_KEPT_IMAGES,
} from '../../../shared/types'
import type { ImageUpload } from '../../../shared/types'

/**
 * The bytes of a conversation's images, for as long as its session is open.
 * The conversation itself only has their ids, which are the bytes' SHA-256:
 * the server signs the ids with the conversation, so what a client sends
 * under one is the image that the model saw, or it's not taken.
 */
export class ImageStore {
  private images = new Map<string, string>()
  private length = 0

  /**
   * Keeps the bytes that a client sent for an image. Returns whether the
   * image is there now: not when they are another's, or when there would be
   * more than a conversation may have.
   */
  add({ id, data }: ImageUpload): boolean {
    if (this.images.has(id)) return true
    if (
      this.images.size >= MAX_KEPT_IMAGES ||
      this.length + data.length > MAX_CONVERSATION_IMAGE_DATA
    ) {
      return false
    }
    const bytes = Buffer.from(data, 'base64')
    if (createHash('sha256').update(bytes).digest('hex') !== id) return false
    this.keep(id, bytes.toString('base64'))
    return true
  }

  /** Keeps the bytes of an image that another store has checked. */
  keep(id: string, data: string): void {
    if (this.images.has(id)) return
    this.images.set(id, data)
    this.length += data.length
  }

  /** The bytes of an image, base64-encoded. */
  get(id: string): string | undefined {
    return this.images.get(id)
  }

  /** Forgets every image but these. */
  retain(ids: Set<string>): void {
    for (const [id, data] of this.images) {
      if (ids.has(id)) continue
      this.images.delete(id)
      this.length -= data.length
    }
  }
}
