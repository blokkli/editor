import { createHash } from 'node:crypto'
import type { ImageUpload } from '../../../shared/types'

/**
 * The bytes of a conversation's images, for as long as its session is open.
 * The conversation itself only has their ids, which are the bytes' SHA-256:
 * the server signs the ids with the conversation, so what a client sends
 * under one is the image that the model saw, or it's not taken.
 */
export class ImageStore {
  private images = new Map<string, string>()

  /**
   * Keeps the bytes of an image. Returns whether the image is there now: not
   * when the client has no bytes for it, or others.
   */
  add({ id, data }: ImageUpload): boolean {
    if (this.images.has(id)) return true
    if (!data) return false
    const bytes = Buffer.from(data, 'base64')
    if (createHash('sha256').update(bytes).digest('hex') !== id) return false
    this.images.set(id, bytes.toString('base64'))
    return true
  }

  get size(): number {
    return this.images.size
  }

  /** The bytes of an image, base64-encoded. */
  get(id: string): string | undefined {
    return this.images.get(id)
  }

  /** Forgets every image but these. */
  retain(ids: Set<string>): void {
    for (const id of this.images.keys()) {
      if (!ids.has(id)) this.images.delete(id)
    }
  }
}
