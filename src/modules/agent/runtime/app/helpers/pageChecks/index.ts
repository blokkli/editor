import { parseHtml } from '#blokkli/editor/helpers/html'
import { renderCycle } from '#blokkli/editor/helpers/vue'
import type { BlokkliApp } from '#blokkli/editor/types/app'
import type {
  AnalyzeNode,
  AnalyzeNodeTarget,
  AnalyzeResult,
  Analyzer,
} from '#blokkli/analyzer/types'
import type { AnalyzerContext } from '#blokkli/analyzer/helpers/Context'
import {
  closestBlockElement,
  closestBlockUuid,
} from '#blokkli/helpers/notShown'
import {
  buildReport,
  findingKeys,
  type CheckRun,
  type FlaggedResult,
  type FlaggedTarget,
  type PageIssuesReport,
  type ReportOptions,
} from './report'

/**
 * A run of the editor's checks (the analyzers of the "Analyze" panel) on the
 * rendered page, for the agent: the tool `get_page_issues`, and a tool that
 * returns what the checks flag in what it wrote.
 */

export type PageChecksOptions = {
  /**
   * Paragraph UUIDs: only what is flagged in these paragraphs and in the
   * paragraphs inside them. Without it, the whole page.
   */
  uuids?: string[]
  /**
   * The findings of an earlier run, by their keys (`PageChecks.keys`): left
   * out of the report, which then has what came since.
   */
  known?: ReadonlySet<string>
}

export type PageChecks = {
  report: PageIssuesReport
  /** The key of every finding of the run: a later run's `known`. */
  keys: Set<string>
}

/** As much of an element's text as says which element it is. */
const EXCERPT_LENGTH = 120

/**
 * An analyzer's descriptions are HTML, with the page's own words escaped
 * (docs/adapter/getAnalyzers.md): the model gets their text.
 */
function asText(html: string | undefined): string | undefined {
  if (!html) {
    return
  }
  const text = (parseHtml(html).textContent ?? '').replace(/\s+/g, ' ').trim()
  return text || undefined
}

function fileName(image: HTMLImageElement): string {
  const path = (image.currentSrc || image.src).split(/[?#]/)[0] ?? ''
  return path.split('/').pop() || ''
}

/** What says which element a finding is about. */
function excerpt(element: Element): string {
  if (element instanceof HTMLImageElement) {
    return `image ${fileName(element)}`.trim()
  }
  // The text as it's shown, its words apart: `textContent` has a table's cells
  // and a list's items without a space between them.
  const shown =
    element instanceof HTMLElement ? element.innerText : element.textContent
  const text = (shown ?? '').replace(/\s+/g, ' ').trim()
  if (text) {
    return text.length > EXCERPT_LENGTH
      ? text.slice(0, EXCERPT_LENGTH).trimEnd() + '…'
      : text
  }
  const image = element.querySelector('img')
  return image
    ? `image ${fileName(image)}`.trim()
    : `<${element.tagName.toLowerCase()}>`
}

/**
 * The element of a selector. An analyzer's selector is of the whole document
 * (axe's): the page's own element first.
 */
function query(selector: string, root: HTMLElement): Element | null {
  try {
    return root.querySelector(selector) ?? document.querySelector(selector)
  } catch {
    return null
  }
}

/**
 * Where an analyzer's target is: the innermost paragraph around it, and the
 * field of that paragraph (or of the page) whose element it's in.
 */
function resolveTarget(
  target: AnalyzeNodeTarget,
  node: AnalyzeNode,
  root: HTMLElement,
): FlaggedTarget {
  if (typeof target === 'object' && !(target instanceof HTMLElement)) {
    return { paragraph: target.uuid }
  }

  const element = typeof target === 'string' ? query(target, root) : target

  if (!element || element === root) {
    return node.uuid ? { paragraph: node.uuid } : {}
  }

  // Also a paragraph that the editor renders out of sight: a slide that its
  // gallery doesn't show.
  const block = closestBlockElement(element)
  const field = element.closest<HTMLElement>(
    '[data-blokkli-editable-field], [data-blokkli-droppable-field]',
  )
  // A field's element outside the paragraph is an ancestor's: not this one's.
  const fieldName =
    field && closestBlockElement(field) === block
      ? (field.dataset.blokkliEditableField ??
        field.dataset.blokkliDroppableField)
      : undefined
  const paragraph = closestBlockUuid(element) ?? node.uuid

  return {
    ...(paragraph ? { paragraph } : {}),
    ...(fieldName ? { field: fieldName } : {}),
    text: excerpt(element),
  }
}

function toFlagged(result: AnalyzeResult, root: HTMLElement): FlaggedResult {
  const nodes = Array.isArray(result.nodes) ? result.nodes : [result.nodes]
  return {
    id: result.id,
    title: result.title,
    status: result.status === 'incomplete' ? 'incomplete' : 'violation',
    impact: result.impact,
    description: asText(result.description) ?? '',
    nodes: nodes.map((node) => {
      const targets = Array.isArray(node.targets)
        ? node.targets
        : [node.targets]
      return {
        description: asText(node.description),
        impact: node.impact,
        score: node.score,
        link: node.link,
        identifier: node.identifier,
        paragraph: node.uuid,
        targets: targets.map((target) => resolveTarget(target, node, root)),
      }
    }),
  }
}

/**
 * Runs an analyzer and resolves what it flags. Right away: a selector or an
 * element is the page's as the analyzer saw it.
 */
async function runCheck(
  app: BlokkliApp,
  analyzer: Analyzer,
  context: AnalyzerContext,
): Promise<CheckRun> {
  const label =
    typeof analyzer.label === 'function'
      ? analyzer.label(app.ui.interfaceLanguage.value, app.$t)
      : analyzer.label
  const check = label || analyzer.id
  try {
    const results = await app.analyze.runAnalyzer(analyzer, context)
    return {
      check,
      results: results
        .filter(
          (result) =>
            result.status === 'violation' || result.status === 'incomplete',
        )
        .map((result) => toFlagged(result, app.ui.providerElement)),
    }
  } catch (error) {
    return {
      check,
      results: [],
      failed: error instanceof Error ? error.message : String(error),
    }
  }
}

function ignoredIdentifiers(app: BlokkliApp): Set<string> {
  try {
    return new Set(app.state.getMappedState().ignoredAnalyzeIdentifiers)
  } catch {
    return new Set()
  }
}

/**
 * Runs every analyzer and reports what they flag. Nothing in the structure
 * view, which doesn't render the page.
 *
 * The editor's interface disappears for a moment when a check needs the page
 * without it (axe).
 */
export async function runPageChecks(
  app: BlokkliApp,
  options: PageChecksOptions = {},
): Promise<PageChecks | null> {
  const { analyze, ui, state } = app

  if (ui.isProxyMode.value) {
    return null
  }

  await analyze.ensureInitialized()
  // A change made just before is on the page now.
  await renderCycle()

  const analyzers = analyze.analyzers.value
  const runs: CheckRun[] = []

  const context = analyze.createContext(ui.providerElement)
  for (const analyzer of analyzers.filter((v) => !v.requireRawPage)) {
    runs.push(await runCheck(app, analyzer, context))
  }

  // The checks that need the page without the editor around it (axe): as
  // the panel's "Analyze Page" runs them.
  const onRawPage = analyzers.filter((v) => v.requireRawPage)
  if (onRawPage.length) {
    const before = ui.isAnalyzing.value
    ui.isAnalyzing.value = true
    try {
      await renderCycle()
      const rawContext = analyze.createContext(ui.providerElement)
      for (const analyzer of onRawPage) {
        runs.push(await runCheck(app, analyzer, rawContext))
      }
    } finally {
      ui.isAnalyzing.value = before
    }
  }

  const uuids = options.uuids
  const reportOptions: ReportOptions = {
    ignored: ignoredIdentifiers(app),
    within: uuids
      ? (paragraph) =>
          uuids.some(
            (uuid) => uuid === paragraph || state.isChildOf(paragraph, uuid),
          )
      : undefined,
  }

  return {
    report: buildReport(runs, { ...reportOptions, known: options.known }),
    keys: findingKeys(runs, reportOptions),
  }
}
