import { NodeTypes } from '@vue/compiler-dom'
import type {
  AttributeNode,
  DirectiveNode,
  ElementNode,
  InterpolationNode,
  TemplateChildNode,
} from '@vue/compiler-dom'
import {
  ALLOWED_ELEMENTS,
  CLASS_PATTERN,
  FRAGMENT_PATTERN,
  GLOBAL_ATTRIBUTES,
  ID_PATTERN,
  MARKUP_CONTAINERS,
  MARKUP_REFUSING_ELEMENTS,
  PHRASING_ELEMENTS,
  containers,
  fitsInTrigger,
  isReservedId,
  statefulComponents,
  triggeringComponents,
} from '../../shared/markup'
import type {
  CompositionChildNode,
  CompositionChildValues,
  CompositionComponentNode,
  CompositionElementNode,
  CompositionImageStyle,
  CompositionNode,
  CompositionReferenceNode,
  CompositionStyle,
  CompositionTextRole,
} from '../../shared/format'
import {
  TEXT_ATTRIBUTES,
  TEXT_KEY_PATTERN,
  nodesInOrder,
} from '../../shared/format'
import { isPast, looksLikeDateTime, parseDateTime } from '../../shared/datetime'
import type {
  CompositionComponentDefinition,
  CompositionComponentProp,
} from '../../types'
import { TEXTS, readTextReference, resolveBinding } from './constants'
import type { Constants } from './constants'
import { parseStyleAttribute } from './css'
import { isDirective, isElement } from './parse'
import type { CompilerContext, Messages, SourcePosition } from './types'

/**
 * Where the nodes are: any markup, or a trigger (inside a `<button>`); the
 * component they are directly in, and every component around them; the
 * element around them that refuses a markup text below it, if any.
 */
type Scope = {
  mode: 'flow' | 'trigger'
  parent?: string
  ancestors: string[]
  markupRefusedBy?: string
}

/** An attribute, written or bound, with its value. */
type Attr = {
  name: string
  value: unknown
  /** Bound to a text of the paragraph (`:title="texts.note"`): its key. */
  reference?: string
  /** `v-html="texts.intro"`: a markup text, whose key is `reference`. */
  html?: boolean
  bound: boolean
  /** Written without a value (`<Slides loop>`). */
  bare: boolean
  at: SourcePosition
  node: AttributeNode | DirectiveNode
}

export type TreeResult = {
  tree: CompositionNode[]
  children: CompositionChildValues[]
  /** The texts the tree refers to, by key. */
  texts: Record<string, CompositionTextRole>
  /** What leaves the stored source: the paragraphs' field values and texts. */
  removals: { start: number; end: number }[]
  /** The line each element, paragraph and component starts on. */
  lines: WeakMap<CompositionNode, number>
}

/**
 * What a directive or an element the agent reaches for is refused with, and
 * the way a composition has instead: the mechanics and the icon the project
 * has, nothing it hasn't.
 */
function otherWays(context: CompilerContext) {
  const list = (tags: string[]) => tags.map((tag) => `<${tag}>`).join(', ')
  const mechanics = list(statefulComponents(context.components))
  const triggering = list(triggeringComponents(context.components))
  const slider = context.components.Range
    ? 'no forms, and a slider is <Range>.'
    : 'no forms.'
  const state = mechanics
    ? `state at runtime belongs to the mechanics (${mechanics}): style their data-state in CSS. Open and closed parts are <details>/<summary>.`
    : 'nothing changes at runtime: open and closed parts are <details>/<summary>, hover and focus are CSS.'
  const directives: Record<string, string> = {
    for: 'v-for isn\'t allowed: write every element out. A value per element: a custom property in its style (style="--i: 3") or :nth-child().',
    if: `v-if isn't allowed: ${state}`,
    'else-if': `v-else-if isn't allowed: ${state}`,
    else: `v-else isn't allowed: ${state}`,
    show: `v-show isn't allowed: ${state}`,
    on: triggering
      ? `Event handlers aren't allowed: a mechanic's trigger (${triggering}) does it, or <details>/<summary>.`
      : "Event handlers aren't allowed: <details>/<summary>, or :hover, :focus-within and :target in CSS.",
    model: `v-model isn't allowed: ${slider}`,
    text: "v-text isn't allowed: write the text itself.",
    slot: '#name only goes on a <template> directly inside a component that has that slot.',
  }
  const elements: Record<string, string> = {
    button: triggering
      ? "<button> isn't allowed: a button is a <ParagraphLink>, or a mechanic's trigger."
      : "<button> isn't allowed: a button is a <ParagraphLink>.",
    img: "<img> isn't allowed: images are image paragraphs (<ParagraphImage>).",
    picture:
      "<picture> isn't allowed: images are image paragraphs (<ParagraphImage>).",
    svg: context.components.Icon
      ? "<svg> isn't allowed: icons are <Icon>."
      : "<svg> isn't allowed.",
    form: "<form> isn't allowed: no forms.",
    input: `<input> isn't allowed: ${slider}`,
    select: "<select> isn't allowed: no forms.",
    textarea: "<textarea> isn't allowed: no forms.",
    iframe: "<iframe> isn't allowed: embeds are paragraphs of the site.",
    video: "<video> isn't allowed: videos are paragraphs of the site.",
    dialog: context.components.Dialog
      ? "<dialog> isn't allowed: a dialog is <Dialog>."
      : "<dialog> isn't allowed.",
  }
  const popover = context.components.Popover
    ? 'a popover is <Popover>.'
    : 'nothing opens over the page.'
  const attributes: Record<string, string> = {
    popover: `popover isn't allowed: ${popover}`,
    popovertarget: `popovertarget isn't allowed: ${popover}`,
  }
  return { directives, elements, attributes }
}

const TRIGGER =
  'a trigger renders inside a <button>: only phrasing content (span, strong, em, …) and images, no links, no block elements, no other mechanics.'

/** `image-style` → `imageStyle`. */
function camelize(name: string): string {
  return name.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())
}

/** `gridColumn` → `grid-column`; custom properties stay. */
function kebab(name: string): string {
  return name.startsWith('--')
    ? name
    : name.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

export function buildTree(
  markup: TemplateChildNode[],
  source: string,
  constants: Constants,
  context: CompilerContext,
  messages: Messages,
): TreeResult {
  const children: CompositionChildValues[] = []
  const removals: TreeResult['removals'] = []
  const lines: TreeResult['lines'] = new WeakMap()
  const usedIds = new Set<string>()
  const usedKeys = new Set<string>()
  const texts = new Map<string, CompositionTextRole>()
  /** Where each `{{ texts.<key> }}` is, for the errors about its place. */
  const referencePositions = new WeakMap<
    CompositionReferenceNode,
    SourcePosition
  >()

  const paragraphTags = Object.keys(context.paragraphs)
  const componentTags = Object.keys(context.components)
  const containerTags = containers(context.components)
  const refusals = otherWays(context)

  /**
   * The items a container's source has inside it (the `<Step>`s of a
   * `<Steps>`), written at any depth, a nested container's aside: whether
   * they compile is checked where they are.
   */
  function writesItems(nodes: TemplateChildNode[], container: string): boolean {
    return nodes.some((child) => {
      if (!isElement(child)) return false
      if (context.components[child.tag]?.inside === container) return true
      if (child.tag === container) return false
      return writesItems(child.children, container)
    })
  }

  /**
   * A text's key, used once: each text has one place, which editors edit.
   * False after an error.
   */
  function useTextKey(
    key: string,
    at: SourcePosition,
    role: CompositionTextRole = 'plain',
  ): boolean {
    if (!TEXT_KEY_PATTERN.test(key)) {
      messages.error(
        `${TEXTS}.${key}: a key starts with a lowercase letter, and has up to 64 letters, digits and underscores (${TEXTS}.note1930).`,
        at,
      )
      return false
    }
    if (texts.has(key)) {
      messages.error(
        `${TEXTS}.${key} is used twice: each text has one place. Give the other one a key of its own.`,
        at,
      )
      return false
    }
    texts.set(key, role)
    return true
  }

  /** The containers of a markup text, for the messages. */
  const markupContainers = [...MARKUP_CONTAINERS]
    .map((t) => `<${t}>`)
    .join(', ')

  /** `{{ texts.<key> }}`, as `texts.<key>` would be written in its place. */
  const referenceExample = (node: CompositionReferenceNode) =>
    `{{ ${TEXTS}.${node.key} }}`

  /**
   * An element's content with a text of the paragraph: the text alone,
   * whitespace aside, so editors edit the element. Anything beside it is an
   * error.
   */
  function wholeContent(
    nodes: CompositionNode[],
    label: string,
  ): CompositionNode[] {
    const references = nodes.filter(
      (n): n is CompositionReferenceNode => n.kind === 'reference',
    )
    const first = references[0]
    if (!first) return nodes
    const others = nodes.filter(
      (n) => n.kind !== 'reference' && (n.kind !== 'text' || n.text.trim()),
    )
    if (references.length === 1 && !others.length) return [first]
    messages.error(
      `${label}: ${referenceExample(first)} is the whole content of its element, which editors then edit: put what's beside it in elements of its own (<span>{{ ${TEXTS}.${first.key} }}</span>).`,
      referencePositions.get(first),
    )
    return others
  }

  /**
   * Texts of the paragraph directly in a slot or at the top level: refused.
   * The message suggests an element the place takes (`<span>` where only
   * phrasing content goes), and the text prop a slot replaces.
   */
  function refuseDirect(
    nodes: CompositionNode[],
    where: string,
    fix: { wrapper: 'p' | 'span'; prop?: { name: string; on: string } } = {
      wrapper: 'p',
    },
  ): CompositionNode[] {
    return nodes.filter((node) => {
      if (node.kind !== 'reference') return true
      const reference = referenceExample(node)
      const prop = fix.prop
        ? ` For a text alone: :${fix.prop.name}="${TEXTS}.${node.key}" on ${fix.prop.on} instead of the slot.`
        : ''
      messages.error(
        `${reference} ${where}: a text goes inside an element of its own (<${fix.wrapper}>${reference}</${fix.wrapper}>), which editors then edit.${prop}`,
        referencePositions.get(node),
      )
      return false
    })
  }

  /** An attribute's range, with the whitespace before it: it leaves the source. */
  function removeAttribute(node: AttributeNode | DirectiveNode) {
    let start = node.loc.start.offset
    while (start > 0 && /\s/.test(source[start - 1]!)) start--
    removals.push({ start, end: node.loc.end.offset })
  }

  /**
   * The attributes of an element, bindings resolved. Directives are refused,
   * but `v-html` with a markup text on an HTML element (`element`), which
   * convertElement checks.
   */
  function readAttributes(el: ElementNode, element = false): Attr[] {
    const attrs: Attr[] = []
    for (const prop of el.props) {
      if (!isDirective(prop)) {
        attrs.push({
          name: prop.name,
          value: prop.value?.content ?? '',
          bound: false,
          bare: !prop.value,
          at: prop.loc.start,
          node: prop,
        })
        continue
      }
      if (prop.name === 'html') {
        const html = readHtml(el, prop, element)
        if (html) attrs.push(html)
        continue
      }
      if (prop.name !== 'bind') {
        messages.error(
          refusals.directives[prop.name] ??
            `${prop.rawName} isn't allowed: nothing runs in a composition.`,
          prop.loc.start,
        )
        continue
      }
      const arg = prop.arg
      if (!arg || arg.type !== NodeTypes.SIMPLE_EXPRESSION) {
        messages.error(
          'v-bind="…" isn\'t allowed: write every attribute name out.',
          prop.loc.start,
        )
        continue
      }
      if (!arg.isStatic) {
        messages.error(
          `${prop.rawName}: dynamic names aren't allowed, write every attribute name out.`,
          prop.loc.start,
        )
        continue
      }
      if (prop.modifiers.length) {
        messages.error(`${prop.rawName}: no modifiers.`, prop.loc.start)
        continue
      }
      if (arg.content === 'class') {
        messages.error(
          ":class isn't allowed: a plain class, and :nth-child() or a mechanic's data-state in CSS.",
          prop.loc.start,
        )
        continue
      }
      const exp = prop.exp
      const code = exp && 'content' in exp ? exp.content : ''
      const reference = readTextReference(
        code,
        exp?.loc.start ?? prop.loc.start,
        `<${el.tag}> ${prop.rawName}`,
        messages,
      )
      if (reference === false) continue
      if (reference !== null) {
        attrs.push({
          name: arg.content,
          value: undefined,
          reference,
          bound: true,
          bare: false,
          at: prop.loc.start,
          node: prop,
        })
        continue
      }
      const resolved = resolveBinding(
        code,
        exp?.loc.start ?? prop.loc.start,
        `<${el.tag}> ${prop.rawName}`,
        constants,
        messages,
      )
      if (!resolved) continue
      attrs.push({
        name: arg.content,
        value: resolved.value,
        bound: true,
        bare: false,
        at: prop.loc.start,
        node: prop,
      })
    }
    return attrs
  }

  /**
   * `v-html="texts.<key>"`: a markup text of the paragraph, HTML in the format
   * of its field of texts. Anything else in v-html is refused, and v-html on a
   * placed paragraph or a component.
   */
  function readHtml(
    el: ElementNode,
    prop: DirectiveNode,
    element: boolean,
  ): Attr | null {
    const example = `<div v-html="${TEXTS}.intro" />`
    if (!element) {
      messages.error(
        `<${el.tag}> ${prop.rawName}: a markup text goes on a container element (${markupContainers}): ${example}.`,
        prop.loc.start,
      )
      return null
    }
    const exp = prop.exp
    const code = exp && 'content' in exp ? exp.content : ''
    const at = exp?.loc.start ?? prop.loc.start
    const reference = readTextReference(
      code,
      at,
      `<${el.tag}> ${prop.rawName}`,
      messages,
    )
    if (reference === false) return null
    if (reference === null || prop.arg || prop.modifiers.length) {
      messages.error(
        `<${el.tag}> ${prop.rawName}: v-html only takes a markup text of the paragraph (${example}), whose HTML editors edit. Write any other markup itself.`,
        prop.loc.start,
      )
      return null
    }
    return {
      name: 'v-html',
      value: undefined,
      reference,
      html: true,
      bound: true,
      bare: false,
      at: prop.loc.start,
      node: prop,
    }
  }

  /** An attribute's value as a string; null to leave it out. */
  function stringValue(attr: Attr, label: string): string | null {
    const { value } = attr
    if (typeof value === 'string') return value
    if (typeof value === 'number') return String(value)
    if (value === true) return ''
    if (value === false || value === null || value === undefined) return null
    messages.error(
      `${label} ${attr.name}: needs a string, not an object.`,
      attr.at,
    )
    return null
  }

  /**
   * `class`, `id` and `style`, which elements, components and paragraphs share.
   * True if the attribute was one of them.
   */
  function readCommon(
    attr: Attr,
    target: { class?: string; id?: string; style?: CompositionStyle },
    label: string,
    allowStyle = true,
  ): boolean {
    if (
      attr.reference !== undefined &&
      (attr.name === 'class' || attr.name === 'id' || attr.name === 'style')
    ) {
      messages.error(
        `${label} ${attr.name}: a text of the paragraph is words, not structure.`,
        attr.at,
      )
      return true
    }
    if (attr.name === 'class') {
      const value = stringValue(attr, label) ?? ''
      const classes = value.split(/\s+/).filter(Boolean)
      const invalid = classes.filter((c) => !CLASS_PATTERN.test(c))
      if (invalid.length) {
        messages.error(
          `${label} class: ${invalid.map((c) => `"${c}"`).join(', ')} isn't a class name that works without an escape.`,
          attr.at,
        )
      }
      const valid = classes.filter((c) => CLASS_PATTERN.test(c))
      if (valid.length) target.class = valid.join(' ')
      return true
    }
    if (attr.name === 'id') {
      const value = stringValue(attr, label) ?? ''
      if (!ID_PATTERN.test(value)) {
        messages.error(
          `${label} id "${value}": letters, digits, - and _, starting with a letter.`,
          attr.at,
        )
      } else if (isReservedId(value, context.reservedIds)) {
        // Stored as written: the renderer leaves the id out.
        messages.warn(
          `${label} id "${value}" is taken by the site or the editor, so it's left out: choose another one.`,
          attr.at,
        )
        target.id = value
      } else if (usedIds.has(value)) {
        messages.error(
          `${label} id "${value}" is used twice in this composition.`,
          attr.at,
        )
      } else {
        usedIds.add(value)
        target.id = value
      }
      return true
    }
    if (attr.name === 'style') {
      if (!allowStyle) {
        messages.error(
          `${label} takes no style: style its root through its class.`,
          attr.at,
        )
        return true
      }
      const style = readStyle(attr, label)
      if (style.length) target.style = style
      return true
    }
    return false
  }

  /** `style="…"`, or `:style` with an object of constants. */
  function readStyle(attr: Attr, label: string): CompositionStyle {
    if (!attr.bound) {
      return parseStyleAttribute(
        String(attr.value),
        attr.at,
        context.tokens,
        messages,
        `${label} style`,
      )
    }
    if (!isPlainObject(attr.value)) {
      messages.error(
        `${label} :style: an object of constants ({ '--i': 3 }).`,
        attr.at,
      )
      return []
    }
    const pairs: CompositionStyle = []
    for (const [key, value] of Object.entries(attr.value)) {
      if (typeof value !== 'string' && typeof value !== 'number') {
        messages.error(`${label} :style ${key}: a string or a number.`, attr.at)
        continue
      }
      pairs.push(
        ...parseStyleAttribute(
          `${kebab(key)}: ${String(value)}`,
          attr.at,
          context.tokens,
          messages,
          `${label} :style ${key}`,
          true,
        ),
      )
    }
    return pairs
  }

  function convertNodes(
    nodes: TemplateChildNode[],
    scope: Scope,
  ): CompositionNode[] {
    const result: CompositionNode[] = []
    for (const node of nodes) {
      if (node.type === NodeTypes.TEXT) {
        result.push({ kind: 'text', text: node.content })
        continue
      }
      if (node.type === NodeTypes.INTERPOLATION) {
        const key = interpolationReference(node)
        if (key === false) continue
        if (key !== null) {
          if (useTextKey(key, node.loc.start)) {
            const reference: CompositionReferenceNode = {
              kind: 'reference',
              key,
            }
            referencePositions.set(reference, node.loc.start)
            result.push(reference)
          }
          continue
        }
        const text = interpolation(node)
        if (text !== null) result.push({ kind: 'text', text })
        continue
      }
      if (!isElement(node)) continue
      const converted = convertTag(node, scope)
      if (converted) {
        lines.set(converted, node.loc.start.line)
        result.push(converted)
      }
    }
    return result
  }

  /** `{{ texts.<key> }}`: the key; null for another binding, false after an error. */
  function interpolationReference(
    node: InterpolationNode,
  ): string | null | false {
    const content = node.content
    const code = 'content' in content ? content.content : ''
    return readTextReference(code, content.loc.start, '{{ }}', messages)
  }

  /** `{{ name }}`: the text of a constant. */
  function interpolation(node: InterpolationNode): string | null {
    const content = node.content
    const code = 'content' in content ? content.content : ''
    const resolved = resolveBinding(
      code,
      content.loc.start,
      '{{ }}',
      constants,
      messages,
    )
    if (!resolved) return null
    if (
      typeof resolved.value !== 'string' &&
      typeof resolved.value !== 'number'
    ) {
      messages.error(
        '{{ }} names a string or a number: a constant, or a member of one.',
        node.loc.start,
      )
      return null
    }
    return String(resolved.value)
  }

  function convertTag(el: ElementNode, scope: Scope): CompositionNode | null {
    const tag = el.tag
    if (tag === 'template') {
      messages.error(
        '<template> only wraps a slot (<template #trigger>) directly inside a component, or the whole markup.',
        el.loc.start,
      )
      return null
    }
    if (tag === 'script' || tag === 'style') {
      messages.error(`<${tag}> only goes at the top level.`, el.loc.start)
      return null
    }
    const paragraph = context.paragraphs[tag]
    if (paragraph) return convertParagraph(el, paragraph.bundle, scope)
    if (/^Paragraph[A-Z]/.test(tag)) {
      messages.error(
        `<${tag}> isn't a paragraph type a composition can place. ${paragraphTags.length ? `Paragraphs: ${paragraphTags.map((t) => `<${t}>`).join(', ')}.` : 'There are none.'}`,
        el.loc.start,
      )
      return null
    }
    if (/^[A-Z]/.test(tag)) {
      const definition = context.components[tag]
      if (definition) return convertComponent(el, definition, scope)
      messages.error(
        `<${tag}> isn't a component. ${componentTags.length ? `Components: ${componentTags.map((t) => `<${t}>`).join(', ')}.` : 'There are no components yet.'}`,
        el.loc.start,
      )
      return null
    }
    return convertElement(el, scope)
  }

  function convertElement(
    el: ElementNode,
    scope: Scope,
  ): CompositionElementNode | null {
    const tag = el.tag
    const own = ALLOWED_ELEMENTS[tag]
    if (!own) {
      messages.error(
        refusals.elements[tag] ??
          `<${tag}> isn't allowed. HTML elements: ${Object.keys(ALLOWED_ELEMENTS).join(', ')}.`,
        el.loc.start,
      )
      return null
    }
    if (scope.mode === 'trigger' && !PHRASING_ELEMENTS.has(tag)) {
      messages.error(`<${tag}> in a trigger: ${TRIGGER}`, el.loc.start)
      return null
    }
    const label = `<${tag}>`
    const allowed = new Set([...GLOBAL_ATTRIBUTES, ...own])
    const node: CompositionElementNode = { kind: 'element', tag, children: [] }
    const attrs: Record<string, string> = {}
    let markup: Attr | undefined
    for (const attr of readAttributes(el, true)) {
      if (attr.html) {
        markup = attr
        continue
      }
      if (readCommon(attr, node, label)) continue
      if (attr.reference !== undefined) {
        if (!TEXT_ATTRIBUTES.includes(attr.name)) {
          messages.error(
            `${label} ${attr.name}: only ${TEXT_ATTRIBUTES.join(' and ')} take a text of the paragraph; the other attributes are structure.`,
            attr.at,
          )
        } else if (useTextKey(attr.reference, attr.at)) {
          node.texts = { ...node.texts, [attr.name]: attr.reference }
        }
        continue
      }
      if (tag === 'a' && attr.name === 'target') {
        messages.error(
          '<a> takes no target: it only jumps to an anchor on the page.',
          attr.at,
        )
        continue
      }
      if (!allowed.has(attr.name)) {
        messages.error(
          refusals.attributes[attr.name] ??
            `${label} doesn't take "${attr.name}". It takes: ${['class', 'id', 'style', ...allowed].join(', ')}.`,
          attr.at,
        )
        continue
      }
      const value = stringValue(attr, label)
      if (value === null) continue
      if (attr.name === 'href' && !FRAGMENT_PATTERN.test(value)) {
        messages.error(
          `<a href="${value}">: <a> is only for anchors on the page (href="#programm"). Every other link, to this site or another, is a <ParagraphLink>.`,
          attr.at,
        )
        continue
      }
      attrs[attr.name] = value
    }
    if (Object.keys(attrs).length) node.attrs = attrs
    if (markup?.reference !== undefined) {
      node.children = markupContent(el, markup.reference, markup.at, scope)
      return node
    }
    const childScope: Scope = MARKUP_REFUSING_ELEMENTS.has(tag)
      ? { ...scope, markupRefusedBy: scope.markupRefusedBy ?? tag }
      : scope
    node.children = wholeContent(convertNodes(el.children, childScope), label)
    return node
  }

  /**
   * The content of an element with a markup text: the text alone. The element
   * must be a container, outside the elements that refuse one, and have no
   * other content.
   */
  function markupContent(
    el: ElementNode,
    key: string,
    at: SourcePosition,
    scope: Scope,
  ): CompositionNode[] {
    const label = `<${el.tag} v-html="${TEXTS}.${key}">`
    if (!MARKUP_CONTAINERS.has(el.tag)) {
      messages.error(
        `${label}: a markup text goes on a container element (${markupContainers}): its HTML has paragraphs and lists, which <${el.tag}> can't hold.`,
        at,
      )
      return []
    }
    if (scope.markupRefusedBy) {
      messages.error(
        `${label} inside <${scope.markupRefusedBy}>: <${scope.markupRefusedBy}> can't hold a container, put it beside it.`,
        at,
      )
      return []
    }
    const content = el.children.find(
      (c) => !(c.type === NodeTypes.TEXT && !c.content.trim()),
    )
    if (content) {
      messages.error(
        `${label}: the markup text is the whole content of its element, which editors then edit: put what's beside it in elements of its own.`,
        content.loc.start,
      )
      return []
    }
    return useTextKey(key, at, 'markup') ? [{ kind: 'markup', key }] : []
  }

  function convertParagraph(
    el: ElementNode,
    bundle: string,
    scope: Scope,
  ): CompositionChildNode | null {
    const tag = el.tag
    const label = `<${tag}>`
    const definition = context.paragraphs[tag]!
    if (
      scope.mode === 'trigger' &&
      (definition.rootTag === 'a' || definition.rootTag === 'button')
    ) {
      messages.error(`${label} in a trigger: ${TRIGGER}`, el.loc.start)
      return null
    }

    const node: Omit<CompositionChildNode, 'key'> & { key?: string } = {
      kind: 'child',
      bundle,
    }
    const fields: Record<string, string> = {}
    for (const attr of readAttributes(el)) {
      if (readCommon(attr, node, label, false)) continue
      if (attr.reference !== undefined) {
        messages.error(
          `${label} ${attr.name}: a paragraph's values are its own fields, not texts of the composition.`,
          attr.at,
        )
        continue
      }
      if (attr.name === 'key') {
        const value = stringValue(attr, label) ?? ''
        if (!ID_PATTERN.test(value)) {
          messages.error(
            `${label} key "${value}": letters, digits, - and _, starting with a letter.`,
            attr.at,
          )
        } else if (usedKeys.has(value)) {
          messages.error(
            `${label} key "${value}" is used twice: each paragraph has its own.`,
            attr.at,
          )
        } else {
          usedKeys.add(value)
          node.key = value
        }
        continue
      }
      if (attr.name === 'image-style') {
        const imageStyle = readImageStyle(attr, label)
        if (imageStyle) node.imageStyle = imageStyle
        continue
      }
      // A field value: the tool sets it on the paragraph, and it leaves the
      // stored source.
      const value = stringValue(attr, label)
      if (value !== null) fields[attr.name] = value
      removeAttribute(attr.node)
    }
    if (!node.key) {
      if (!el.props.some((p) => !isDirective(p) && p.name === 'key')) {
        messages.error(
          `${label} needs a key: its identity, which stays when the composition changes (key="hero-image").`,
          el.loc.start,
        )
      }
      return null
    }

    // The text between the tags: a link's label.
    let text: string | undefined
    const content = el.children.filter(
      (c) => !(c.type === NodeTypes.TEXT && !c.content.trim()),
    )
    if (content.length) {
      if (!definition.textField) {
        messages.error(
          `${label} takes no content: its fields are attributes.`,
          content[0]!.loc.start,
        )
      } else if (
        content.some(
          (c) =>
            c.type !== NodeTypes.TEXT && c.type !== NodeTypes.INTERPOLATION,
        )
      ) {
        messages.error(
          `${label}: the text between the tags is plain text, no elements.`,
          content[0]!.loc.start,
        )
      } else if (
        content.some(
          (c) =>
            c.type === NodeTypes.INTERPOLATION &&
            interpolationReference(c) !== null,
        )
      ) {
        messages.error(
          `${label}: the text between its tags is the paragraph's own field, written there, not a text of the composition.`,
          content[0]!.loc.start,
        )
      } else {
        const parts = el.children.map((c) =>
          c.type === NodeTypes.TEXT
            ? c.content
            : c.type === NodeTypes.INTERPOLATION
              ? (interpolation(c) ?? '')
              : '',
        )
        text = parts.join('').replace(/\s+/g, ' ').trim()
        // Everything between the tags leaves the stored source.
        removals.push({
          start: el.children[0]!.loc.start.offset,
          end: el.children[el.children.length - 1]!.loc.end.offset,
        })
      }
    }

    children.push({
      key: node.key,
      bundle,
      fields,
      ...(text !== undefined ? { text } : {}),
    })
    return node as CompositionChildNode
  }

  /**
   * `:image-style`: the image's share of the composition's width per
   * breakpoint, the crop the site loads, and whether it loads first.
   */
  function readImageStyle(
    attr: Attr,
    label: string,
  ): CompositionImageStyle | null {
    const where = `${label} :image-style`
    if (!attr.bound || !isPlainObject(attr.value)) {
      messages.error(
        `${where}: an object, inline or a constant (:image-style="{ ratio: '4/3' }").`,
        attr.at,
      )
      return null
    }
    const result: CompositionImageStyle = {}
    const share = /^(?:\d+(?:\.\d+)?%|\d+(?:\.\d+)?(?:px|rem))$/
    for (const [key, value] of Object.entries(attr.value)) {
      if (key === 'width') {
        if (typeof value === 'string') {
          if (share.test(value)) result.width = value
          else
            messages.error(
              `${where} width "${value}": a percentage (50%) or a length.`,
              attr.at,
            )
        } else if (isPlainObject(value)) {
          const widths: Record<string, string> = {}
          for (const [breakpoint, width] of Object.entries(value)) {
            if (typeof width !== 'string' || !share.test(width)) {
              messages.error(
                `${where} width.${breakpoint}: a percentage (50%) or a length.`,
                attr.at,
              )
              continue
            }
            if (
              breakpoint !== 'base' &&
              !context.breakpoints.includes(breakpoint)
            ) {
              // Stored as written: the renderer leaves the width out, and
              // uses it again once the site has the breakpoint.
              messages.warn(
                context.breakpoints.length
                  ? `${where} width.${breakpoint}: the site has no breakpoint "${breakpoint}" (any more), so the page leaves it out. Breakpoints: base, ${context.breakpoints.join(', ')}.`
                  : `${where} width.${breakpoint}: the site has no breakpoints, so the page leaves it out: only base applies.`,
                attr.at,
              )
            }
            widths[breakpoint] = width
          }
          result.width = widths
        } else {
          messages.error(
            `${where} width: one value, or one per breakpoint ({ base: '100%', md: '50%' }).`,
            attr.at,
          )
        }
      } else if (key === 'ratio') {
        const match =
          typeof value === 'string'
            ? /^\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*$/.exec(value)
            : null
        if (match && Number(match[1]) > 0 && Number(match[2]) > 0) {
          result.ratio = `${match[1]}/${match[2]}`
        } else {
          messages.error(
            `${where} ratio: one value, width over height ('4/3').`,
            attr.at,
          )
        }
      } else if (key === 'priority') {
        if (typeof value === 'boolean') result.priority = value
        else messages.error(`${where} priority: true or false.`, attr.at)
      } else {
        messages.error(
          `${where} has no "${key}": width, ratio and priority.`,
          attr.at,
        )
      }
    }
    return result
  }

  /**
   * A prop's value, checked against its definition. Undefined after an error.
   * `lenient`: an enum value not in the list is stored with a warning (the
   * renderer leaves it out), so a composition that names an icon the site has
   * since removed can still be edited.
   */
  function propValue(
    attr: Attr,
    prop: CompositionComponentProp,
    label: string,
    lenient = false,
  ): string | number | boolean | undefined {
    const value = attr.value
    const where = `${label} ${attr.name}`
    switch (prop.type) {
      case 'boolean':
        if (!attr.bound && (attr.bare || value === '')) return true
        if (typeof value === 'boolean') return value
        messages.error(
          `${where}: a boolean prop is written bare (<Slides loop>).`,
          attr.at,
        )
        return undefined
      case 'number': {
        const number =
          typeof value === 'number'
            ? value
            : typeof value === 'string' && value.trim()
              ? Number(value)
              : NaN
        if (!Number.isFinite(number)) {
          messages.error(`${where}: a number.`, attr.at)
          return undefined
        }
        if (
          (prop.min !== undefined && number < prop.min) ||
          (prop.max !== undefined && number > prop.max)
        ) {
          messages.error(
            `${where}: between ${prop.min ?? '-∞'} and ${prop.max ?? '∞'}.`,
            attr.at,
          )
          return undefined
        }
        return number
      }
      case 'time':
        if (
          typeof value === 'string' &&
          /^(?:\d+(?:\.\d+)?|\.\d+)(?:ms|s)$/.test(value)
        ) {
          return value
        }
        messages.error(`${where}: a CSS time ("2s", "800ms").`, attr.at)
        return undefined
      case 'datetime': {
        const fields = typeof value === 'string' ? parseDateTime(value) : null
        if (!fields) {
          messages.error(
            typeof value === 'string' && looksLikeDateTime(value)
              ? `${where}: there's no ${value}.`
              : `${where}: a date and time ("2027-06-11T10:00"), or a date ("2027-06-11").`,
            attr.at,
          )
          return undefined
        }
        // The agent doesn't know today's date: it says so, and when that's
        // right, or it would move the year after the event.
        if (prop.future && isPast(fields, Date.now())) {
          const today = new Date().toISOString().slice(0, 10)
          messages.warn(
            `${where}: ${value} has passed (today is ${today}), so it shows its end: right if the event is over, otherwise check the year.`,
            attr.at,
          )
        }
        return value as string
      }
      case 'enum': {
        if (typeof value === 'string' && prop.values.includes(value)) {
          return value
        }
        // A long list (a site's icons) is in the guide, not in the message.
        const values =
          prop.values.length > 20
            ? `one of the ${prop.values.length} values the guide lists`
            : `one of ${prop.values.join(', ')}`
        if (lenient && typeof value === 'string' && value) {
          const outcome =
            'required' in prop && prop.required
              ? `so ${label} shows nothing`
              : 'so it takes its default'
          messages.warn(
            `${where}: "${value}" isn't one of its values (any more), ${outcome}. It's ${values}.`,
            attr.at,
          )
          return value
        }
        messages.error(`${where}: ${values}.`, attr.at)
        return undefined
      }
      case 'string':
      case 'text':
        if (typeof value === 'string') return value
        if (typeof value === 'number') return String(value)
        messages.error(`${where}: a string.`, attr.at)
        return undefined
    }
  }

  function convertComponent(
    el: ElementNode,
    definition: CompositionComponentDefinition,
    scope: Scope,
  ): CompositionComponentNode | null {
    const name = el.tag
    const label = `<${name}>`
    if (definition.parent && scope.parent !== definition.parent) {
      messages.error(
        `${label} only goes directly inside <${definition.parent}>.`,
        el.loc.start,
      )
      return null
    }
    if (definition.inside) {
      const at = scope.ancestors.lastIndexOf(definition.inside)
      if (at === -1) {
        messages.error(
          `${label} only goes inside <${definition.inside}>.`,
          el.loc.start,
        )
        return null
      }
      if (scope.ancestors.slice(at + 1).includes(name)) {
        messages.error(
          `${label} doesn't go inside another ${label}.`,
          el.loc.start,
        )
        return null
      }
    }
    const slots = definition.slots ?? {}
    if (scope.mode === 'trigger' && !fitsInTrigger(definition)) {
      messages.error(`${label} in a trigger: ${TRIGGER}`, el.loc.start)
      return null
    }
    if (containerTags.has(name) && !writesItems(el.children, name)) {
      const items = componentTags
        .filter((tag) => context.components[tag]!.inside === name)
        .map((tag) => `<${tag}>`)
        .join(', ')
      messages.error(
        `${label} needs at least one ${items} inside.`,
        el.loc.start,
      )
      return null
    }

    const node: CompositionComponentNode = {
      kind: 'component',
      name,
      props: {},
      slots: {},
    }
    for (const attr of readAttributes(el)) {
      if (readCommon(attr, node, label)) continue
      const propName = camelize(attr.name)
      const prop = definition.props[propName]
      if (!prop) {
        // Left out: nothing but this prop is lost.
        const names = Object.keys(definition.props)
        messages.warn(
          `${label} has no prop "${attr.name}", so it's left out. ${names.length ? `Props: ${names.join(', ')}.` : 'It takes none.'}`,
          attr.at,
        )
        continue
      }
      if (attr.reference !== undefined) {
        if (prop.type !== 'text') {
          const textProps = Object.entries(definition.props)
            .filter(([, p]) => p.type === 'text')
            .map(([n]) => n)
          messages.error(
            `${label} ${attr.name}: only a text prop takes a text of the paragraph${textProps.length ? ` (${textProps.join(', ')})` : `, and ${label} has none`}.`,
            attr.at,
          )
        } else if (useTextKey(attr.reference, attr.at)) {
          node.texts = { ...node.texts, [propName]: attr.reference }
        }
        continue
      }
      // An unknown value can be stored where the renderer leaves out no
      // content: a prop with a default, or a component without slots (an
      // icon). Without its required prop, the renderer drops the component,
      // with what's in its slots.
      const lenient =
        !('required' in prop && prop.required) ||
        !Object.keys(definition.slots ?? {}).length
      const value = propValue(attr, prop, label, lenient)
      if (value !== undefined) node.props[propName] = value
    }

    // The slots: <template #name> for the named ones, the rest is `default`.
    const named = new Map<string, ElementNode>()
    const rest: TemplateChildNode[] = []
    for (const child of el.children) {
      if (!isElement(child) || child.tag !== 'template') {
        rest.push(child)
        continue
      }
      const slot = child.props.find(
        (p): p is DirectiveNode => isDirective(p) && p.name === 'slot',
      )
      const slotName =
        slot?.arg && slot.arg.type === NodeTypes.SIMPLE_EXPRESSION
          ? slot.arg.content
          : 'default'
      if (!slot) {
        messages.error(
          `<template> inside ${label} names a slot: <template #name>.`,
          child.loc.start,
        )
      } else if (child.props.length > 1 || slot.exp) {
        messages.error(
          `<template #${slotName}> takes nothing but its slot name.`,
          child.loc.start,
        )
      } else if (!slots[slotName]) {
        const names = Object.keys(slots)
        messages.error(
          `${label} has no slot "${slotName}". ${names.length ? `Slots: ${names.join(', ')}.` : 'It takes no content.'}`,
          child.loc.start,
        )
      } else if (named.has(slotName)) {
        messages.error(
          `<template #${slotName}> is there twice.`,
          child.loc.start,
        )
      } else {
        named.set(slotName, child)
      }
    }

    const restContent = rest.filter(
      (c) => !(c.type === NodeTypes.TEXT && !c.content.trim()),
    )
    if (restContent.length) {
      if (!slots.default) {
        messages.error(
          `${label} takes nothing between its tags${Object.keys(slots).length ? `, only <template #${Object.keys(slots)[0]}>` : ''}.`,
          restContent[0]!.loc.start,
        )
      } else if (named.has('default')) {
        messages.error(
          `${label}: its content is either in <template #default> or between its tags.`,
          restContent[0]!.loc.start,
        )
      }
    }

    // Exactly one of a prop and the slot that replaces it.
    for (const [slotName, slot] of Object.entries(slots)) {
      if (!slot.replaces) continue
      const hasProp =
        node.props[slot.replaces] !== undefined ||
        node.texts?.[slot.replaces] !== undefined
      const hasSlot = named.has(slotName)
      if (hasProp && hasSlot) {
        messages.error(
          `${label}: either ${slot.replaces} or <template #${slotName}>, not both.`,
          el.loc.start,
        )
      } else if (!hasProp && !hasSlot) {
        messages.error(
          `${label} needs a ${slot.replaces}, or a <template #${slotName}>.`,
          el.loc.start,
        )
      }
    }
    for (const [propName, prop] of Object.entries(definition.props)) {
      if (
        'required' in prop &&
        prop.required &&
        node.props[propName] === undefined &&
        node.texts?.[propName] === undefined
      ) {
        messages.error(`${label} needs ${propName}.`, el.loc.start)
      }
    }

    const convertSlot = (slotName: string, nodes: TemplateChildNode[]) => {
      const mode =
        slots[slotName]!.content === 'trigger' ? 'trigger' : scope.mode
      if (slotName === 'default' && definition.children) {
        for (const child of nodes) {
          if (child.type === NodeTypes.TEXT && !child.content.trim()) continue
          if (!isElement(child) || !definition.children.includes(child.tag)) {
            messages.error(
              `${label} takes only ${definition.children.map((c) => `<${c}>`).join(', ')} directly inside.`,
              child.loc.start,
            )
          }
        }
      }
      const converted = refuseDirect(
        convertNodes(nodes, {
          mode,
          parent: name,
          ancestors: [...scope.ancestors, name],
          markupRefusedBy: scope.markupRefusedBy,
        }),
        slotName === 'default'
          ? `directly between the tags of ${label}`
          : `directly in <template #${slotName}> of ${label}`,
        {
          wrapper:
            mode === 'trigger' || PHRASING_ELEMENTS.has(definition.root)
              ? 'span'
              : 'p',
          prop: slots[slotName]!.replaces
            ? { name: slots[slotName]!.replaces!, on: label }
            : undefined,
        },
      )
      // Between a mechanic's items (the <Tab>s of <Tabs>), only the items:
      // whitespace there is nothing. In a named slot (an icon beside a text)
      // it's a space.
      node.slots[slotName] =
        slotName === 'default' && definition.children
          ? converted.filter((n) => n.kind !== 'text' || n.text.trim())
          : converted
    }
    for (const [slotName, template] of named) {
      convertSlot(slotName, template.children)
      if (
        slots[slotName]!.paragraphs === false &&
        nodesInOrder(node.slots[slotName] ?? []).some((n) => n.kind === 'child')
      ) {
        messages.error(
          `${label}: <template #${slotName}> isn't shown while editing, so a paragraph in it couldn't be edited. Text only.`,
          template.loc.start,
        )
      }
      const requires = slots[slotName]!.requires
      if (!requires || node.props[requires] === true) continue
      // Stored as written, left out by the renderer: nothing in it may be
      // content that then never shows.
      if (
        nodesInOrder(node.slots[slotName] ?? []).some((n) => n.kind === 'child')
      ) {
        messages.error(
          `${label}: <template #${slotName}> only shows with ${requires}, so a paragraph in it would never show.`,
          template.loc.start,
        )
      } else {
        messages.warn(
          `${label}: <template #${slotName}> only shows with ${requires} (the site's controls show the site's icon), so it's left out.`,
          template.loc.start,
        )
      }
    }
    if (slots.default && !named.has('default') && restContent.length) {
      convertSlot('default', rest)
    }
    return node
  }

  const tree = refuseDirect(
    convertNodes(markup, { mode: 'flow', ancestors: [] }),
    'at the top level',
  )
  return {
    tree,
    children,
    texts: Object.fromEntries(texts),
    removals,
    lines,
  }
}
