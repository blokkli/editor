// Whether the browser's HTML parser keeps the composition's structure. The
// server-rendered page goes through the parser, the SPA and the editor build
// the DOM directly: what the parser moves (an image's <div> in a <p>, an <a>
// in an <a>, a <tr> without <tbody>) makes Vue's hydration rebuild the nodes,
// and the layout jumps. Parsed into a document without a window, which runs
// nothing.

import { parseHtmlDocument } from '#blokkli/editor/helpers/html'
import {
  nodesInOrder,
  type CompositionChildNode,
  type CompositionMessage,
  type CompositionNode,
  type CompositionTagNode,
} from '../shared/format'
import type { CompositionComponentDefinition } from '../types'

/** A placed paragraph's root element, as HTML, and its tag. */
export type ParagraphMarkup = { html: string; tag: string }

const MARKER = 'data-bkc-n'
/** The `<button>` a trigger slot renders in: not the agent's, not numbered. */
const SLOT_MARKER = 'data-bkc-slot'
const VOID_ELEMENTS = new Set(['br', 'hr'])

type Numbered = CompositionTagNode

/** A text of the paragraph, in the HTML: words, whatever they are. */
const REFERENCE_TEXT = 'text'

function escapeText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;')
}

function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

type Components = Record<string, CompositionComponentDefinition>

/** Whether a component's slot renders inside a `<button>` (a trigger). */
function isTrigger(
  components: Components,
  node: Extract<CompositionNode, { kind: 'component' }>,
  slot: string,
): boolean {
  return components[node.name]?.slots?.[slot]?.content === 'trigger'
}

/**
 * The composition's HTML, every node numbered by its place in document order.
 * A component renders as its root element, with its trigger slots inside a
 * `<button>`.
 */
function writeHtml(
  nodes: CompositionNode[],
  index: Map<Numbered, number>,
  paragraph: (node: CompositionChildNode) => ParagraphMarkup,
  components: Components,
): string {
  const write = (children: CompositionNode[]) =>
    writeHtml(children, index, paragraph, components)
  return nodes
    .map((node) => {
      if (node.kind === 'text') return escapeText(node.text)
      // A markup text: its HTML is the backend's, in a container that holds
      // flow content; a text stands in for it.
      if (node.kind === 'reference' || node.kind === 'markup') {
        return REFERENCE_TEXT
      }
      const n = index.get(node)
      if (node.kind === 'child') {
        // The marker goes on the root element of the paragraph's markup.
        return paragraph(node).html.replace(
          /^(\s*<[a-z][\w-]*)/i,
          `$1 ${MARKER}="${n}"`,
        )
      }
      if (node.kind === 'component') {
        const root = components[node.name]?.root ?? 'div'
        const slots = Object.entries(node.slots)
          .map(([name, slot]) =>
            isTrigger(components, node, name)
              ? `<button ${SLOT_MARKER}="${name}">${write(slot)}</button>`
              : write(slot),
          )
          .join('')
        return `<${root} ${MARKER}="${n}">${slots}</${root}>`
      }
      const open = `<${node.tag} ${MARKER}="${n}">`
      return VOID_ELEMENTS.has(node.tag)
        ? open
        : `${open}${write(node.children)}</${node.tag}>`
    })
    .join('')
}

/** The nodes inside a node, all of its slots for a component. */
function childrenOf(node: Numbered | null, tree: CompositionNode[]) {
  if (node === null) return tree
  if (node.kind === 'element') return node.children
  if (node.kind === 'component') return Object.values(node.slots).flat()
  return []
}

/**
 * What a node holds directly, as the HTML has it: a component's trigger slots
 * are inside their `<button>`, and are compared there.
 */
function directChildren(node: Numbered, components: Components) {
  if (node.kind !== 'component') return childrenOf(node, [])
  return Object.entries(node.slots)
    .filter(([name]) => !isTrigger(components, node, name))
    .flatMap(([, slot]) => slot)
}

/** The text runs of nodes, with a space for each node between them. */
function textOf(nodes: CompositionNode[]): string {
  return normalize(
    nodes
      .map((c) =>
        c.kind === 'text'
          ? c.text
          : c.kind === 'reference' || c.kind === 'markup'
            ? REFERENCE_TEXT
            : ' ',
      )
      .join(''),
  )
}

/** The text an element holds directly, with a space for each element. */
function domTextOf(el: Element): string {
  return normalize(
    [...el.childNodes]
      .map((c) => (c.nodeType === 3 ? (c.textContent ?? '') : ' '))
      .join(''),
  )
}

/**
 * Checks the composition's structure against the browser's HTML parser: every
 * element, placed paragraph and component must end up where the tree has it,
 * once, with nothing added between, and its text where it was. A placed
 * paragraph's own markup isn't compared, only its root's place.
 */
export function checkNesting(
  tree: CompositionNode[],
  lines: number[],
  paragraph: (node: CompositionChildNode) => ParagraphMarkup,
  components: Components,
): CompositionMessage[] {
  const ordered = nodesInOrder(tree)
  const index = new Map<Numbered, number>(ordered.map((node, i) => [node, i]))

  // The expected parent of each node: null for the composition itself.
  const parentOf = new Map<number, number | null>()
  const visit = (nodes: CompositionNode[], parent: number | null) => {
    for (const node of nodes) {
      if (
        node.kind === 'text' ||
        node.kind === 'reference' ||
        node.kind === 'markup'
      ) {
        continue
      }
      const n = index.get(node)!
      parentOf.set(n, parent)
      visit(childrenOf(node, tree), n)
    }
  }
  visit(tree, null)

  const html = writeHtml(tree, index, paragraph, components)
  const doc = parseHtmlDocument(
    `<!doctype html><html><body><div ${MARKER}="root">${html}</div></body></html>`,
  )

  const describe = (n: number | null): string => {
    if (n === null) return 'the composition'
    const node = ordered[n]!
    if (node.kind === 'element') return `<${node.tag}>`
    if (node.kind === 'child') {
      const markup = paragraph(node)
      const root = /^\s*<([a-z][\w-]*)/i.exec(markup.html)?.[1] ?? 'element'
      return `the <${root}> of <${markup.tag} key="${node.key}">`
    }
    return `<${node.name}>`
  }
  const at = (n: number) => lines[n] || undefined

  const messages: CompositionMessage[] = []
  const elements = new Map<number, Element[]>()
  for (const el of doc.querySelectorAll(`[${MARKER}]`)) {
    const value = el.getAttribute(MARKER)!
    if (value === 'root') continue
    const n = Number(value)
    elements.set(n, [...(elements.get(n) ?? []), el])
  }

  const nearestNumbered = (el: Element): number | null => {
    const parent = el.parentElement?.closest(`[${MARKER}]`)
    const value = parent?.getAttribute(MARKER)
    return !value || value === 'root' ? null : Number(value)
  }

  for (let n = 0; n < ordered.length; n++) {
    const found = elements.get(n) ?? []
    const what = describe(n)
    if (found.length > 1) {
      messages.push({
        message: `the browser's HTML parser splits ${what} into ${found.length}: something inside it may not be there (an <a> in an <a>, a block in a <p>).`,
        line: at(n),
      })
      continue
    }
    const el = found[0]
    if (!el) {
      messages.push({
        message: `the browser's HTML parser drops ${what}.`,
        line: at(n),
      })
      continue
    }
    const expected = parentOf.get(n) ?? null
    const actual = nearestNumbered(el)
    if (actual !== expected) {
      messages.push({
        message: `the browser's HTML parser moves ${what} out of ${describe(expected)}: ${describe(expected)} may not hold it. Use another element.`,
        line: at(n),
      })
    }
  }
  if (messages.length) return messages

  // What the parser adds (a <tbody>), and text it moves (out of a <table>).
  for (let n = 0; n < ordered.length; n++) {
    const node = ordered[n]!
    if (node.kind === 'child') continue
    const el = elements.get(n)![0]!
    for (const child of el.children) {
      const slot = child.getAttribute(SLOT_MARKER)
      if (slot !== null && node.kind === 'component') {
        // A trigger's button: its text is the slot's.
        if (domTextOf(child) !== textOf(node.slots[slot] ?? [])) {
          messages.push({
            message: `the browser's HTML parser moves text out of the trigger of ${describe(n)}: a trigger may not hold text there.`,
            line: at(n),
          })
        }
        continue
      }
      if (!child.hasAttribute(MARKER)) {
        messages.push({
          message: `the browser's HTML parser adds a <${child.tagName.toLowerCase()}> inside ${describe(n)}: write it out.`,
          line: at(n),
        })
      }
    }
    if (domTextOf(el) !== textOf(directChildren(node, components))) {
      messages.push({
        message: `the browser's HTML parser moves text out of ${describe(n)}: ${describe(n)} may not hold text there.`,
        line: at(n),
      })
    }
  }
  return messages
}
