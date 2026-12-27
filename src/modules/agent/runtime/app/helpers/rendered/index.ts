import { toMarkdown } from './markdown'

/**
 * What of an element's markup is no part of what it shows: the paragraphs
 * inside it, which are told on their own, what is hidden, and the style and
 * script elements that end up in a block's markup.
 */
const LEFT_OUT = [
  '[data-bk-uuid]',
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
  // In an element of its own, so that the element's own tag counts.
  const holder = document.createElement('div')
  holder.append(element.cloneNode(true))

  for (const el of Array.from(
    holder.firstElementChild!.querySelectorAll(LEFT_OUT),
  )) {
    el.remove()
  }
  for (const link of Array.from(
    holder.querySelectorAll('a[href*="blokkliEditing="]'),
  )) {
    link.setAttribute('href', withoutEditing(link.getAttribute('href') ?? ''))
  }

  return (await toMarkdown(holder)).trim()
}
