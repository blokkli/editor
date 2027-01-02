import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { MAX_IMAGE_DATA, MAX_KEPT_IMAGES } from '../../../shared/types'
import { ImageStore } from '.'

/** An image of this many bytes, unlike the others of another name. */
function image(name: number, size = 4) {
  const bytes = Buffer.alloc(size)
  bytes.writeInt32BE(name)
  return {
    id: createHash('sha256').update(bytes).digest('hex'),
    data: bytes.toString('base64'),
  }
}

const LARGE = (MAX_IMAGE_DATA / 4) * 3

describe('the bytes of images', () => {
  it('are kept only under their own id', () => {
    const store = new ImageStore()
    const [cat, dog] = [image(1), image(2)]
    expect(store.add({ id: cat.id, data: dog.data })).toBe(false)
    expect(store.get(cat.id)).toBeUndefined()
    expect(store.add(cat)).toBe(true)
    expect(store.get(cat.id)).toBe(cat.data)
  })

  it('are taken as many as a conversation may have', () => {
    const store = new ImageStore()
    for (let i = 0; i < MAX_KEPT_IMAGES; i++) {
      expect(store.add(image(i))).toBe(true)
    }
    expect(store.add(image(MAX_KEPT_IMAGES))).toBe(false)
    // One that is there takes no more room.
    expect(store.add(image(0))).toBe(true)
  })

  it('are taken as large as a conversation may have them together', () => {
    const store = new ImageStore()
    const ten = Array.from({ length: 10 }, (_, i) => image(i, LARGE))
    for (const large of ten) expect(store.add(large)).toBe(true)
    expect(store.add(image(10))).toBe(false)

    // Room again for what is forgotten.
    store.retain(new Set(ten.slice(1).map(({ id }) => id)))
    expect(store.get(ten[0]!.id)).toBeUndefined()
    expect(store.add(image(10, LARGE))).toBe(true)
    expect(store.add(image(11))).toBe(false)
  })
})
