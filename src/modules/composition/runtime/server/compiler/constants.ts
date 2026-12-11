import { NodeTypes } from '@vue/compiler-dom'
import type { ElementNode } from '@vue/compiler-dom'
import { parse as parseScript, parseExpression } from '@babel/parser'
import type { Expression, Node as JsNode } from '@babel/types'
import type { Messages, SourcePosition } from './types'

/** A JavaScript literal the source may not have, with where it is. */
class LiteralError extends Error {
  constructor(
    message: string,
    public node: JsNode,
  ) {
    super(message)
  }
}

const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

/** The constants of `<script setup>`, by name. */
export type Constants = Map<string, unknown>

/**
 * The value of a literal: objects, arrays, strings, numbers, booleans, null,
 * the names of constants and their members (`hero.image`). Nothing is
 * evaluated; objects have no prototype.
 */
function literalValue(node: JsNode, constants: Constants): unknown {
  switch (node.type) {
    case 'StringLiteral':
    case 'NumericLiteral':
    case 'BooleanLiteral':
      return node.value
    case 'NullLiteral':
      return null
    case 'TemplateLiteral':
      if (node.expressions.length) {
        throw new LiteralError('No ${} in strings: only literal values.', node)
      }
      return node.quasis.map((q) => q.value.cooked ?? '').join('')
    case 'UnaryExpression':
      if (node.operator === '-' && node.argument.type === 'NumericLiteral') {
        return -node.argument.value
      }
      break
    case 'ArrayExpression':
      return node.elements.map((element) => {
        if (!element || element.type === 'SpreadElement') {
          throw new LiteralError('No holes or spreads in arrays.', node)
        }
        return literalValue(element, constants)
      })
    case 'ObjectExpression': {
      const result = Object.create(null) as Record<string, unknown>
      for (const property of node.properties) {
        if (property.type !== 'ObjectProperty' || property.computed) {
          throw new LiteralError(
            'Only plain properties (`key: value`) in objects.',
            property,
          )
        }
        const key =
          property.key.type === 'Identifier'
            ? property.key.name
            : property.key.type === 'StringLiteral'
              ? property.key.value
              : property.key.type === 'NumericLiteral'
                ? String(property.key.value)
                : null
        if (key === null || RESERVED_KEYS.has(key)) {
          throw new LiteralError('Not a valid key.', property.key)
        }
        result[key] = literalValue(property.value, constants)
      }
      return result
    }
    case 'Identifier':
      if (constants.has(node.name)) return constants.get(node.name)
      throw new LiteralError(
        `"${node.name}" isn't defined: declare it in <script setup> (const ${node.name} = …).`,
        node,
      )
    case 'MemberExpression': {
      if (node.computed || node.property.type !== 'Identifier') {
        throw new LiteralError(
          'Only dotted names of constants (hero.image), no [ ].',
          node,
        )
      }
      if (
        node.object.type !== 'Identifier' &&
        node.object.type !== 'MemberExpression'
      ) {
        break
      }
      const object = literalValue(node.object, constants)
      const key = node.property.name
      if (
        object === null ||
        typeof object !== 'object' ||
        Array.isArray(object) ||
        RESERVED_KEYS.has(key) ||
        !Object.hasOwn(object, key)
      ) {
        throw new LiteralError(`"${key}" isn't defined in that constant.`, node)
      }
      return (object as Record<string, unknown>)[key]
    }
  }
  throw new LiteralError(
    'Only literal values: objects, arrays, strings, numbers, booleans and constants. Nothing runs in a composition.',
    node,
  )
}

/** Where a place in a JavaScript snippet is in the source. */
function positionIn(
  start: SourcePosition,
  loc?: { line: number; column: number } | null,
): SourcePosition {
  if (!loc) return start
  return {
    line: start.line + loc.line - 1,
    column: loc.line === 1 ? start.column + loc.column : loc.column + 1,
  }
}

/** Babel's message without its ` (line:column)`: the source's comes with it. */
function babelMessage(e: unknown): {
  message: string
  loc?: { line: number; column: number }
} {
  const err = e as { message?: string; loc?: { line: number; column: number } }
  return {
    message: (err.message ?? String(e)).replace(/ \(\d+:\d+\)$/, ''),
    loc: err.loc,
  }
}

/** The constants of the `<script setup>` blocks: literals only. */
export function readConstants(
  scripts: ElementNode[],
  messages: Messages,
): Constants {
  const constants: Constants = new Map()
  for (const script of scripts) {
    const text = script.children[0]
    if (!text || text.type !== NodeTypes.TEXT) continue
    const start = text.loc.start
    let program
    try {
      program = parseScript(text.content, { sourceType: 'module' }).program
    } catch (e) {
      const { message, loc } = babelMessage(e)
      messages.error(`<script setup>: ${message}`, positionIn(start, loc))
      continue
    }
    for (const statement of program.body) {
      if (
        statement.type !== 'VariableDeclaration' ||
        statement.kind !== 'const'
      ) {
        messages.error(
          '<script setup> may only declare constants with literal values (const name = …). Nothing runs in a composition.',
          positionIn(start, statement.loc?.start),
        )
        continue
      }
      for (const declaration of statement.declarations) {
        if (declaration.id.type !== 'Identifier' || !declaration.init) {
          messages.error(
            '<script setup>: write const name = value.',
            positionIn(start, declaration.loc?.start),
          )
          continue
        }
        if (declaration.id.name === TEXTS) {
          messages.error(
            `<script setup>: "${TEXTS}" is taken by the paragraph's texts ({{ ${TEXTS}.title }}): name the constant otherwise.`,
            positionIn(start, declaration.loc?.start),
          )
          continue
        }
        try {
          constants.set(
            declaration.id.name,
            literalValue(declaration.init, constants),
          )
        } catch (e) {
          if (!(e instanceof LiteralError)) throw e
          messages.error(
            `<script setup>: ${e.message}`,
            positionIn(start, e.node.loc?.start),
          )
        }
      }
    }
  }
  return constants
}

/** The name a source refers to the paragraph's texts by: `texts.title`. */
export const TEXTS = 'texts'

/** The object an expression's member chain starts at: `texts` of `texts.a.b`. */
function chainRoot(node: Expression): Expression {
  let current = node
  while (
    current.type === 'MemberExpression' ||
    current.type === 'OptionalMemberExpression'
  ) {
    current = current.object as Expression
  }
  return current
}

/**
 * A binding (`:label="…"`, `{{ … }}`) that refers to a text of the paragraph:
 * exactly `texts.<key>`, read from the syntax, so no constant can stand in for
 * a text. The key, unchecked; null for any other binding, and `false` after
 * an error (`texts['title']`, `texts.a.b`).
 */
export function readTextReference(
  code: string,
  start: SourcePosition,
  label: string,
  messages: Messages,
): string | null | false {
  let expression: Expression
  try {
    expression = parseExpression(code)
  } catch {
    // resolveBinding reports it.
    return null
  }
  const root = chainRoot(expression)
  if (root.type !== 'Identifier' || root.name !== TEXTS) return null
  if (
    expression.type === 'MemberExpression' &&
    !expression.computed &&
    expression.object === root &&
    expression.property.type === 'Identifier'
  ) {
    return expression.property.name
  }
  messages.error(
    `${label}: a text of the paragraph is written ${TEXTS}.<key> (${TEXTS}.title), nothing else.`,
    start,
  )
  return false
}

/**
 * The value a binding (`:name="…"`, `{{ … }}`) names: a constant, a member of
 * one, or an inline literal. `undefined` after an error.
 */
export function resolveBinding(
  code: string,
  start: SourcePosition,
  label: string,
  constants: Constants,
  messages: Messages,
): { value: unknown } | undefined {
  if (!code.trim()) {
    messages.error(`${label}: the binding has no value.`, start)
    return undefined
  }
  try {
    return { value: literalValue(parseExpression(code), constants) }
  } catch (e) {
    if (e instanceof LiteralError) {
      messages.error(
        `${label}: ${e.message}`,
        positionIn(start, e.node.loc?.start),
      )
    } else {
      const { message, loc } = babelMessage(e)
      messages.error(`${label}: ${message}`, positionIn(start, loc))
    }
    return undefined
  }
}
