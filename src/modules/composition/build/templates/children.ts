import { defineCodeTemplate } from '../../../../build/templates/defineTemplate'
import { isBlock } from '../../../../build/Collector/Blocks'
import type { BlockDefinitionInputBase } from '../../../../global/types/definitions'

/**
 * `call_to_action` → `ParagraphCallToAction`: a placed paragraph never looks
 * like a primitive or a mechanic.
 */
function bundleToTag(bundle: string): string {
  return (
    'Paragraph' +
    bundle
      .split(/[_-]/)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join('')
  )
}

/**
 * The root element of a component's template, if it's a plain element
 * (`div`, `a`): the compiler keeps links out of triggers by it. None for a
 * component or a dynamic root.
 */
function rootTagOf(fileContents: string): string | undefined {
  const tag =
    /<template(?:\s[^>]*)?>\s*(?:<!--[\s\S]*?-->\s*)*<([a-zA-Z][\w-]*)/.exec(
      fileContents,
    )?.[1]
  return tag && /^[a-z]/.test(tag) && tag !== 'component' ? tag : undefined
}

/**
 * The paragraph types a composition can place: those with a component for
 * compositions (`renderFor: { parentBundle: '<a composition type>' }`). A
 * composition type is one with an option of the `composition` data type. A
 * type holds a text if its component edits one (`v-blokkli-editable:<field>`):
 * what's between its tags in the markup is that field's value (a link's
 * label).
 */
export default defineCodeTemplate(
  'composition-children',
  (ctx) => {
    const files = [...ctx.blocks.files.values()].filter(
      (file): file is typeof file & { definition: BlockDefinitionInputBase } =>
        !!file.definition && isBlock(file.definition),
    )
    const definitions = files.map((file) => file.definition)

    const compositionBundles = definitions
      .filter(
        (d) =>
          !d.renderFor &&
          Object.values(d.options ?? {}).some(
            (option) =>
              option.type === 'json' &&
              'dataType' in option &&
              option.dataType === 'composition',
          ),
      )
      .map((d) => d.bundle)

    const children: Record<
      string,
      { tag: string; textField?: string; rootTag?: string }
    > = {}
    for (const { definition: d, fileContents } of files) {
      const renderFor = d.renderFor
        ? Array.isArray(d.renderFor)
          ? d.renderFor
          : [d.renderFor]
        : []
      const isChild = renderFor.some(
        (r) =>
          'parentBundle' in r && compositionBundles.includes(r.parentBundle),
      )
      if (isChild) {
        const textField = /v-blokkli-editable:([\w.]+)/.exec(fileContents)?.[1]
        const rootTag = rootTagOf(fileContents)
        children[d.bundle] = {
          tag: bundleToTag(d.bundle),
          ...(textField ? { textField } : {}),
          ...(rootTag ? { rootTag } : {}),
        }
      }
    }

    return `export const compositionBundles = ${JSON.stringify(compositionBundles)}

export const compositionChildren = ${JSON.stringify(children, null, 2)}
`
  },
  () => `/** The paragraph types with a composition option. */
export const compositionBundles: string[]

/**
 * The paragraph types a composition can place, by bundle: the tag for each
 * (\`ParagraphImage\`), the field of its text if it holds one, and the root
 * element of its component if it's fixed.
 */
export const compositionChildren: Record<
  string,
  { tag: string; textField?: string; rootTag?: string }
>
`,
  {
    dependencies: ['block-content', 'block-path'],
    write: true,
    context: 'both',
  },
)
