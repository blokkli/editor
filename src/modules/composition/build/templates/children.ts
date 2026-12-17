import { defineCodeTemplate } from '../../../../build/templates/defineTemplate'
import { isBlock } from '../../../../build/Collector/Blocks'
import type { BlockDefinitionInputBase } from '../../../../global/types/definitions'
import { describePlacedComponent } from '../placedComponent'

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

/** Each warning once: the template runs again on every change of a block. */
const warned = new Set<string>()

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
      {
        tag: string
        textField?: string
        rootTag?: string
        template: ReturnType<typeof describePlacedComponent>['template']
      }
    > = {}
    for (const { definition: d, fileContents, filePath } of files) {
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
        const { textField, rootTag, template, warnings } =
          describePlacedComponent(fileContents, d.rootTag)
        for (const warning of warnings) {
          const message = `${ctx.helper.toModuleBuildRelative(filePath)}: ${warning}`
          if (warned.has(message)) continue
          warned.add(message)
          ctx.helper.logger.warn(message)
        }
        children[d.bundle] = {
          tag: bundleToTag(d.bundle),
          ...(textField ? { textField } : {}),
          ...(rootTag ? { rootTag } : {}),
          template,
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
 * (\`ParagraphImage\`), the field of its text if it holds one, the root
 * element of its component if it's fixed, and what the guide shows of its
 * template.
 */
export const compositionChildren: Record<
  string,
  {
    tag: string
    textField?: string
    rootTag?: string
    template: {
      /** Its elements. */
      tags: string[]
      /** Its static classes. */
      classes: string[]
      /** Whether it's no picture of the result: v-if, v-html, :is. */
      dynamic: boolean
    }
  }
>
`,
  {
    dependencies: ['block-content', 'block-path'],
    write: true,
    context: 'both',
  },
)
