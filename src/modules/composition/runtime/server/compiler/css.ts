import postcss from 'postcss'
import type { AtRule, ChildNode, Container, Declaration, Rule } from 'postcss'
import selectorParser from 'postcss-selector-parser'
import { ALLOWED_AT_RULES, FORBIDDEN_SELECTORS } from '../../shared/markup'
import {
  FORBIDDEN_FUNCTION,
  checkDeclaration,
  isSelectorPart,
  normalizeValue,
  scopedClass,
} from '../../shared/css'
import type { CompositionCssNode, CompositionStyle } from '../../shared/format'
import type { CompositionTokenGroup } from '../../types'
import type { StyleBlock } from './parse'
import type { Messages, SourcePosition } from './types'
import {
  panelDisplayWarning,
  rawValueWarning,
  unknownTokenWarning,
} from './warnings'

/** Properties whose dashed names (`--menu`) are global on the page. */
const DASHED_NAME_PROPERTIES = new Set([
  'anchor-name',
  'position-anchor',
  'scroll-timeline-name',
  'scroll-timeline',
  'view-timeline-name',
  'view-timeline',
  'timeline-scope',
  'animation-timeline',
])

const COUNTER_PROPERTIES = new Set([
  'counter-reset',
  'counter-increment',
  'counter-set',
])

const KEYFRAME_SELECTOR = /^(?:from|to|\d+(?:\.\d+)?%)$/i

/** Where a place in a `<style>` block is in the source. */
function positionIn(
  start: SourcePosition,
  node?: { line?: number; column?: number },
): SourcePosition {
  const line = node?.line ?? 1
  const column = node?.column ?? 1
  return {
    line: start.line + line - 1,
    column: line === 1 ? start.column + column - 1 : column,
  }
}

/**
 * The value with the names that are global on the page renamed with the
 * scope: keyframes defined in the composition, counters, and the dashed names
 * of anchors and timelines (not inside `var()`). Copies of a composition share
 * the scope, the rest of the page doesn't.
 */
export function renameValue(
  prop: string,
  value: string,
  keyframes: Set<string>,
  suffix: string,
): string {
  if (prop.startsWith('--')) return value
  const name = prop.toLowerCase().replace(/^-[a-z]+-/, '')
  let result = value

  if ((name === 'animation' || name === 'animation-name') && keyframes.size) {
    result = result.replace(/(?<![\w-])[a-z_][\w-]*/gi, (word) =>
      keyframes.has(word) ? `${word}-${suffix}` : word,
    )
  }

  if (COUNTER_PROPERTIES.has(name)) {
    result = result.replace(
      /(?<![\w-])([a-z_][\w-]*)(?![\w-]|\s*\()/gi,
      (word) =>
        ['none', 'list-item'].includes(word.toLowerCase())
          ? word
          : `${word}-${suffix}`,
    )
  }

  if (name === 'content') {
    result = result.replace(
      /(counter\(\s*)([a-z_][\w-]*)/gi,
      (match, start: string, counter: string) =>
        counter.toLowerCase() === 'list-item'
          ? match
          : `${start}${counter}-${suffix}`,
    )
  }

  if (DASHED_NAME_PROPERTIES.has(name)) {
    result = result.replace(
      /(var\(\s*)?(--[a-z_][\w-]*)/gi,
      (match, inVar: string | undefined, dashed: string) =>
        inVar ? match : `${dashed}-${suffix}`,
    )
  }

  // anchor() and anchor-size() in any property (top, width, …).
  result = result.replace(
    /(anchor(?:-size)?\(\s*)(--[a-z_][\w-]*)/gi,
    (_match, start: string, dashed: string) => `${start}${dashed}-${suffix}`,
  )

  return result
}

/** The custom properties the `<style>` blocks set (`--i`, `--tilt`). */
export function collectCustomProperties(styles: StyleBlock[]): Set<string> {
  const names = new Set<string>()
  for (const style of styles) {
    try {
      postcss.parse(style.css).walkDecls((decl) => {
        if (decl.prop.startsWith('--')) names.add(decl.prop)
      })
    } catch {
      // The syntax error is reported when the block is compiled.
    }
  }
  return names
}

/** The keyframes the `<style>` blocks define. */
export function collectKeyframes(styles: StyleBlock[]): Set<string> {
  const names = new Set<string>()
  for (const style of styles) {
    try {
      postcss.parse(style.css).walkAtRules((rule) => {
        if (rule.name.toLowerCase() === 'keyframes') {
          names.add(rule.params.trim())
        }
      })
    } catch {
      // The syntax error is reported when the block is compiled.
    }
  }
  return names
}

type CssContext = {
  scope: string
  keyframes: Set<string>
  tokens: Record<string, CompositionTokenGroup>
  messages: Messages
  /**
   * The classes on panels that the module hides while inactive, with the tag
   * of their component (`day` → `Tab`): for the warning about `display`.
   */
  panelClasses?: Map<string, string>
  /**
   * Inside an `@media`, `@container` or `@editing`: a `display` there is
   * deliberate.
   */
  conditional?: boolean
  /**
   * The classes the markup sets that take the scope, in the selectors too: all
   * but the site's classes a composition may use.
   */
  classes?: Set<string>
  /**
   * The custom properties the composition sets itself: a `var()` of one isn't
   * a token it got wrong.
   */
  ownProperties?: Set<string>
}

/** Pseudo-elements, the legacy ones written with one colon too. */
const PSEUDO_ELEMENT = /^::|^:(?:before|after|first-line|first-letter)$/i

/**
 * The panel class a selector's last compound styles, by its own nodes (not
 * inside a pseudo-class): null when the compound selects a state
 * (`[data-state]`) or a pseudo-element, which keeps the hiding rule intact.
 */
function panelClassOf(
  selector: selectorParser.Selector,
  panelClasses: Map<string, string>,
): string | null {
  const nodes = selector.nodes
  let start = nodes.length
  while (start > 0 && nodes[start - 1]!.type !== 'combinator') start--
  const compound = nodes.slice(start)
  if (
    compound.some(
      (node) =>
        (node.type === 'attribute' && node.attribute === 'data-state') ||
        (node.type === 'pseudo' && PSEUDO_ELEMENT.test(node.value)),
    )
  ) {
    return null
  }
  const found = compound.find(
    (node) => node.type === 'class' && panelClasses.has(node.value),
  )
  return found?.value ?? null
}

/**
 * Why a selector is refused, or null: it would reach outside the composition
 * (ids aren't the agent's, `:global`, a leading combinator), or it couldn't be
 * scoped (empty, `&` without nesting, escapes).
 */
function checkSelector(selector: selectorParser.Selector): string | null {
  const text = selector.toString().trim()
  if (!selector.nodes.length || !text) {
    return 'a selector is empty: every rule selects something inside the composition.'
  }
  if (selector.first?.type === 'combinator') {
    return `"${text}" starts with a combinator: every selector starts inside the composition.`
  }
  if (text.includes('>>>') || text.includes('/deep/')) {
    return `"${text}": ${text.includes('>>>') ? '>>>' : '/deep/'} isn't allowed, the CSS stays inside the composition.`
  }
  let message: string | null = null
  selector.walk((node) => {
    if (message) return
    if (node.type === 'id') {
      message = `"${text}": no ids in selectors, select by class.`
    } else if (node.type === 'nesting') {
      message = `"${text}": no & (no nesting), write each rule on its own.`
    } else if (node.type === 'pseudo') {
      const forbidden = FORBIDDEN_SELECTORS.find((s) =>
        node.value.toLowerCase().startsWith(s),
      )
      if (forbidden) {
        message = `"${text}": ${forbidden} isn't allowed, the CSS stays inside the composition.`
      }
    }
  })
  return message
}

/**
 * The last check, on what's written out: one selector, which the renderer
 * writes after the scope's prefix, so it must start with a compound and pass
 * the renderer's check of a part (`isSelectorPart`). Anything else is dropped.
 */
function isScoped(selector: string): boolean {
  if (!isSelectorPart(selector)) return false
  try {
    const root = selectorParser().astSync(selector)
    if (root.nodes.length !== 1) return false
    const first = root.nodes[0]!.nodes[0]
    return !!first && first.type !== 'combinator'
  } catch {
    return false
  }
}

function compileDeclaration(
  decl: Declaration,
  ctx: CssContext,
  at: SourcePosition,
): [string, string] | null {
  const message = checkDeclaration(decl.prop, decl.value)
  if (message) {
    ctx.messages.error(`CSS: ${message}`, at)
    return null
  }
  const prop = decl.prop.startsWith('--') ? decl.prop : decl.prop.toLowerCase()
  const value = normalizeValue(decl.value)
  const warning =
    rawValueWarning(prop, value, ctx.tokens) ??
    unknownTokenWarning(value, ctx.tokens, ctx.ownProperties)
  if (warning) ctx.messages.warn(`CSS: ${warning}`, at)
  const renamed = renameValue(prop, value, ctx.keyframes, ctx.scope)
  return [prop, decl.important ? `${renamed} !important` : renamed]
}

/** A container's rules and at-rules (the root, an @media, …). */
function compileChildren(
  container: Container<ChildNode>,
  ctx: CssContext,
  start: SourcePosition,
): CompositionCssNode[] {
  const result: CompositionCssNode[] = []
  for (const node of container.nodes ?? []) {
    const at = positionIn(start, node.source?.start)
    if (node.type === 'comment') continue
    if (node.type === 'decl') {
      ctx.messages.error(
        `CSS: ${node.prop} is outside a rule: write it inside a selector.`,
        at,
      )
      continue
    }
    if (node.type === 'atrule') {
      const compiled = compileAtRule(node, ctx, start, at)
      if (compiled) result.push(compiled)
      continue
    }
    if (node.type === 'rule') {
      const compiled = compileRule(node, ctx, start, at)
      if (compiled) result.push(compiled)
    }
  }
  return result
}

function compileAtRule(
  node: AtRule,
  ctx: CssContext,
  start: SourcePosition,
  at: SourcePosition,
): CompositionCssNode | null {
  const name = node.name.toLowerCase()
  if (!ALLOWED_AT_RULES.includes(name)) {
    ctx.messages.error(
      `CSS: @${node.name} isn't allowed. Allowed: ${ALLOWED_AT_RULES.map((r) => '@' + r).join(', ')}.`,
      at,
    )
    return null
  }
  const params = normalizeValue(node.params)
  if (params.includes('\\')) {
    ctx.messages.error(`CSS: @${name} ${params}: no escapes.`, at)
    return null
  }
  const fn = FORBIDDEN_FUNCTION.exec(params)?.[1]
  if (fn) {
    ctx.messages.error(`CSS: @${name}: ${fn}() isn't allowed.`, at)
    return null
  }
  if (!node.nodes) {
    ctx.messages.error(`CSS: @${name} needs a block: { … }.`, at)
    return null
  }
  if (name === 'editing' && params) {
    ctx.messages.error(
      `CSS: @editing takes no condition: write @editing { … }.`,
      at,
    )
    return null
  }

  if (name === 'keyframes') {
    if (!/^-?[a-z_][\w-]*$/i.test(params)) {
      ctx.messages.error(
        `CSS: @keyframes "${params}": the name is letters, digits, - and _.`,
        at,
      )
      return null
    }
    const frames: CompositionCssNode[] = []
    for (const frame of node.nodes) {
      const frameAt = positionIn(start, frame.source?.start)
      if (frame.type === 'comment') continue
      if (frame.type !== 'rule') {
        ctx.messages.error(
          `CSS: @keyframes ${params}: only frames (from, to, 50%) inside.`,
          frameAt,
        )
        continue
      }
      const selectors = frame.selectors.map((s) => s.trim().toLowerCase())
      if (!selectors.every((s) => KEYFRAME_SELECTOR.test(s))) {
        ctx.messages.error(
          `CSS: @keyframes ${params}: "${frame.selector}" isn't a frame (from, to, 50%).`,
          frameAt,
        )
        continue
      }
      frames.push({
        type: 'rule',
        selector: selectors.join(', '),
        declarations: compileDeclarations(frame, ctx, start),
      })
    }
    return {
      type: 'at',
      name,
      params: `${params}-${ctx.scope}`,
      children: frames,
    }
  }

  const conditional =
    name === 'media' || name === 'container' || name === 'editing'
  return {
    type: 'at',
    name,
    params,
    children: compileChildren(
      node,
      conditional ? { ...ctx, conditional } : ctx,
      start,
    ),
  }
}

function compileDeclarations(
  rule: Rule,
  ctx: CssContext,
  start: SourcePosition,
): [string, string][] {
  const declarations: [string, string][] = []
  for (const child of rule.nodes) {
    const at = positionIn(start, child.source?.start)
    if (child.type === 'comment') continue
    if (child.type !== 'decl') {
      ctx.messages.error(
        `CSS: "${rule.selector}": no nesting, write each rule on its own.`,
        at,
      )
      continue
    }
    const declaration = compileDeclaration(child, ctx, at)
    if (declaration) declarations.push(declaration)
  }
  return declarations
}

function compileRule(
  node: Rule,
  ctx: CssContext,
  start: SourcePosition,
  at: SourcePosition,
): CompositionCssNode | null {
  if (node.selector.includes('\\')) {
    ctx.messages.error(`CSS: "${node.selector}": no escapes in selectors.`, at)
    return null
  }
  let root: selectorParser.Root
  try {
    root = selectorParser().astSync(node.selector)
  } catch (e) {
    ctx.messages.error(
      `CSS: "${node.selector}": ${(e as Error).message ?? String(e)}`,
      at,
    )
    return null
  }

  // A display on a panel's class outweighs the module's rule and shows the
  // inactive panels too, unless it's inside a query that shows them anyway.
  const panelClasses = ctx.conditional ? null : ctx.panelClasses
  const displays =
    !!panelClasses?.size &&
    node.nodes.some(
      (child) =>
        child.type === 'decl' &&
        child.prop.toLowerCase() === 'display' &&
        !/^none\b/i.test(child.value.trim()),
    )

  const scoped: string[] = []
  for (const selector of root.nodes) {
    selector.walkComments((comment) => {
      comment.remove()
    })
    const message = checkSelector(selector)
    if (message) {
      ctx.messages.error(`CSS: ${message}`, at)
      return null
    }
    const panelClass =
      displays && panelClasses ? panelClassOf(selector, panelClasses) : null
    if (panelClass) {
      ctx.messages.warn(
        `CSS: ${panelDisplayWarning(panelClass, panelClasses!.get(panelClass)!)}`,
        at,
      )
    }
    // The markup's classes take the scope, as the tree's did: a class of the
    // site's with the same name stays out. Others (a placed paragraph's own,
    // the site's classes a composition may use) stay as written.
    selector.walkClasses((node) => {
      if (ctx.classes?.has(node.value)) {
        node.value = scopedClass(node.value, ctx.scope)
      }
    })
    // Without the scope's prefix: the renderer writes it before each part.
    const written = normalizeValue(selector.toString())
    if (!isScoped(written)) {
      ctx.messages.error(
        `CSS: "${normalizeValue(selector.toString())}" can't be kept inside the composition.`,
        at,
      )
      return null
    }
    scoped.push(written)
  }

  return {
    type: 'rule',
    selector: scoped.join(', '),
    declarations: compileDeclarations(node, ctx, start),
  }
}

/** The `<style>` blocks, checked, scoped and normalised. */
export function compileStyles(
  styles: StyleBlock[],
  ctx: CssContext,
): CompositionCssNode[] {
  const result: CompositionCssNode[] = []
  for (const style of styles) {
    let root: postcss.Root
    try {
      root = postcss.parse(style.css)
    } catch (e) {
      const err = e as { reason?: string; line?: number; column?: number }
      ctx.messages.error(
        'CSS: ' + (err.reason ?? String(e)),
        positionIn(style.start, err),
      )
      continue
    }
    result.push(...compileChildren(root, ctx, style.start))
  }
  return result
}

/**
 * A `style` attribute's declarations, checked like the `<style>` blocks'. The
 * names aren't renamed yet: the scope comes from the stored source.
 */
export function parseStyleAttribute(
  text: string,
  at: SourcePosition,
  tokens: Record<string, CompositionTokenGroup>,
  messages: Messages,
  label: string,
  single = false,
): CompositionStyle {
  let root: postcss.Root
  try {
    root = postcss.parse(`x{${text}}`)
  } catch (e) {
    messages.error(
      `${label}: ${(e as { reason?: string }).reason ?? String(e)}`,
      at,
    )
    return []
  }
  const rule = root.first
  if (!rule || rule.type !== 'rule' || root.nodes.length !== 1) {
    messages.error(
      `${label}: only declarations (--i: 3; grid-column: span 2).`,
      at,
    )
    return []
  }
  const pairs: CompositionStyle = []
  for (const node of rule.nodes) {
    if (node.type === 'comment') continue
    if (node.type !== 'decl') {
      messages.error(`${label}: only declarations.`, at)
      continue
    }
    const message = checkDeclaration(node.prop, node.value)
    if (message) {
      messages.error(`${label}: ${message}`, at)
      continue
    }
    const prop = node.prop.startsWith('--')
      ? node.prop
      : node.prop.toLowerCase()
    const value = normalizeValue(node.value)
    const warning = rawValueWarning(prop, value, tokens)
    if (warning) messages.warn(`${label}: ${warning}`, at)
    pairs.push([prop, node.important ? `${value} !important` : value])
  }
  if (single && pairs.length > 1) {
    messages.error(`${label}: exactly one declaration per entry.`, at)
    return []
  }
  return pairs
}
