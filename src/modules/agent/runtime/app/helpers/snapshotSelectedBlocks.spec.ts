import { describe, expect, it } from 'vitest'
import type { BlokkliApp } from '#blokkli/editor/types/app'
import { snapshotSelectedBlocks } from './snapshotSelectedBlocks'

/**
 * An editor with these selected UUIDs. `page` is the page's data: the
 * paragraphs it has. `rendered` is the editor's cache of rendered blocks,
 * which still has a paragraph right after a history restore removed it.
 */
function editor(
  selected: string[],
  page: Record<string, string>,
  rendered: Record<string, string> = page,
): BlokkliApp {
  return {
    selection: {
      uuids: { value: selected },
      items: {
        value: selected
          .filter((uuid) => uuid in rendered)
          .map((uuid) => ({ uuid, bundle: rendered[uuid] })),
      },
    },
    state: {
      getFieldListItem: (uuid: string) =>
        uuid in page ? { uuid, bundle: page[uuid] } : undefined,
    },
    types: {
      getBlockLabel: (bundle: string) => bundle.toUpperCase(),
    },
  } as unknown as BlokkliApp
}

describe('snapshotSelectedBlocks', () => {
  it('names the selected paragraphs in their order', () => {
    const app = editor(['b', 'a'], { a: 'text', b: 'title' })
    expect(snapshotSelectedBlocks(app)).toEqual([
      { uuid: 'b', bundle: 'title', label: 'TITLE' },
      { uuid: 'a', bundle: 'text', label: 'TEXT' },
    ])
  })

  it('is empty without a selection', () => {
    expect(snapshotSelectedBlocks(editor([], { a: 'text' }))).toEqual([])
  })

  // An edit of a message takes the page back, which can remove a selected
  // paragraph. The selection still has its UUID then, and the cache of
  // rendered blocks still has the block.
  it('leaves out a paragraph that the page no longer has', () => {
    const app = editor(
      ['gone', 'a'],
      { a: 'text' },
      { a: 'text', gone: 'accordion' },
    )
    expect(snapshotSelectedBlocks(app)).toEqual([
      { uuid: 'a', bundle: 'text', label: 'TEXT' },
    ])
  })

  it('names the given paragraphs as the page has them now', () => {
    const app = editor([], { a: 'text', b: 'title' })
    expect(snapshotSelectedBlocks(app, ['b', 'gone'])).toEqual([
      { uuid: 'b', bundle: 'title', label: 'TITLE' },
    ])
  })
})
