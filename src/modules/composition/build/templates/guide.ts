import { defineCodeTemplate } from '../../../../build/templates/defineTemplate'
import type { PrimitiveCollector } from '../PrimitiveCollector'

/**
 * The agent's guide's part about the site, from the project's
 * `blokkli/composition/site.md`: its base styles, its place on the page, its
 * example. The rest of the guide comes from the definitions.
 */
export default function (collector: PrimitiveCollector) {
  return defineCodeTemplate(
    'composition-guide',
    () => `export const site = ${JSON.stringify(collector.getSiteGuide())}\n`,
    () => `/** The guide's part about the site: the project's site.md, or empty. */
export const site: string
`,
    { dependencies: ['composition-primitives'], write: true },
  )
}
