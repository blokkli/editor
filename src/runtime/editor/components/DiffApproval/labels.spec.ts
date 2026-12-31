// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import {
  flattenSegments,
  splitIntoSegments,
  type AtomicSegment,
} from '../../helpers/diff'
import { chunkKind, chunkNumber } from './labels'

function atoms(before: string, after: string) {
  return flattenSegments(splitIntoSegments(before, after, 'markup') ?? [])
}

let nextId = 0

function chunk(status: AtomicSegment['status']): AtomicSegment {
  return {
    kind: 'atomic',
    id: String(nextId++),
    tag: 'p',
    openTag: '<p>',
    beforeOpenTag: '<p>',
    closeTag: '</p>',
    beforeHtml: status === 'inserted' ? '' : 'Old',
    afterHtml: status === 'deleted' ? '' : 'New',
    changed: true,
    status,
  }
}

describe('chunkKind', () => {
  it('names the chunks that a text usually has', () => {
    expect(chunkKind('p')).toBe('paragraph')
    expect(chunkKind('li')).toBe('listItem')
    expect(chunkKind('blockquote')).toBe('quote')
    expect(chunkKind('table')).toBe('table')
    expect(chunkKind('ul')).toBe('list')
    expect(chunkKind('ol')).toBe('list')
  })

  it('has one kind for the headings of every level', () => {
    expect(chunkKind('h2')).toBe('heading')
    expect(chunkKind('h3')).toBe('heading')
  })

  it('has no name for the rest', () => {
    expect(chunkKind('pre')).toBe('other')
    expect(chunkKind('figure')).toBe('other')
  })
})

describe('chunkNumber', () => {
  it('counts the chunks of the same kind, the unchanged ones too', () => {
    const list = atoms(
      '<p>Same</p><h2>Old</h2><p>Old</p>',
      '<p>Same</p><h2>New</h2><p>New</p>',
    )
    expect(list.map((atom) => chunkNumber(list, atom))).toEqual([1, 1, 2])
  })

  // An h2 and an h3 would both be "Heading 1" if each level were counted.
  it('counts the headings of all levels together', () => {
    const list = atoms('<h2>Old</h2><h3>Old</h3>', '<h2>New</h2><h3>New</h3>')
    expect(list.map((atom) => chunkNumber(list, atom))).toEqual([1, 2])
  })

  it('counts the items of a list', () => {
    const list = atoms(
      '<p>Intro</p><ul><li>One</li><li>Old</li></ul>',
      '<p>Intro</p><ul><li>One</li><li>New</li></ul>',
    )
    const changed = list.find((atom) => atom.changed)!
    expect(changed.tag).toBe('li')
    expect(chunkNumber(list, changed)).toBe(2)
  })

  // A new chunk has its number in the new text, a removed one in the old
  // one. The chunks are made by hand: the alignment puts a new chunk and a
  // removed one of the same tag where it finds a place for them.
  it("numbers a new chunk by the new text and a removed one by the old text's", () => {
    const list = [
      chunk('matched'),
      chunk('inserted'),
      chunk('deleted'),
      chunk('matched'),
    ]
    expect(list.map((atom) => chunkNumber(list, atom))).toEqual([1, 2, 2, 3])
  })

  it('counts the chunks without a name by their tag', () => {
    const list = atoms(
      '<pre>Old</pre><figure>Same</figure><pre>Old</pre>',
      '<pre>New</pre><figure>Same</figure><pre>New</pre>',
    )
    expect(list.map((atom) => chunkNumber(list, atom))).toEqual([1, 1, 2])
  })
})
