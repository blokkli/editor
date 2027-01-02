import { reactive } from '#imports'
import { models } from '#blokkli-build/agent-client'
import type { ImageAttachment } from '#blokkli/agent/app/types'
import {
  canPrepareImages,
  prepareImage,
  toBase64,
} from '#blokkli/agent/app/helpers/images/prepare'
import { createImageStore } from '#blokkli/agent/app/helpers/images/store'
import { takesImages } from '#blokkli/agent/shared/models'
import type { ImageUpload } from '#blokkli/agent/shared/types'

/**
 * The bytes of the images that the conversations name: of those that the
 * panel shows in memory, and of the stored conversations' in the browser's
 * database.
 */
export type ImagesProvider = {
  /** Whether a message, or a tool's result, can have images. */
  isAvailable: boolean
  /**
   * Makes an attachment of a file, or of what a canvas shows. `name` is the
   * file's, or what a tool calls its image. Null for one that the browser
   * can't read as an image.
   */
  attach: (
    source: Blob | HTMLCanvasElement,
    name?: string,
  ) => Promise<ImageAttachment | null>
  /** Where a component finds an image. Null when it's no longer there. */
  url: (id: string) => string | null
  /**
   * The bytes of the images, as the server gets them. One that is no longer
   * there is left out: the model is then told that there was one.
   */
  uploads: (images: ImageAttachment[]) => Promise<ImageUpload[]>
  /** Keeps the images of a conversation, for the next time it's opened. */
  keep: (conversation: string, images: ImageAttachment[]) => Promise<void>
  /** Brings back the images of a conversation, as far as they are there. */
  load: (conversation: string, images: ImageAttachment[]) => Promise<void>
  /** Deletes what was kept for a conversation. */
  remove: (conversation: string) => Promise<void>
  dispose: () => void
}

export default function imagesProvider(): ImagesProvider {
  const store = createImageStore()
  // Before anything is read, and also when nothing will be.
  store.removeExpired()

  const blobs = new Map<string, Blob>()
  const urls: Map<string, string> = reactive(new Map())

  function add(id: string, blob: Blob): void {
    if (blobs.has(id)) return
    blobs.set(id, blob)
    urls.set(id, URL.createObjectURL(blob))
  }

  async function attach(
    source: Blob | HTMLCanvasElement,
    name?: string,
  ): Promise<ImageAttachment | null> {
    const image = await prepareImage(source)
    if (!image) return null
    add(image.id, image.blob)
    return {
      type: 'image',
      id: image.id,
      width: image.width,
      height: image.height,
      name: name || undefined,
    }
  }

  async function uploads(images: ImageAttachment[]): Promise<ImageUpload[]> {
    const all = await Promise.all(
      images.map(async ({ id }) => {
        const blob = blobs.get(id)
        // The browser can have deleted what is behind a stored blob.
        const data = blob && (await toBase64(blob).catch(() => undefined))
        return data ? { id, data } : []
      }),
    )
    return all.flat()
  }

  async function keep(
    conversation: string,
    images: ImageAttachment[],
  ): Promise<void> {
    const there = new Map<string, Blob>()
    for (const { id } of images) {
      const blob = blobs.get(id)
      if (blob) there.set(id, blob)
    }
    if (there.size) await store.put(conversation, there)
  }

  async function load(
    conversation: string,
    images: ImageAttachment[],
  ): Promise<void> {
    const missing = new Set(
      images.map((image) => image.id).filter((id) => !blobs.has(id)),
    )
    if (!missing.size) return
    const found = await store.get(conversation, [...missing])
    for (const [id, blob] of found) add(id, blob)
  }

  function dispose(): void {
    for (const url of urls.values()) URL.revokeObjectURL(url)
    urls.clear()
    blobs.clear()
  }

  return {
    isAvailable: takesImages(models) && canPrepareImages(),
    attach,
    url: (id) => urls.get(id) ?? null,
    uploads,
    keep,
    load,
    remove: store.remove,
    dispose,
  }
}
