// The renderer's second check of a verified composition: what doesn't pass is
// dropped, so a hole in the compiler, which signs any source, or a leaked key
// can't put a script or an event handler on a page. And the CSS, written from
// its rules. No imports outside this folder (types aside).

import type { CompositionComponentDefinition } from '../types'
import {
  ALLOWED_AT_RULES,
  ALLOWED_ELEMENTS,
  CLASS_PATTERN,
  FRAGMENT_PATTERN,
  GLOBAL_ATTRIBUTES,
  ID_PATTERN,
  MARKUP_CONTAINERS,
  MARKUP_REFUSING_ELEMENTS,
  isReservedId,
} from './markup'
import {
  FORBIDDEN_FUNCTION,
  PROPERTY_NAME,
  SCOPE_ATTRIBUTE,
  checkDeclaration,
  isBalanced,
  isSelectorPart,
} from './css'
import { parseDateTime } from './datetime'
import { TEXT_ATTRIBUTES, TEXT_KEY_PATTERN } from './format'
import type {
  CompositionCssNode,
  CompositionImageStyle,
  CompositionNode,
  CompositionStyle,
} from './format'

/** What the renderer checks against: the current definitions. */
export type CheckContext = {
  /** The bundles of the paragraph types a composition places. */
  bundles: string[]
  /** The components, by tag. */
  components: Record<string, CompositionComponentDefinition>
  breakpoints: string[]
  reservedIds: string[]
}

/**
 * What a hole found later lets through: dropped from the CSS when it's
 * written, so a composition loses a declaration, not its whole look ("Nothing
 * stored goes blank"). Empty so far.
 */
export const CSS_DENYLIST: { properties: string[]; values: RegExp[] } = {
  properties: [],
  values: [],
}

/** Properties of scroll-driven animations, left out while editing. */
const TIMELINE_PROPERTY =
  /^(?:animation-timeline|animation-range(?:-start|-end)?|view-timeline(?:-.+)?|scroll-timeline(?:-.+)?|timeline-scope)$/

const SHARE = /^(?:\d+(?:\.\d+)?%|\d+(?:\.\d+)?(?:px|rem))$/
const RATIO = /^\d+(?:\.\d+)?\/\d+(?:\.\d+)?$/
const KEYFRAME_SELECTOR = /^(?:from|to|\d+(?:\.\d+)?%)$/i

function isString(value: unknown): value is string {
  return typeof value === 'string'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function isTextKey(value: unknown): value is string {
  return isString(value) && TEXT_KEY_PATTERN.test(value)
}

/** The texts of attributes or props: those `allowed` takes, by a valid key. */
function checkTexts(
  value: unknown,
  allowed: (name: string) => boolean,
): Record<string, string> | undefined {
  if (!isRecord(value)) return undefined
  const result: Record<string, string> = {}
  for (const [name, key] of Object.entries(value)) {
    if (allowed(name) && isTextKey(key)) result[name] = key
  }
  return Object.keys(result).length ? result : undefined
}

function checkClass(value: unknown): string | undefined {
  if (!isString(value)) return undefined
  const classes = value.split(/\s+/).filter((c) => CLASS_PATTERN.test(c))
  return classes.length ? classes.join(' ') : undefined
}

function checkId(value: unknown, ctx: CheckContext): string | undefined {
  return isString(value) &&
    ID_PATTERN.test(value) &&
    !isReservedId(value, ctx.reservedIds)
    ? value
    : undefined
}

/** A declaration of the CSS or of a `style` attribute: only what passes. */
function checkPair(prop: unknown, value: unknown): [string, string] | null {
  if (!isString(prop) || !isString(value)) return null
  if (!PROPERTY_NAME.test(prop) || /[;{}]/.test(value)) return null
  if (checkDeclaration(prop, value)) return null
  if (CSS_DENYLIST.properties.includes(prop.toLowerCase())) return null
  if (CSS_DENYLIST.values.some((pattern) => pattern.test(value))) return null
  return [prop, value]
}

function checkStyle(value: unknown): CompositionStyle | undefined {
  if (!Array.isArray(value)) return undefined
  const pairs = value
    .map((pair) => (Array.isArray(pair) ? checkPair(pair[0], pair[1]) : null))
    .filter((pair): pair is [string, string] => !!pair)
  return pairs.length ? pairs : undefined
}

function checkImageStyle(
  value: unknown,
  ctx: CheckContext,
): CompositionImageStyle | undefined {
  if (!isRecord(value)) return undefined
  const result: CompositionImageStyle = {}
  if (isString(value.width) && SHARE.test(value.width)) {
    result.width = value.width
  } else if (isRecord(value.width)) {
    const widths: Record<string, string> = {}
    for (const [breakpoint, width] of Object.entries(value.width)) {
      if (
        (breakpoint === 'base' || ctx.breakpoints.includes(breakpoint)) &&
        isString(width) &&
        SHARE.test(width)
      ) {
        widths[breakpoint] = width
      }
    }
    result.width = widths
  }
  if (isString(value.ratio) && RATIO.test(value.ratio)) {
    result.ratio = value.ratio
  }
  if (typeof value.priority === 'boolean') result.priority = value.priority
  return result
}

function checkProps(
  value: unknown,
  definition: CompositionComponentDefinition,
): Record<string, string | number | boolean> {
  const result: Record<string, string | number | boolean> = {}
  if (!isRecord(value)) return result
  for (const [name, prop] of Object.entries(definition.props)) {
    const v = value[name]
    if (v === undefined) continue
    if (
      ((prop.type === 'string' || prop.type === 'text') && isString(v)) ||
      (prop.type === 'time' &&
        isString(v) &&
        /^(?:\d+(?:\.\d+)?|\.\d+)(?:ms|s)$/.test(v)) ||
      (prop.type === 'datetime' && isString(v) && parseDateTime(v) !== null) ||
      (prop.type === 'enum' && isString(v) && prop.values.includes(v)) ||
      (prop.type === 'boolean' && typeof v === 'boolean') ||
      (prop.type === 'number' && typeof v === 'number' && Number.isFinite(v))
    ) {
      result[name] = v
    }
  }
  return result
}

/**
 * Where nodes are, for the markup texts: in a container, which takes one as
 * its whole content, or below an element (or a trigger) that refuses them.
 */
type Place = { container?: boolean; refused?: boolean }

function checkNode(
  node: unknown,
  ctx: CheckContext,
  place: Place,
): CompositionNode | null {
  if (!isRecord(node)) return null
  switch (node.kind) {
    case 'text':
      return isString(node.text) ? { kind: 'text', text: node.text } : null
    case 'reference':
      return isTextKey(node.key) ? { kind: 'reference', key: node.key } : null
    case 'markup':
      // Whether it's the container's whole content, checkTree knows.
      return place.container && !place.refused && isTextKey(node.key)
        ? { kind: 'markup', key: node.key }
        : null
    case 'element': {
      const tag = node.tag
      if (!isString(tag) || !Object.hasOwn(ALLOWED_ELEMENTS, tag)) return null
      const allowed = new Set([...GLOBAL_ATTRIBUTES, ...ALLOWED_ELEMENTS[tag]!])
      // A text of the paragraph replaces a literal of the same attribute.
      const texts = checkTexts(node.texts, (name) =>
        TEXT_ATTRIBUTES.includes(name),
      )
      const attrs: Record<string, string> = {}
      if (isRecord(node.attrs)) {
        for (const [name, value] of Object.entries(node.attrs)) {
          if (!allowed.has(name) || !isString(value)) continue
          if (name === 'href' && !FRAGMENT_PATTERN.test(value)) continue
          if (texts && Object.hasOwn(texts, name)) continue
          attrs[name] = value
        }
      }
      const result: CompositionNode = {
        kind: 'element',
        tag,
        children: checkTree(node.children, ctx, {
          container: MARKUP_CONTAINERS.has(tag),
          refused: place.refused || MARKUP_REFUSING_ELEMENTS.has(tag),
        }),
      }
      if (Object.keys(attrs).length) result.attrs = attrs
      if (texts) result.texts = texts
      const className = checkClass(node.class)
      if (className) result.class = className
      const id = checkId(node.id, ctx)
      if (id) result.id = id
      const style = checkStyle(node.style)
      if (style) result.style = style
      return result
    }
    case 'child': {
      if (
        !isString(node.key) ||
        !ID_PATTERN.test(node.key) ||
        !isString(node.bundle) ||
        !ctx.bundles.includes(node.bundle)
      ) {
        return null
      }
      const result: CompositionNode = {
        kind: 'child',
        key: node.key,
        bundle: node.bundle,
      }
      const className = checkClass(node.class)
      if (className) result.class = className
      const id = checkId(node.id, ctx)
      if (id) result.id = id
      const imageStyle = checkImageStyle(node.imageStyle, ctx)
      if (imageStyle) result.imageStyle = imageStyle
      return result
    }
    case 'component': {
      const definition = isString(node.name)
        ? ctx.components[node.name]
        : undefined
      if (!definition || !isString(node.name)) return null
      // A text of the paragraph replaces a literal of the same prop.
      const texts = checkTexts(
        node.texts,
        (name) => definition.props[name]?.type === 'text',
      )
      const props = Object.fromEntries(
        Object.entries(checkProps(node.props, definition)).filter(
          ([name]) => !texts || !Object.hasOwn(texts, name),
        ),
      )
      // A required prop that doesn't pass (an icon the sprite no longer has):
      // the component renders nothing, rather than without it. A text counts
      // as given: a missing one renders empty.
      const missing = Object.entries(definition.props).some(
        ([name, prop]) =>
          'required' in prop &&
          prop.required &&
          props[name] === undefined &&
          !(texts && Object.hasOwn(texts, name)),
      )
      if (missing) return null
      const slots: Record<string, CompositionNode[]> = {}
      if (isRecord(node.slots)) {
        for (const [name, nodes] of Object.entries(node.slots)) {
          const slot = definition.slots?.[name]
          // A slot that needs a prop (`#prev` needs `unstyled`).
          if (!slot || (slot.requires && props[slot.requires] !== true)) {
            continue
          }
          // A trigger renders inside a <button>.
          slots[name] = checkTree(nodes, ctx, {
            refused: place.refused || slot.content === 'trigger',
          })
        }
      }
      const result: CompositionNode = {
        kind: 'component',
        name: node.name,
        props,
        slots,
      }
      if (texts) result.texts = texts
      const className = checkClass(node.class)
      if (className) result.class = className
      const id = checkId(node.id, ctx)
      if (id) result.id = id
      const style = checkStyle(node.style)
      if (style) result.style = style
      return result
    }
  }
  return null
}

/**
 * The tree, checked again with the compiler's lists and the current
 * definitions: anything else is dropped. A markup text stays only as the whole
 * content of a container (whitespace aside), and not below an element that
 * refuses one.
 */
export function checkTree(
  nodes: unknown,
  ctx: CheckContext,
  place: Place = {},
): CompositionNode[] {
  if (!Array.isArray(nodes)) return []
  const result = nodes
    .map((node) => checkNode(node, ctx, place))
    .filter((node): node is CompositionNode => !!node)
  const markup = result.filter((node) => node.kind === 'markup')
  if (!markup.length) return result
  const others = result.filter(
    (node) =>
      node.kind !== 'markup' && (node.kind !== 'text' || node.text.trim()),
  )
  return markup.length === 1 && !others.length ? markup : others
}

/**
 * A selector list's top-level parts: commas inside `()`, `[]` and strings
 * don't split it.
 */
function splitSelectors(selector: string): string[] {
  const parts: string[] = []
  let depth = 0
  let quote: string | null = null
  let start = 0
  for (let i = 0; i < selector.length; i++) {
    const c = selector[i]!
    if (quote) {
      if (c === quote) quote = null
    } else if (c === '"' || c === "'") {
      quote = c
    } else if (c === '(' || c === '[') {
      depth++
    } else if (c === ')' || c === ']') {
      depth--
    } else if (c === ',' && depth === 0) {
      parts.push(selector.slice(start, i))
      start = i + 1
    }
  }
  parts.push(selector.slice(start))
  return parts.map((part) => part.trim())
}

/**
 * A rule's selector, its parts each written after the scope's prefix by
 * `writeCss`: so every part stays inside the composition, whatever it is.
 * Null if a part can't follow the prefix (a combinator first, a brace).
 */
function checkSelector(selector: string): string | null {
  const parts = splitSelectors(selector)
  return parts.every(isSelectorPart) ? parts.join(', ') : null
}

function checkParams(params: unknown): params is string {
  return (
    isString(params) &&
    !/[\\{};]/.test(params) &&
    isBalanced(params) &&
    !FORBIDDEN_FUNCTION.test(params)
  )
}

/** The CSS rules, checked again: a rule or at-rule that doesn't pass goes. */
export function checkCss(
  nodes: unknown,
  inKeyframes = false,
): CompositionCssNode[] {
  if (!Array.isArray(nodes)) return []
  const result: CompositionCssNode[] = []
  for (const node of nodes) {
    if (!isRecord(node)) continue
    if (node.type === 'rule') {
      if (!isString(node.selector)) continue
      const selector = inKeyframes
        ? node.selector
            .split(',')
            .every((s) => KEYFRAME_SELECTOR.test(s.trim()))
          ? node.selector
          : null
        : checkSelector(node.selector)
      if (selector === null) continue
      const declarations = Array.isArray(node.declarations)
        ? node.declarations
            .map((pair) =>
              Array.isArray(pair) ? checkPair(pair[0], pair[1]) : null,
            )
            .filter((pair): pair is [string, string] => !!pair)
        : []
      result.push({ type: 'rule', selector, declarations })
    } else if (node.type === 'at' && !inKeyframes) {
      if (
        !isString(node.name) ||
        !ALLOWED_AT_RULES.includes(node.name) ||
        !checkParams(node.params)
      ) {
        continue
      }
      const keyframes = node.name === 'keyframes'
      if (keyframes && !/^-?[a-z_][\w-]*$/i.test(node.params)) continue
      if (node.name === 'editing' && node.params) continue
      result.push({
        type: 'at',
        name: node.name,
        params: node.params,
        children: checkCss(node.children, keyframes),
      })
    }
  }
  return result
}

/**
 * The CSS text of checked rules, each part of a selector after the scope's
 * prefix (`[data-bkc="<scope>"] `); a keyframe's frames as they are. While
 * editing, scroll-driven animations are left out: the editor moves the page
 * with transforms, not by scrolling, so a view() timeline would never run, and
 * what it reveals would stay hidden. An animation without its timeline ends at
 * once, at its end state. The rules of an `@editing` block apply only while
 * editing, as if written outside it; on the page they're left out.
 */
export function writeCss(
  nodes: CompositionCssNode[],
  options: { scope: string; editing?: boolean; inKeyframes?: boolean },
): string {
  const prefix = `[${SCOPE_ATTRIBUTE}="${options.scope}"] `
  return nodes
    .map((node) => {
      if (node.type === 'at') {
        if (node.name === 'editing') {
          return options.editing ? writeCss(node.children, options) : ''
        }
        const children = writeCss(node.children, {
          ...options,
          inKeyframes: node.name === 'keyframes',
        })
        return `@${node.name} ${node.params} { ${children} }`
      }
      const declarations = node.declarations
        .filter(([prop]) => !options.editing || !TIMELINE_PROPERTY.test(prop))
        .map(([prop, value]) => `${prop}: ${value};`)
        .join(' ')
      const selector = options.inKeyframes
        ? node.selector
        : splitSelectors(node.selector)
            .map((part) => prefix + part)
            .join(', ')
      return `${selector} { ${declarations} }`
    })
    .filter(Boolean)
    .join('\n')
}
