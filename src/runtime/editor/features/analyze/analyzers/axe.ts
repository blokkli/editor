import { defineAnalyzer } from './defineAnalyzer'
import type {
  Result,
  NodeResult,
  Locale,
  ContextObject,
  RunOptions,
} from 'axe-core'
import type { AnalyzeNode, AnalyzeResult, AnalyzeStatus } from './types'
import { falsy } from '#blokkli/helpers'
import { escapeHtml } from '#blokkli/editor/helpers/string'
import { contentRules, scopeResults } from './helpers/axeScope'
import { placeOf } from './helpers/place'
import type { Place } from './helpers/place'
import { SKIP_ANALYZE_CLASS } from './helpers/skip'

// Descriptions are HTML, axe's texts are text: its help names elements
// ("<dl> elements must…"), and its summaries quote the page's values.
function mapAxeNode(node: NodeResult): AnalyzeNode {
  return {
    description: node.failureSummary
      ? escapeHtml(node.failureSummary)
      : undefined,
    impact: node.impact ?? undefined,
    targets: node.target
      .map((v) => {
        if (Array.isArray(v)) {
          return null
        }
        return v
      })
      .filter(falsy),
  }
}

/**
 * Where a node's element is. One in a frame or in a shadow tree has no element
 * of the document: its place is its frame's or its host's.
 */
function placeOfNode(node: NodeResult): Place {
  if (node.element) {
    return placeOf(node.element)
  }
  const first = node.target[0]
  const selector = Array.isArray(first) ? first[0] : first
  if (typeof selector !== 'string') {
    return 'template'
  }
  try {
    const element = document.querySelector(selector)
    return element ? placeOf(element) : 'template'
  } catch {
    return 'template'
  }
}

function mapAxeResult(result: Result, status: AnalyzeStatus): AnalyzeResult {
  return {
    id: result.id,
    title: result.description,
    category: 'accessibility',
    description: escapeHtml(result.help),
    link: result.helpUrl,
    status,
    impact: result.impact ?? undefined,
    nodes: result.nodes.map(mapAxeNode),
  }
}

function mapAxeResults(
  results: Result[],
  status: AnalyzeStatus,
): AnalyzeResult[] {
  return results.map((v) => mapAxeResult(v, status))
}

/**
 * A locale as axe reads it. Its type leaves out the failure summaries: the
 * text above a node's failing checks.
 */
type AxeLocale = Locale & {
  failureSummaries?: Record<
    string,
    { failureMessage: string | ((messages: string[]) => string) }
  >
}

/**
 * The template of a locale's failure summary: the heading, then each message
 * indented. axe compiles templates with `new Function`, which a strict
 * Content-Security-Policy blocks (axe.configure then throws).
 */
const FAILURE_SUMMARY =
  /^([^{]*)\{\{~it:value\}\}\n {2}\{\{=value\.split\('\\n'\)\.join\('\\n {2}'\)\}\}\{\{~\}\}$/

/**
 * Passes the failure summaries as functions, which axe takes as they are. A
 * summary of another shape is left out: axe then uses its English one.
 */
export function withoutTemplates(locale: AxeLocale): AxeLocale {
  const failureSummaries: NonNullable<AxeLocale['failureSummaries']> = {}
  for (const [key, summary] of Object.entries(locale.failureSummaries ?? {})) {
    const template = summary.failureMessage
    const heading =
      typeof template === 'string' ? template.match(FAILURE_SUMMARY)?.[1] : null
    if (typeof heading === 'string') {
      failureSummaries[key] = {
        failureMessage: (messages) =>
          heading +
          messages.map((m) => '\n  ' + m.split('\n').join('\n  ')).join(''),
      }
    }
  }
  return { ...locale, failureSummaries }
}

async function getLocale(langcode: string): Promise<AxeLocale | null> {
  if (langcode === 'de') {
    const de = await import('axe-core/locales/de.json')
    return withoutTemplates(de.default as unknown as AxeLocale)
  } else if (langcode === 'fr') {
    const fr = await import('axe-core/locales/fr.json')
    return withoutTemplates(fr.default as unknown as AxeLocale)
  } else if (langcode === 'it') {
    const it = await import('axe-core/locales/it.json')
    return withoutTemplates(it.default as unknown as AxeLocale)
  }

  return null
}

/**
 * What a run leaves out of the document: the editor's own elements, what the
 * site takes out of the analysis (the class `bk-skip-analyze`: an element that
 * only the editor has, such as an empty field's), and the given selectors.
 * Everything inside such an element is left out with it.
 */
export function runContext(exclude: string[] = []): ContextObject {
  return {
    exclude: [
      '#nuxt-devtools-container',
      '.bk',
      '.bk-sidebar',
      '#bk-animation-canvas-webgl',
      '.' + SKIP_ANALYZE_CLASS,
      ...exclude,
    ],
  }
}

export default defineAnalyzer<{
  /**
   * Selectors to exclude.
   */
  exclude?: string[]

  /**
   * Run options passed to axe-core.
   */
  runOptions?: RunOptions

  /**
   * What is reported.
   *
   * - `content` (the default): what can be changed in the editor. Every rule
   *   in markup that is content (the class `bk-analyze-full`, which a
   *   composition has), the rules that the content decides in paragraphs and
   *   the page's fields (alt texts, names, tables, the order of headings), and
   *   nothing of the site's template. It also asks axe for its rule for a
   *   table without header cells, which axe leaves out by itself, and leaves
   *   out the rules that another analyzer of the page covers: the order of
   *   headings and a missing alt text (`COVERED_RULES`).
   * - `page`: every rule on the whole document, for the site's developers.
   */
  scope?: 'content' | 'page'
}>((options) => {
  const scope = options?.scope ?? 'content'
  /** A run's options, on a page with these analyzers. */
  const runOptionsFor = (analyzerIds: readonly string[]): RunOptions =>
    scope === 'content'
      ? {
          ...options?.runOptions,
          // A node's place is read from its element.
          elementRef: true,
          rules: contentRules(analyzerIds, options?.runOptions?.rules),
        }
      : (options?.runOptions ?? {})
  const elementContext = runContext(options?.exclude)

  let axe: typeof import('axe-core')

  return {
    id: 'axe',
    label: (_langcode, $t) =>
      $t('analyzeAxeLabel', 'Axe (accessibility check)'),
    requireRawPage: true,
    run: async function (ctx) {
      if (!axe) {
        const axeModule = await import('axe-core')
        axe = axeModule.default as typeof import('axe-core')

        const locale = (await getLocale(ctx.langcode)) ?? {}
        axe.configure({
          locale,
        })
      }

      const runOptions = runOptionsFor(ctx.analyzerIds)
      return axe.run(elementContext, runOptions).then((all) => {
        const result =
          scope === 'content' ? scopeResults(all, placeOfNode) : all
        return [
          ...mapAxeResults(result.incomplete, 'incomplete'),
          ...mapAxeResults(result.inapplicable, 'inapplicable'),
          ...mapAxeResults(result.passes, 'pass'),
          ...mapAxeResults(result.violations, 'violation'),
        ] satisfies AnalyzeResult[]
      })
    },
  }
})
