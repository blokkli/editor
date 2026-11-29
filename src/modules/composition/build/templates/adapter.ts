import { defineCodeTemplate } from '../../../../build/templates/defineTemplate'
import type { CompositionCollector } from '../CompositionCollector'

/**
 * The project's runtime adapter (blokkli/composition/adapter.ts), for the app
 * only: it may import Vue components. The renderer imports it, so it runs on
 * the page and on the server's render, not only while editing.
 */
export default function (collector: CompositionCollector) {
  return defineCodeTemplate(
    'composition-adapter',
    (ctx) => {
      const adapterPath = collector.getAdapterPath()
      if (!adapterPath) return 'export default null\n'
      const rel = ctx.helper
        .toModuleBuildRelative(adapterPath)
        .replace(/\.ts$/, '')
      return `import adapter from '${rel}'\n\nexport default adapter\n`
    },
    () => `import type { CompositionAdapterFactory } from '#blokkli/composition/runtime-adapter'

/** The project's composition adapter, or null without one. */
declare const factory: CompositionAdapterFactory | null
export default factory
`,
    { dependencies: ['composition-components'], write: true },
  )
}
