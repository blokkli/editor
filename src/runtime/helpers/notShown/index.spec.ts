// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  closestBlockElement,
  closestBlockUuid,
  findNotShownElement,
  notShownFieldBlock,
} from './index'

/**
 * A gallery whose field is in proxy mode: the image it shows, its page for the
 * other one, and the other one out of sight, with a block inside it.
 */
function page(): HTMLElement {
  const root = document.createElement('div')
  root.innerHTML = `
    <p id="own">The page's own.</p>
    <div data-bk-uuid="gallery">
      <button data-bk-uuid="other" id="band-page">Image 2</button>
      <figure data-bk-uuid="shown"><img id="shown-image"></figure>
      <div hidden>
        <figure data-bk-not-shown="other">
          <img id="other-image">
          <div data-bk-not-shown="inside"><span id="inside-text">Text</span></div>
        </figure>
      </div>
    </div>`
  return root
}

function byId(root: HTMLElement, id: string): HTMLElement {
  return root.querySelector<HTMLElement>(`#${id}`)!
}

describe('a block that the editor renders out of sight', () => {
  it('is found by its uuid, not by its page in the band', () => {
    const root = page()
    expect(findNotShownElement(root, 'other')?.tagName).toBe('FIGURE')
    expect(findNotShownElement(root, 'shown')).toBeNull()
  })

  it('is the block of what is in it', () => {
    const root = page()
    expect(closestBlockUuid(byId(root, 'other-image'))).toBe('other')
    // The innermost one, as for the blocks the editor shows.
    expect(closestBlockUuid(byId(root, 'inside-text'))).toBe('inside')
    expect(closestBlockUuid(byId(root, 'shown-image'))).toBe('shown')
    expect(closestBlockUuid(byId(root, 'own'))).toBeUndefined()
    expect(closestBlockElement(byId(root, 'own'))).toBeNull()
  })

  it("names the field's block that has a page in the band", () => {
    const root = page()
    expect(notShownFieldBlock(byId(root, 'other-image'))).toBe('other')
    // A block inside it has no page: the one of the field's block stands in.
    expect(notShownFieldBlock(byId(root, 'inside-text'))).toBe('other')
    expect(notShownFieldBlock(byId(root, 'shown-image'))).toBeUndefined()
    expect(notShownFieldBlock(byId(root, 'band-page'))).toBeUndefined()
  })
})
