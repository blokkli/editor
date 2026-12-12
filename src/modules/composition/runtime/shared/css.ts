// What the compiler refuses in a declaration, and the renderer again: one
// check for both. No imports outside this folder.

import { FORBIDDEN_FUNCTIONS, REFUSED_PROPERTIES } from './markup'

/**
 * The attribute on the composition's wrapper. The renderer starts every
 * selector with it.
 */
export const SCOPE_ATTRIBUTE = 'data-bkc'

/**
 * A scope as the compiler writes it (`scopeOf`): `c` and up to seven base-36
 * digits. The renderer builds the selectors' prefix from it.
 */
export const SCOPE_PATTERN = /^c[0-9a-z]{1,7}$/

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * A forbidden function, after a vendor prefix (`-moz-element(` is
 * `element(`). Longer names first, so that `image-set` isn't read as `image`.
 */
export const FORBIDDEN_FUNCTION = new RegExp(
  `(?:^|[^a-z0-9_-])(?:-[a-z]+-)?(${[...FORBIDDEN_FUNCTIONS]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp)
    .join('|')})\\(`,
  'i',
)

/** What `content` takes: no text, which couldn't be edited or translated. */
export const CONTENT_VALUE =
  /^(?:""|''|none|normal|counter\(\s*[a-z_][\w-]*\s*(?:,\s*[a-z][\w-]*\s*)?\))$/i

/** A property's name: a custom property, or a plain or prefixed one. */
export const PROPERTY_NAME = /^(?:--[\w-]+|-?[a-z][a-z0-9-]*)$/i

/** Without comments, whitespace collapsed: what's stored. */
export function normalizeValue(value: string): string {
  return value
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Whether a value's or a selector's quotes and brackets are closed, in order,
 * and it holds no comment. The renderer writes it between its own braces and
 * semicolons, so it must end where it starts.
 */
export function isBalanced(text: string): boolean {
  if (text.includes('/*')) return false
  const closing: string[] = []
  let quote: string | null = null
  for (const c of text) {
    if (quote) {
      if (c === quote) quote = null
    } else if (c === '"' || c === "'") {
      quote = c
    } else if (c === '(') {
      closing.push(')')
    } else if (c === '[') {
      closing.push(']')
    } else if ((c === ')' || c === ']') && closing.pop() !== c) {
      return false
    }
  }
  return !quote && !closing.length
}

/**
 * Whether one part of a selector list (between its top-level commas) can be
 * written after the scope's prefix: not empty, no combinator first, nothing
 * that ends or escapes the rule.
 */
export function isSelectorPart(part: string): boolean {
  return (
    part !== '' &&
    !/^[>+~,]/.test(part) &&
    !/[\\{};]/.test(part) &&
    isBalanced(part)
  )
}

/**
 * Why a declaration is refused, or null. For the `<style>` blocks and the
 * `style` attributes alike.
 */
export function checkDeclaration(prop: string, value: string): string | null {
  if (prop.includes('\\') || value.includes('\\')) {
    return `${prop}: no escapes.`
  }
  if (/[;{}]/.test(value) || !isBalanced(value)) {
    return `${prop}: a value can't hold ; { } or a comment, and its quotes and brackets must be closed.`
  }
  const name = prop.toLowerCase()
  if (REFUSED_PROPERTIES.includes(name)) {
    return name.startsWith('view-transition')
      ? `${prop} isn't allowed: two copies of a composition on a page would give two elements one name, and the page's transition would be skipped.`
      : `${prop} isn't allowed.`
  }
  const normalized = normalizeValue(value)
  if (name === 'content' && !CONTENT_VALUE.test(normalized)) {
    return 'content may only be "", none, normal or counter(name). Text belongs in the markup, where it can be edited and translated.'
  }
  const fn = FORBIDDEN_FUNCTION.exec(normalized)?.[1]?.toLowerCase()
  if (fn) {
    return fn === 'url' || fn.startsWith('image') || fn === 'cross-fade'
      ? `${prop}: ${fn}() isn't allowed. Images are image paragraphs.`
      : `${prop}: ${fn}() isn't allowed.`
  }
  return null
}

/**
 * A class the composition's markup sets, renamed with its scope (`day` →
 * `day-<scope>`), in the tree and the CSS: a class of the site's with the same
 * name doesn't reach its elements. The site's classes that compositions may
 * use (the tokens' `classes`) aren't renamed.
 */
export function scopedClass(name: string, scope: string): string {
  return `${name}-${scope}`
}

/** Names as the agent wrote them: without the scope they were renamed with. */
export function withoutScope(text: string, scope: string): string {
  return text.split(`-${scope}`).join('')
}
