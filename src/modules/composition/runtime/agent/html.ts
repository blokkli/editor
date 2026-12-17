// A placed paragraph's markup as visitors get it, for the agent: its element
// on the canvas, without what the editor adds, its texts shortened, and its
// classes as the agent wrote them (without the composition's scope).

import { withoutScope } from '../shared/css'

const MAX_LENGTH = 100

/** Attributes of the editor and of Vue, not of the paragraph's markup. */
const EDITOR_ATTRIBUTE =
  /^(?:data-bk(?:-|c-child$)|data-blokkli|data-provider-uuid$|data-v-)/

function shorten(value: string): string {
  return value.length > MAX_LENGTH ? value.slice(0, MAX_LENGTH) + '…' : value
}

function clean(node: Node, scope: string) {
  for (const child of [...node.childNodes]) {
    if (child.nodeType === Node.COMMENT_NODE) {
      child.remove()
    } else if (child.nodeType === Node.TEXT_NODE) {
      child.textContent = shorten(child.textContent ?? '')
    } else if (child instanceof Element) {
      cleanElement(child, scope)
    }
  }
}

function cleanElement(el: Element, scope: string) {
  for (const attr of [...el.attributes]) {
    if (EDITOR_ATTRIBUTE.test(attr.name)) {
      el.removeAttribute(attr.name)
    } else if (attr.name === 'class') {
      const classes = [...el.classList]
        .filter((c) => !c.startsWith('bk-'))
        .map((c) => (scope ? withoutScope(c, scope) : c))
      if (classes.length) el.setAttribute('class', classes.join(' '))
      else el.removeAttribute('class')
    } else {
      el.setAttribute(attr.name, shorten(attr.value))
    }
  }
  clean(el, scope)
}

/**
 * The element's HTML without the editor's attributes and classes, the
 * composition's classes without its `scope`.
 */
export function cleanParagraphHtml(element: Element, scope: string): string {
  const clone = element.cloneNode(true) as Element
  cleanElement(clone, scope)
  return clone.outerHTML
}
