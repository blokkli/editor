import type { MenuLinkFragment } from '#graphql-operations'

export type MenuTree = MenuLinkFragment & { subtree?: MenuTree[] }

/**
 * The links that have a translation in the language. Drupal shows a link in
 * every language, with its original title in those it has none in: a page in
 * one language (the jubilee's, in German) would be in every language's menu.
 * A link without its entity (a static link) stays.
 */
export function translatedMenu(tree: MenuTree[], language: string): MenuTree[] {
  return tree.flatMap((element) => {
    const translations = element.link.content?.translations
    if (translations && !translations.some((t) => t?.langcode === language)) {
      return []
    }
    return [
      {
        ...element,
        subtree: element.subtree && translatedMenu(element.subtree, language),
      },
    ]
  })
}

/**
 * The children of the menu link with the given path, e.g. the sub-pages of an
 * editorial page.
 */
export function findMenuChildren(tree: MenuTree[], path: string): MenuTree[] {
  for (const element of tree) {
    if (element.link.url?.path === path) {
      return element.subtree ?? []
    }
    const children = findMenuChildren(element.subtree ?? [], path)
    if (children.length) {
      return children
    }
  }
  return []
}

export type SubPage = {
  label: string
  url: string
  description?: string | null
  children: SubPage[]
}

function toSubPages(tree: MenuTree[], depth: number): SubPage[] {
  return tree.flatMap(({ link, subtree }) =>
    link.url?.path
      ? [
          {
            label: link.label,
            url: link.url.path,
            description: link.description,
            children: depth > 1 ? toSubPages(subtree ?? [], depth - 1) : [],
          },
        ]
      : [],
  )
}

/**
 * The sub-pages of an editorial page: its children in the menu, with their
 * descriptions and their own children, e.g. an area's topics and their
 * detail pages.
 */
export function findSubPages(tree: MenuTree[], path: string) {
  return toSubPages(findMenuChildren(tree, path), 2)
}
