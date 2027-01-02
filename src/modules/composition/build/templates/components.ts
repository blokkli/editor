import { defineCodeTemplate } from '../../../../build/templates/defineTemplate'
import type { CompositionCollector } from '../CompositionCollector'

export default function (collector: CompositionCollector) {
  return [
    // The components' definitions and the tokens: no Vue, so that the compile
    // route imports them too.
    defineCodeTemplate(
      'composition-definitions',
      (ctx) => {
        const rel = (p: string) =>
          ctx.helper.toModuleBuildRelative(p).replace(/\.ts$/, '')
        const items = collector.getItems()
        const tokensPath = collector.getTokensPath()
        const iconsPath = collector.getIconsPath()

        const imports = items.map(
          (it) => `import ${it.importName} from '${rel(it.definitionPath)}'`,
        )
        // blökkli's <Icon> takes the project's names.
        const entry = (it: (typeof items)[number]) =>
          it.isOwn && it.tag === 'Icon'
            ? `  '${it.tag}': withIconNames(${it.importName}),`
            : `  '${it.tag}': ${it.importName},`

        return `${imports.join('\n')}
${tokensPath ? `import tokensDefinition from '${rel(tokensPath)}'` : `const tokensDefinition = { breakpoints: {}, groups: {} }`}
${iconsPath ? `import iconsDefinition from '${rel(iconsPath)}'` : `const iconsDefinition = { names: [] }`}

function withIconNames(definition) {
  const name = { ...definition.props.name, values: [...iconsDefinition.names] }
  return { ...definition, props: { ...definition.props, name } }
}

export const components = {
${items.map(entry).join('\n')}
}

export const tokens = tokensDefinition

/** The project's icons' names. */
export const iconNames = [...iconsDefinition.names]
`
      },
      (ctx) => {
        const iconsPath = collector.getIconsPath()
        const rel = (p: string) =>
          ctx.helper.toModuleBuildRelative(p).replace(/\.ts$/, '')
        return `import type { CompositionComponent, CompositionTokens } from '#blokkli/composition/types'
${iconsPath ? `import type iconsDefinition from '${rel(iconsPath)}'` : ''}

/** The components a composition can use, by tag. */
export const components: Record<string, CompositionComponent>
export const tokens: CompositionTokens

/** An icon of the project's (blokkli/composition/icons.ts). */
export type CompositionIconName = ${iconsPath ? `(typeof iconsDefinition)['names'][number]` : 'string'}

/** The project's icons' names. */
export const iconNames: CompositionIconName[]
`
      },
      {
        dependencies: ['composition-components'],
        write: true,
        context: 'both',
      },
    ),
    // The render components, each its own chunk: a page loads only those its
    // compositions use. A component its parent renders (`Tab`) has none.
    defineCodeTemplate(
      'composition-components',
      (ctx) => {
        const entries = collector
          .getItems()
          .filter((it) => it.renderPath)
          .map(
            (it) =>
              `  '${it.tag}': () => import('${ctx.helper.toModuleBuildRelative(it.renderPath!)}'),`,
          )
        return `import { defineAsyncComponent } from 'vue'

export const componentLoaders = {
${entries.join('\n')}
}

export const componentRenderers = Object.fromEntries(
  Object.entries(componentLoaders).map(([tag, load]) => [
    tag,
    defineAsyncComponent(load),
  ]),
)
`
      },
      () => `import type { Component } from 'vue'

/**
 * What loads each render component, by tag: the editor's measuring loads
 * those a composition uses before it measures.
 */
export const componentLoaders: Record<string, () => Promise<unknown>>

/** The render components, by tag. */
export const componentRenderers: Record<string, Component>
`,
      { dependencies: ['composition-components'], write: true },
    ),
  ]
}
