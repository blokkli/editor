import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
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
  buildReport,
  type CheckRun,
  type FlaggedResult,
  type FlaggedTarget,
} from './report'

const findingSchema = z.object({
  paragraph: z
    .string()
    .optional()
    .describe(
      "The UUID of the paragraph the finding is in. Without it and without a field, the finding is of the page as a whole, or of a part of it that isn't edited here.",
    ),
  field: z
    .string()
    .optional()
    .describe(
      "The field the finding is in: the paragraph's, or the page's own without a paragraph.",
    ),
  text: z
    .string()
    .optional()
    .describe(
      "Which element it is: its first words, or an image's file name. An excerpt, not the field's value.",
    ),
  score: z.number().optional(),
  impact: z
    .string()
    .optional()
    .describe("Only when it differs from the issue's impact."),
  description: z.string().optional(),
  link: z.string().optional().describe('Where the user can fix it.'),
})

const issueSchema = z.object({
  check: z.string(),
  title: z.string(),
  status: z
    .enum(['violation', 'to_review'])
    .describe(
      '"to_review": the check couldn\'t decide, or found something that is only worth a look.',
    ),
  impact: z.string().optional(),
  description: z.string(),
  note: z.string().optional().describe('What holds for each of the findings.'),
  findings: z.array(findingSchema),
  more: z
    .number()
    .optional()
    .describe(
      'How many more findings the issue has. Pass `uuids` to get those of some paragraphs.',
    ),
})

export const paramsSchema = z.object({
  uuids: z
    .array(z.string())
    .optional()
    .describe(
      'Paragraph UUIDs: only what is flagged in these paragraphs and in the paragraphs inside them. Without it, the whole page.',
    ),
})

export const resultSchema = z.object({
  checks: z
    .object({
      flagged: z.array(z.string()),
      nothingFlagged: z.array(z.string()),
      failed: z
        .array(z.object({ check: z.string(), reason: z.string() }))
        .optional()
        .describe("Checks that didn't finish: nothing is known of them."),
    })
    .describe('The checks that ran, by their names in the "Analyze" panel.'),
  issues: z.array(issueSchema),
  ignored: z
    .number()
    .optional()
    .describe('Findings the user chose to ignore: left out.'),
})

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

  const block = element.closest<HTMLElement>('[data-bk-uuid]')
  const field = element.closest<HTMLElement>(
    '[data-blokkli-editable-field], [data-blokkli-droppable-field]',
  )
  // A field's element outside the paragraph is an ancestor's: not this one's.
  const fieldName =
    field && field.closest('[data-bk-uuid]') === block
      ? (field.dataset.blokkliEditableField ??
        field.dataset.blokkliDroppableField)
      : undefined
  const paragraph = block?.dataset.bkUuid ?? node.uuid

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

export default defineBlokkliAgentTool({
  name: 'get_page_issues',
  // A line of the system prompt's list: under 180 characters with its name.
  summary:
    "Run the editor's checks and list what they flag: missing alt texts, the heading structure, validation errors, hard texts. A report, for a review.",
  description:
    'Run the checks of the editor\'s "Analyze" panel on the rendered page and return what they flag. Which checks there are depends on the site: typically what the backend refuses of the page (validation errors), images without an alt text, the heading structure, accessibility rules and texts that are hard to read. ' +
    'Use it for a review of the page, and when the user asks whether something is wrong with it.\n' +
    '`checks` names every check that ran: say of those in `nothingFlagged` that they found nothing, and of no other check. Each finding of an issue names its paragraph and field where it has one, and `text` says which element it is: an excerpt, never a value to write back. What passed and what the user chose to ignore is left out.\n' +
    "It is a report and changes nothing. Much of what it finds is the user's to fix: an image's alt text belongs to the media, and a finding without a paragraph and a field is often in a part of the page that isn't edited here. To make hard texts easier, use the readability skill: `get_readability_issues` has the flagged texts in full, by field.\n" +
    "The editor's interface can disappear for a moment while a check runs.",
  category: 'query',
  lazy: true,
  modes: ['readonly', 'editing', 'translating', 'review'],
  label($t) {
    return $t('aiAgentPageIssuesRunning', 'Checking the page', { more: true })
  },
  paramsSchema,
  resultSchema,
  async execute(ctx, params) {
    const { analyze, ui, state, $t } = ctx.app

    if (ui.isProxyMode.value) {
      return {
        error:
          "The checks need the rendered page, and the editor is in its structure view, which doesn't render it. Ask the user to leave the structure view.",
      }
    }

    await analyze.ensureInitialized()
    // A change made just before is on the page now.
    await renderCycle()

    const analyzers = analyze.analyzers.value
    const runs: CheckRun[] = []

    const context = analyze.createContext(ui.providerElement)
    for (const analyzer of analyzers.filter((v) => !v.requireRawPage)) {
      runs.push(await runCheck(ctx.app, analyzer, context))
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
          runs.push(await runCheck(ctx.app, analyzer, rawContext))
        }
      } finally {
        ui.isAnalyzing.value = before
      }
    }

    const uuids = params.uuids
    const report = buildReport(runs, {
      ignored: ignoredIdentifiers(ctx.app),
      within: uuids
        ? (paragraph) =>
            uuids.some(
              (uuid) => uuid === paragraph || state.isChildOf(paragraph, uuid),
            )
        : undefined,
    })

    const count = report.issues.reduce(
      (sum, issue) => sum + issue.findings.length + (issue.more ?? 0),
      0,
    )

    return {
      label:
        count === 0
          ? $t('aiAgentPageIssuesDoneNone', 'Checked the page: nothing flagged')
          : count === 1
            ? $t('aiAgentPageIssuesDoneOne', 'Checked the page: 1 finding')
            : $t(
                'aiAgentPageIssuesDone',
                'Checked the page: @count findings',
              ).replace('@count', String(count)),
      result: report,
    }
  },
})
