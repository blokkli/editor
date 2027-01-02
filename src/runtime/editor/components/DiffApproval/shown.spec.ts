import { describe, it, expect } from 'vitest'
import {
  changedBlocks,
  pathOf,
  shownWithPath,
  walkPage,
  type WalkedField,
} from './shown'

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

describe('pathOf', () => {
  it('is the block and the blocks around it, innermost first', () => {
    const fields = [
      field(HOST, 'main', ['story']),
      field('story', 'sections', ['section-1', 'section-2']),
      field('section-2', 'content', ['text']),
    ]
    const { places } = walkPage(HOST, fields, allShown)
    expect(pathOf(places, 'text')).toEqual(['text', 'section-2', 'story'])
    expect(pathOf(places, 'story')).toEqual(['story'])
  })

  it("is empty for the page and for a block that the page doesn't have", () => {
    const { places } = walkPage(HOST, [field(HOST, 'main', ['text'])], allShown)
    expect(pathOf(places, HOST)).toEqual([])
    expect(pathOf(places, 'lost')).toEqual([])
  })
})

describe('changedBlocks', () => {
  // The slider goes from its first image to its third.
  it('names the blocks that come into sight and the ones that go out of it', () => {
    const fields = [
      field(HOST, 'main', ['text', 'gallery']),
      field('gallery', 'images', ['image-1', 'image-2', 'image-3']),
      field('image-1', 'credits', ['credit']),
    ]
    const showing = (shown: string) => (entityUuid: string) =>
      entityUuid === 'gallery' ? shown : undefined
    const before = walkPage(HOST, fields, showing('image-1')).places
    const after = walkPage(HOST, fields, showing('image-3')).places
    expect([...changedBlocks(before, after)].sort()).toEqual([
      'credit',
      'image-1',
      'image-3',
    ])
  })

  it('names nothing when the fields show what they showed', () => {
    const fields = [
      field(HOST, 'main', ['gallery']),
      field('gallery', 'images', ['image-1', 'image-2']),
    ]
    const shownOf = (entityUuid: string) =>
      entityUuid === 'gallery' ? 'image-2' : undefined
    const { places } = walkPage(HOST, fields, shownOf)
    expect(
      changedBlocks(places, walkPage(HOST, fields, shownOf).places),
    ).toEqual(new Set())
  })
})

describe('shownWithPath', () => {
  const fields = [
    field(HOST, 'main', ['story']),
    field('story', 'sections', ['section-1', 'section-2']),
    field('section-2', 'content', ['gallery']),
    field('gallery', 'images', ['image-1', 'image-2']),
  ]

  it("shows the path's block in a field in proxy mode, and else what it shows", () => {
    const shownOf = shownWithPath(
      (entityUuid) => (entityUuid === 'story' ? 'section-1' : undefined),
      ['gallery', 'section-2', 'story'],
    )
    expect(shownOf('story', 'sections', ['section-1', 'section-2'])).toBe(
      'section-2',
    )
    // Not in proxy mode: it shows all of its blocks.
    expect(shownOf('section-2', 'content', ['gallery'])).toBeUndefined()
    // None of the path's blocks is in the field.
    expect(
      shownWithPath(() => 'a', ['gallery'])('other', 'items', ['a', 'b']),
    ).toBe('a')
  })

  // The gallery in the section that isn't shown isn't rendered as a slider
  // yet: nothing says that it is one. The walk it predicts names every block
  // that the show changes, and may name more.
  it('predicts at least the blocks that a show changes', () => {
    // Before: the story shows its first section.
    const before = walkPage(HOST, fields, (entityUuid) =>
      entityUuid === 'story' ? 'section-1' : undefined,
    ).places
    const path = pathOf(before, 'image-2')
    const predicted = walkPage(
      HOST,
      fields,
      shownWithPath(
        (entityUuid) => (entityUuid === 'story' ? 'section-1' : undefined),
        path,
      ),
    ).places
    // After: the story shows the second, and the gallery, now a slider, the
    // second image.
    const after = walkPage(HOST, fields, (entityUuid) =>
      entityUuid === 'story'
        ? 'section-2'
        : entityUuid === 'gallery'
          ? 'image-2'
          : undefined,
    ).places

    const named = changedBlocks(before, predicted)
    for (const uuid of changedBlocks(before, after)) {
      expect(named.has(uuid)).toBe(true)
    }
    expect([...named].sort()).toEqual([
      'gallery',
      'image-1',
      'image-2',
      'section-1',
      'section-2',
    ])
  })
})
