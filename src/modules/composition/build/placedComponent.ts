import {
  ElementTypes,
  NodeTypes,
  parse,
  type ElementNode,
  type TemplateChildNode,
} from '@vue/compiler-dom'
import { parseAndWalk } from 'oxc-walker'

/**
 * What the agent and the compiler need to know of a component for compositions
 * (`renderFor: [{ parentBundle: 'blokkli_composition' }]`).
 */
export type PlacedComponent = {
  /** The one field it edits (a link's label): the agent sets it as text. */
  textField?: string
  /** Its root element, if it's fixed: the compiler keeps links out of triggers. */
  rootTag?: string
  /** What the guide shows of its template. */
  template: {
    /** Its elements. */
    tags: string[]
    /** Its static classes. */
    classes: string[]
    /** Whether it's no picture of the result: v-if, v-html, :is. */
    dynamic: boolean
  }
  /** What the project should fix in the component. */
  warnings: string[]
}

function elementsOf(node: { children: TemplateChildNode[] }): ElementNode[] {
  return node.children.filter(
    (child): child is ElementNode => child.type === NodeTypes.ELEMENT,
  )
}

/** `{ name: 'field_title' }`, the directive's object form: the name in it. */
function nameInObject(expression: string): string | undefined {
  let name: string | undefined
  try {
    parseAndWalk(`(${expression})`, 'expression.ts', (node) => {
      if (name || node.type !== 'ObjectExpression') return
      for (const prop of node.properties) {
        if (
          prop.type === 'Property' &&
          prop.key.type === 'Identifier' &&
          prop.key.name === 'name' &&
          prop.value.type === 'Literal' &&
          typeof prop.value.value === 'string'
        ) {
          name = prop.value.value
        }
      }
    })
  } catch {
    return undefined
  }
  return name
}

/**
 * Reads a component for compositions with Vue's parser: the field it edits
 * (`v-blokkli-editable`), its root element and what the guide shows of its
 * markup. A root that is a component (`<NuxtLink>`) renders an element its
 * template doesn't show: `rootTag` in its `defineBlokkli()` names it.
 */
export function describePlacedComponent(
  fileContents: string,
  declaredRootTag?: string,
): PlacedComponent {
  const sfc = parse(fileContents, { parseMode: 'sfc' })
  const template = elementsOf(sfc).find((node) => node.tag === 'template')
  const warnings: string[] = []

  const tags = new Set<string>()
  const classes = new Set<string>()
  const fields = new Set<string>()
  let dynamic = false
  const walk = (node: { children: TemplateChildNode[] }) => {
    for (const element of elementsOf(node)) {
      if (
        element.tagType === ElementTypes.ELEMENT &&
        element.tag !== 'template'
      ) {
        tags.add(element.tag)
      }
      for (const prop of element.props) {
        if (prop.type === NodeTypes.ATTRIBUTE) {
          if (prop.name === 'class' && prop.value) {
            for (const name of prop.value.content.split(/\s+/)) {
              if (name) classes.add(name)
            }
          } else if (prop.name === 'is') {
            dynamic = true
          }
          continue
        }
        if (['if', 'else', 'else-if', 'html'].includes(prop.name)) {
          dynamic = true
        } else if (
          prop.name === 'bind' &&
          prop.arg?.type === NodeTypes.SIMPLE_EXPRESSION &&
          prop.arg.content === 'is'
        ) {
          dynamic = true
        } else if (prop.name === 'blokkli-editable') {
          // As the directive does: the value's name wins over the argument.
          const fromValue =
            prop.exp?.type === NodeTypes.SIMPLE_EXPRESSION
              ? nameInObject(prop.exp.content)
              : undefined
          const fromArg =
            prop.arg?.type === NodeTypes.SIMPLE_EXPRESSION && prop.arg.isStatic
              ? prop.arg.content
              : undefined
          const field = fromValue ?? fromArg
          if (field) fields.add(field)
        }
      }
      walk(element)
    }
  }
  if (template) walk(template)

  let rootTag: string | undefined
  const roots = template ? elementsOf(template) : []
  const root = roots.length === 1 ? roots[0]! : undefined
  if (declaredRootTag) {
    rootTag = declaredRootTag
  } else if (
    root?.tagType === ElementTypes.ELEMENT &&
    root.tag !== 'template'
  ) {
    rootTag = root.tag
  } else if (root?.tagType === ElementTypes.COMPONENT) {
    warnings.push(
      `Its root is a component (<${root.tag}>): name the element it renders with rootTag in defineBlokkli (rootTag: 'a'). Without it, the compiler can't keep the paragraph out of a trigger, and the agent's guide doesn't name it.`,
    )
  }

  if (fields.size > 1) {
    warnings.push(
      `It edits several fields (${[...fields].join(', ')}): the agent sets a text only where it edits one field, so it sets none of them.`,
    )
  }
  const textField = fields.size === 1 ? [...fields][0] : undefined

  return {
    ...(textField ? { textField } : {}),
    ...(rootTag ? { rootTag } : {}),
    template: {
      tags: rootTag && !tags.has(rootTag) ? [rootTag, ...tags] : [...tags],
      classes: [...classes],
      dynamic,
    },
    warnings,
  }
}
