import { defineCodeTemplate } from '../../../../build/templates/defineTemplate'
import type { CompositionCollector } from '../CompositionCollector'

/**
 * The agent's guide's texts, for the editor only: the project's
 * `blokkli/composition/site.md` (its base styles, its place on the page, its
 * example) and each component's `guide.md`. The rest of the guide comes from
 * the definitions.
 */
export default function (collector: CompositionCollector) {
  return defineCodeTemplate(
    'composition-guide',
    () => {
      const guides = Object.fromEntries(
        collector.getItems().map((it) => [it.tag, it.guide]),
      )
      return `export const site = ${JSON.stringify(collector.getSiteGuide())}
export const componentGuides = ${JSON.stringify(guides, null, 2)}
`
    },
    () => `/** The guide's part about the site: the project's site.md, or empty. */
export const site: string
/** Each component's guide.md, by tag. */
export const componentGuides: Record<string, string>
`,
    { dependencies: ['composition-components'], write: true },
  )
}
