/**
 * The attribute on the elements of a block that the editor renders out of
 * sight: a block of a field in proxy mode that the field doesn't show, and
 * every block inside it. Its value is the block's uuid.
 *
 * Such a block renders as on the site, and nothing in it is registered or
 * edited: the block's page in the field's band stands in for it. What reads
 * the page (the analyzers, the agent) finds the block's element by it, and the
 * block of an element in it.
 */
export const NOT_SHOWN_ATTRIBUTE = 'data-bk-not-shown'

const BLOCK_ELEMENT = `[data-bk-uuid], [${NOT_SHOWN_ATTRIBUTE}]`

/**
 * The first element that a block renders out of sight.
 */
export function findNotShownElement(
  root: ParentNode,
  uuid: string,
): HTMLElement | null {
  return root.querySelector<HTMLElement>(`[${NOT_SHOWN_ATTRIBUTE}="${uuid}"]`)
}

/**
 * The innermost element of a block around an element: the block's element in
 * the editor, or one that it renders out of sight.
 */
export function closestBlockElement(element: Element): HTMLElement | null {
  return element.closest<HTMLElement>(BLOCK_ELEMENT)
}

/**
 * The uuid of the innermost block around an element, shown or not.
 */
export function closestBlockUuid(element: Element): string | undefined {
  const block = closestBlockElement(element)
  return (
    block?.dataset.bkUuid ??
    block?.getAttribute(NOT_SHOWN_ATTRIBUTE) ??
    undefined
  )
}

/**
 * The uuid of the block of a field in proxy mode that the editor renders out
 * of sight with the element in it: the outermost one, which has a page in the
 * field's band. Undefined for an element that the editor shows.
 */
export function notShownFieldBlock(element: Element): string | undefined {
  let uuid: string | undefined
  let current = element.closest(`[${NOT_SHOWN_ATTRIBUTE}]`)
  while (current) {
    uuid = current.getAttribute(NOT_SHOWN_ATTRIBUTE) ?? uuid
    current = current.parentElement?.closest(`[${NOT_SHOWN_ATTRIBUTE}]`) ?? null
  }
  return uuid
}
