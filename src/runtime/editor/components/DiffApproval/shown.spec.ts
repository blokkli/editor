import { describe, it, expect } from 'vitest'
import { walkPage, type WalkedField } from './shown'

const HOST = 'host'

function field(entityUuid: string, name: string, uuids: string[]): WalkedField {
  return { entityUuid, name, list: uuids.map((uuid) => ({ uuid })) }
}

/** No field is in proxy mode. */
const allShown = () => undefined

describe('walkPage', () => {
  it("lists the page, then its blocks in the document's order", () => {
    const fields = [
      // The fields come in no particular order.
      field('gallery', 'images', ['image-1', 'image-2']),
      field(HOST, 'main', ['text', 'gallery']),
      field(HOST, 'aside', ['teaser']),
    ]
    expect(walkPage(HOST, fields, allShown).order).toEqual([
      HOST,
      'text',
      'gallery',
      'image-1',
      'image-2',
      'teaser',
    ])
  })

  it('says where a block is', () => {
    const fields = [
      field(HOST, 'main', ['text', 'gallery']),
      field('gallery', 'images', ['image-1', 'image-2', 'image-3']),
    ]
    const { places } = walkPage(HOST, fields, allShown)
    expect(places.get('image-2')).toEqual({
      parentUuid: 'gallery',
      position: 2,
      count: 3,
      notShownIn: null,
    })
    expect(places.get('gallery')).toEqual({
      parentUuid: HOST,
      position: 2,
      count: 2,
      notShownIn: null,
    })
  })

  it("has no place for a block that the page's fields don't have", () => {
    const fields = [
      field(HOST, 'main', ['text']),
      field('orphan', 'items', ['lost']),
    ]
    const { order, places } = walkPage(HOST, fields, allShown)
    expect(order).toEqual([HOST, 'text'])
    expect(places.has('lost')).toBe(false)
  })

  // A slider shows one of its images. The others have a page in its band.
  it("names the blocks that a field in proxy mode doesn't show", () => {
    const fields = [
      field(HOST, 'main', ['gallery']),
      field('gallery', 'images', ['image-1', 'image-2', 'image-3']),
    ]
    const { places } = walkPage(HOST, fields, (entityUuid, name) =>
      entityUuid === 'gallery' && name === 'images' ? 'image-2' : undefined,
    )
    expect(places.get('image-1')?.notShownIn).toBe('image-1')
    expect(places.get('image-2')?.notShownIn).toBeNull()
    expect(places.get('image-3')?.notShownIn).toBe('image-3')
    expect(places.get('gallery')?.notShownIn).toBeNull()
  })

  // The page in the band is the outermost block's: a block inside it has none.
  it('names the outermost block that is not shown for the blocks in it', () => {
    const fields = [
      field(HOST, 'main', ['story']),
      field('story', 'sections', ['section-1', 'section-2']),
      field('section-2', 'content', ['text']),
      field('text', 'footnotes', ['note']),
    ]
    const { places } = walkPage(HOST, fields, (entityUuid) =>
      entityUuid === 'story' ? 'section-1' : undefined,
    )
    expect(places.get('section-2')?.notShownIn).toBe('section-2')
    expect(places.get('text')?.notShownIn).toBe('section-2')
    expect(places.get('note')?.notShownIn).toBe('section-2')
  })

  it('passes the blocks of a field to what says which one is shown', () => {
    const fields = [field(HOST, 'main', ['a', 'b'])]
    const calls: Array<[string, string, string[]]> = []
    walkPage(HOST, fields, (entityUuid, name, uuids) => {
      calls.push([entityUuid, name, uuids])
      return undefined
    })
    expect(calls).toEqual([[HOST, 'main', ['a', 'b']]])
  })
})
