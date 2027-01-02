import type {
  AxeResults,
  ImpactValue,
  NodeResult,
  Result,
  RunOptions,
} from 'axe-core'
import type { Place } from './place'

/**
 * Which of axe's findings the editor reports. axe checks the whole document
 * with every rule, and most of what it flags is the site's: its template, its
 * design, its components. Nobody can change that in the editor, and it's the
 * same on every page.
 *
 * So a finding is reported by where its element is (`Place`): every rule in
 * markup that is content, the rules that the content decides in a paragraph or
 * a field of the page, and nothing of the rest.
 */

/**
 * axe's categories of what an editor enters: alt texts, the names of links and
 * headings, tables, lists, the order of headings, the language of a passage,
 * a video's captions. The others are the design's and the components'.
 */
export const CONTENT_CATEGORIES = [
  'cat.text-alternatives',
  'cat.name-role-value',
  'cat.tables',
  'cat.structure',
  'cat.semantics',
  'cat.language',
  'cat.time-and-media',
]

/**
 * Rules of the content's that axe leaves out unless asked, by their tag
 * `experimental`, and that the editor asks for:
 *
 * - `td-has-header`: a table whose cells have no header cell. An editor sets a
 *   table's header row. axe applies it to a table of three columns and three
 *   rows or more that it takes for a data table.
 */
export const CONTENT_RULES_ON = ['td-has-header']

/**
 * Rules that one of the editor's own checks covers, by the id of its analyzer.
 * On a page that has the check, axe leaves the rule out: the same element
 * would be reported twice, and the editor's finding says more of it and can
 * be ignored.
 *
 * - `heading-order`: a heading that skips a level. The heading structure names
 *   the levels ("H2 → H4"), and also flags the page's first heading.
 * - `image-alt`: an `<img>` without an `alt` attribute. The alt text check
 *   flags it, and one whose `alt` is empty.
 */
export const COVERED_RULES: Record<string, string> = {
  'heading-order': 'blokkli:heading-structure',
  'image-alt': 'blokkli:image-alt-text',
}

/** The rules that the page's other analyzers cover. */
export function coveredRules(analyzerIds: readonly string[]): string[] {
  return Object.entries(COVERED_RULES)
    .filter(([, analyzer]) => analyzerIds.includes(analyzer))
    .map(([rule]) => rule)
}

type Rules = NonNullable<RunOptions['rules']>

/**
 * The rules a run in the scope `content` sets: on what axe leaves out and the
 * editor asks for, off what another analyzer of the page covers. What the site
 * sets itself stays as it is.
 */
export function contentRules(
  analyzerIds: readonly string[],
  site: Rules = {},
): Rules {
  return {
    ...Object.fromEntries(
      CONTENT_RULES_ON.map((id) => [id, { enabled: true }]),
    ),
    ...Object.fromEntries(
      coveredRules(analyzerIds).map((id) => [id, { enabled: false }]),
    ),
    ...site,
  }
}

/**
 * Rules that are reported nowhere: axe can't look into another site's frame,
 * and nobody can change that.
 */
const OFF = ['frame-tested']

type Rule = Pick<Result, 'id' | 'tags'>

/** Whether what an editor enters decides the rule's outcome. */
export function isContentRule(rule: Rule): boolean {
  if (rule.tags.some((tag) => CONTENT_CATEGORIES.includes(tag))) {
    return true
  }
  // A missing name is the content's too where axe files it under ARIA: a
  // tab's label is an editor's text, as a link's is.
  return rule.tags.includes('cat.aria') && rule.id.endsWith('-name')
}

/** Whether a finding of the rule is reported for an element at the place. */
export function isReported(rule: Rule, place: Place): boolean {
  if (OFF.includes(rule.id)) {
    return false
  }
  if (place === 'markup') {
    return true
  }
  return place === 'content' && isContentRule(rule)
}

const IMPACTS: ImpactValue[] = ['minor', 'moderate', 'serious', 'critical']

function highestImpact(nodes: NodeResult[]): ImpactValue | undefined {
  const index = Math.max(
    ...nodes.map((node) => IMPACTS.indexOf(node.impact ?? null)),
  )
  return IMPACTS[index]
}

type Results = Pick<
  AxeResults,
  'violations' | 'incomplete' | 'passes' | 'inapplicable'
>

/**
 * A run's results with only the elements that are reported at their place. A
 * rule that has no element left had nothing to check: it's listed as not
 * applicable.
 */
export function scopeResults(
  results: Results,
  placeOf: (node: NodeResult) => Place,
): Results {
  const scoped = (list: Result[]): Result[] =>
    list.flatMap((result) => {
      const nodes = result.nodes.filter((node) =>
        isReported(result, placeOf(node)),
      )
      if (!nodes.length) {
        return []
      }
      return {
        ...result,
        nodes,
        // The result's impact is its worst element's.
        impact: highestImpact(nodes) ?? result.impact,
      }
    })

  const violations = scoped(results.violations)
  const incomplete = scoped(results.incomplete)
  const passes = scoped(results.passes)

  const listed = new Set(
    [...violations, ...incomplete, ...passes].map((result) => result.id),
  )
  const inapplicable: Result[] = []
  for (const result of [
    ...results.inapplicable,
    ...results.violations,
    ...results.incomplete,
    ...results.passes,
  ]) {
    if (listed.has(result.id) || OFF.includes(result.id)) {
      continue
    }
    listed.add(result.id)
    inapplicable.push({ ...result, nodes: [], impact: null })
  }

  return { violations, incomplete, passes, inapplicable }
}
