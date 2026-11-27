// A placed paragraph's markup as visitors get it, for the agent: its element
// on the canvas, without what the editor adds, its texts shortened.

const MAX_LENGTH = 100

/** Attributes of the editor and of Vue, not of the paragraph's markup. */
const EDITOR_ATTRIBUTE =
  /^(?:data-bk(?:-|c-child$)|data-blokkli|data-provider-uuid$|data-v-)/

function shorten(value: string): string {
  return value.length > MAX_LENGTH ? value.slice(0, MAX_LENGTH) + '…' : value
}

function clean(node: Node) {
  for (const child of [...node.childNodes]) {
    if (child.nodeType === Node.COMMENT_NODE) {
      child.remove()
    } else if (child.nodeType === Node.TEXT_NODE) {
      child.textContent = shorten(child.textContent ?? '')
    } else if (child instanceof Element) {
      cleanElement(child)
    }
  }
}

function cleanElement(el: Element) {
  for (const attr of [...el.attributes]) {
    if (EDITOR_ATTRIBUTE.test(attr.name)) {
      el.removeAttribute(attr.name)
    } else if (attr.name === 'class') {
      const classes = [...el.classList].filter((c) => !c.startsWith('bk-'))
      if (classes.length) el.setAttribute('class', classes.join(' '))
      else el.removeAttribute('class')
    } else {
      el.setAttribute(attr.name, shorten(attr.value))
    }
  }
  clean(el)
}

/** The element's HTML without the editor's attributes and classes. */
export function cleanParagraphHtml(element: Element): string {
  const clone = element.cloneNode(true) as Element
  cleanElement(clone)
  return clone.outerHTML
}
