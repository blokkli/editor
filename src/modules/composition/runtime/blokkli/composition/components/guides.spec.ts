import { describe, expect, test } from 'vitest'
import { compileComposition } from '../../../server/compiler'
import type { CompilerContext } from '../../../server/compiler/types'
import { TEXT_ATTRIBUTES } from '../../../shared/format'
import type { CompositionNode } from '../../../shared/format'
import type { CompositionComponent } from '../../../types'

const definitions = import.meta.glob<{ default: CompositionComponent }>(
  './*/definition.ts',
  { eager: true },
)

const guides = import.meta.glob<string>('./*/guide.md', {
  eager: true,
  query: '?raw',
  import: 'default',
})

const components = Object.fromEntries(
  Object.values(definitions).map(({ default: d }) => [d.tag, d]),
)

const context: CompilerContext = {
  paragraphs: {
    ParagraphImage: { bundle: 'image', rootTag: 'div' },
    ParagraphLink: { bundle: 'link', textField: 'field_title', rootTag: 'a' },
  },
  components,
  breakpoints: ['sm', 'md', 'lg'],
  tokens: {},
  reservedIds: [],
}

/** The `vue` code blocks of a guide. */
function examplesOf(guide: string): string[] {
  const examples: string[] = []
  let lines: string[] | null = null
  for (const line of guide.split('\n')) {
    const fence = line.trim()
    if (lines === null) {
      if (fence === '```vue') lines = []
    } else if (fence === '```') {
      examples.push(lines.join('\n'))
      lines = null
    } else {
      lines.push(line)
    }
  }
  return examples
}

const WORD = /\p{L}/u

/**
 * Words written in the markup instead of a text (`texts.x`): they would never
 * be translated nor edited. A text prop, an attribute that takes a text, or
 * text between tags.
 */
function literalWords(nodes: CompositionNode[]): string[] {
  const words: string[] = []
  for (const node of nodes) {
    if (node.kind === 'text') {
      if (WORD.test(node.text)) words.push(node.text.trim())
    } else if (node.kind === 'element') {
      for (const name of TEXT_ATTRIBUTES) {
        const value = node.attrs?.[name]
        if (value && WORD.test(value)) words.push(`${name}="${value}"`)
      }
      words.push(...literalWords(node.children))
    } else if (node.kind === 'component') {
      const props = components[node.name]?.props ?? {}
      for (const [name, value] of Object.entries(node.props)) {
        if (
          props[name]?.type === 'text' &&
          typeof value === 'string' &&
          WORD.test(value)
        ) {
          words.push(`${name}="${value}"`)
        }
      }
      for (const slot of Object.values(node.slots)) {
        words.push(...literalWords(slot))
      }
    }
  }
  return words
}

describe("the components' guides", () => {
  const examples = Object.entries(guides).flatMap(([path, guide]) =>
    examplesOf(guide).map((source, i) => ({
      name: `${path.split('/')[1]} #${i + 1}`,
      source,
    })),
  )

  test('have examples', () => {
    expect(examples.length).toBeGreaterThan(0)
  })

  test.each(examples)(
    '$name compiles, with its words in texts',
    ({ source }) => {
      const result = compileComposition(source, context)
      expect(result.success ? [] : result.errors).toEqual([])
      expect(result.warnings).toEqual([])
      if (!result.success) return
      expect(literalWords(result.compiled.tree)).toEqual([])
    },
  )
})
