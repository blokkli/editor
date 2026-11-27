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

        const imports = items.map(
          (it) => `import ${it.importName} from '${rel(it.definitionPath)}'`,
        )

        return `${imports.join('\n')}
${tokensPath ? `import tokensDefinition from '${rel(tokensPath)}'` : `const tokensDefinition = { breakpoints: {}, groups: {} }`}

export const components = {
${items.map((it) => `  '${it.tag}': ${it.importName},`).join('\n')}
}

export const tokens = tokensDefinition
`
      },
      () => `import type { CompositionComponent, CompositionTokens } from '#blokkli/composition/types'

/** The components a composition can use, by tag. */
export const components: Record<string, CompositionComponent>
export const tokens: CompositionTokens
`,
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
              `  '${it.tag}': defineAsyncComponent(() => import('${ctx.helper.toModuleBuildRelative(it.renderPath!)}')),`,
          )
        return `import { defineAsyncComponent } from 'vue'

export const componentRenderers = {
${entries.join('\n')}
}
`
      },
      () => `import type { Component } from 'vue'

/** The render components, by tag. */
export const componentRenderers: Record<string, Component>
`,
      { dependencies: ['composition-components'], write: true },
    ),
  ]
}
