import { parseHtml } from '#blokkli/editor/helpers/html'
import { NOT_SHOWN_ATTRIBUTE } from '#blokkli/helpers/notShown'
import type { FieldValueType } from '#blokkli/editor/providers/fieldValue'
import { readsNothingInside, toMarkdown } from './markdown'

/**
 * What of an element's markup is no part of what it shows: the paragraphs
 * inside it, which are told on their own (the ones that the editor renders
 * out of sight too), what is hidden, and the style and script elements that
 * end up in a block's markup.
 */
const LEFT_OUT = [
  '[data-bk-uuid]',
  `[${NOT_SHOWN_ATTRIBUTE}]`,
  '[hidden]',
  '[aria-hidden="true"]',
  'style',
  'script',
].join(', ')

/**
 * A link's address without the editor's own parameter. A link of the page to
 * itself (a filter of a list) has it, with the page's UUID.
 */
function withoutEditing(href: string): string {
  return href
    .replace(/([?&])blokkliEditing=[^&#]*&?/, '$1')
    .replace(/[?&](?=#|$)/, '')
}

/**
 * What an element of the rendered page shows, as Markdown.
 *
 * For the page's element that is what the page shows outside its paragraphs,
 * for a paragraph's what it shows itself. It's the rendered text, not a stored
 * value: the backend changes text while it renders, and much of it belongs to
 * no field.
 */
export async function renderedText(element: HTMLElement): Promise<string> {
  const holder = shownPart(element)
  for (const link of Array.from(
    holder.querySelectorAll('a[href*="blokkliEditing="]'),
  )) {
    link.setAttribute('href', withoutEditing(link.getAttribute('href') ?? ''))
  }

  return (await toMarkdown(holder)).trim()
}

/**
 * A copy of an element of the rendered page with only what it shows itself,
 * in an element of its own, so that the element's own tag counts.
 */
function shownPart(element: HTMLElement): HTMLElement {
  const holder = document.createElement('div')
  holder.append(element.cloneNode(true))
  for (const el of Array.from(
    holder.firstElementChild!.querySelectorAll(LEFT_OUT),
  )) {
    el.remove()
  }
  return holder
}

/**
 * Characters that are in a text without being part of a word: a soft hyphen
 * and the zero-width ones. A site that hyphenates its texts while it renders
 * them shows the same words.
 */
const INVISIBLE = /[\u00AD\u200B-\u200D\u2060\uFEFF]/g

/** A word: a run of letters or digits of any length, a number too. */
const WORD = /[\p{L}\p{M}\p{N}]+/gu

/** Adds a text's words, without regard to case. */
function addWords(text: string, words: Set<string>): void {
  for (const word of text.replace(INVISIBLE, '').toLowerCase().match(WORD) ??
    []) {
    words.add(word)
  }
}

/**
 * Adds the words of the texts inside a node, as the conversion reads them:
 * nothing of a drawing, and nothing inside an image. Each text by itself, so
 * that two elements side by side don't make one word.
 */
function addWordsInside(node: Node, words: Set<string>): void {
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      addWords(child.textContent ?? '', words)
    } else if (
      child.nodeType === Node.ELEMENT_NODE &&
      !readsNothingInside(child)
    ) {
      addWordsInside(child, words)
    }
  }
}

/** A text of a paragraph's own, as it is stored. */
type OwnText = {
  value: string
  fieldType: FieldValueType
}

/**
 * Whether an element of the rendered page shows a word that none of its
 * paragraph's own texts has.
 *
 * A paragraph's text isn't all it shows where its type takes content from
 * elsewhere: an option (a notice's label, a date, the pages of a list), its own
 * code (a fragment), a composition's structure. And the backend can change a
 * text's words while it renders it.
 *
 * Words only, in any order and case: an image and a link's address aren't
 * compared. A link's stored target and its rendered address differ by site (an
 * internal link's alias), and every text with a link would count.
 */
export function showsMoreThan(element: HTMLElement, texts: OwnText[]): boolean {
  const own = new Set<string>()
  for (const text of texts) {
    if (text.fieldType === 'markup') {
      addWordsInside(parseHtml(text.value), own)
    } else {
      addWords(text.value, own)
    }
  }

  const shown = new Set<string>()
  addWordsInside(shownPart(element), shown)
  for (const word of shown) {
    if (!own.has(word)) {
      return true
    }
  }
  return false
}
