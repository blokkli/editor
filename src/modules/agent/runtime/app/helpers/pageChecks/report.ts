/**
 * What the model gets of a run of the page's analyzers: the results that flag
 * something, each finding with the paragraph and the field it's in.
 *
 * Without the DOM: the run (./index.ts) resolves an analyzer's targets
 * (elements, selectors) to `FlaggedTarget`s, and this makes the report of them.
 */

/** Where a finding is. All of it missing: the page as a whole. */
export type FlaggedTarget = {
  /** The UUID of the innermost paragraph around the target. */
  paragraph?: string
  /** The name of the field the target is in, of the paragraph or the page. */
  field?: string
  /** What says which element it is: its first words, an image's file name. */
  text?: string
}

export type FlaggedNode = {
  /** As text: the tool converts an analyzer's HTML. */
  description?: string
  impact?: string
  score?: number
  link?: string
  /** The analyzer's identifier of the finding: the user ignores it by this. */
  identifier?: string
  /**
   * The paragraph that the analyzer names for the node: where a node without
   * a target is (a field that the page doesn't show).
   */
  paragraph?: string
  targets: FlaggedTarget[]
}

export type FlaggedResult = {
  id: string
  title: string
  status: 'violation' | 'incomplete'
  impact?: string
  description: string
  nodes: FlaggedNode[]
}

/** One analyzer's run: only its results that flag something. */
export type CheckRun = {
  /** The analyzer's label, as the "Analyze" panel names it. */
  check: string
  results: FlaggedResult[]
  /** Why the analyzer didn't finish, if it threw. */
  failed?: string
}

export type Finding = {
  paragraph?: string
  field?: string
  text?: string
  score?: number
  impact?: string
  description?: string
  link?: string
}

export type Issue = {
  check: string
  title: string
  status: 'violation' | 'to_review'
  impact?: string
  /**
   * The analyzer's words about all the result found ("2 images have no alt
   * text"): only when the issue has all of it.
   */
  description?: string
  /** What every finding of the result says: said once. */
  note?: string
  findings: Finding[]
  /** How many more findings the result has. */
  more?: number
}

export type PageIssuesReport = {
  checks: {
    flagged: string[]
    nothingFlagged: string[]
    failed?: { check: string; reason: string }[]
  }
  issues: Issue[]
  /** Findings the user chose to ignore: left out. */
  ignored?: number
}

export type ReportOptions = {
  /** The keys of the ignored findings: `<result id>:<identifier>`. */
  ignored?: ReadonlySet<string>
  /** Whether a paragraph is one to report on. Without it, the whole page. */
  within?: (paragraph: string) => boolean
  /**
   * The findings of an earlier run, by their keys (`findingKeys`): left out,
   * so that the report has what came since.
   */
  known?: ReadonlySet<string>
}

/** A result with more findings names the rest by their number. */
export const MAX_FINDINGS = 20

function findingsOf(
  result: FlaggedResult,
  node: FlaggedNode,
  within: ReportOptions['within'],
): Finding[] {
  const shared: Finding = {
    ...(node.score !== undefined ? { score: node.score } : {}),
    // The result's impact holds for a finding that names none of its own.
    ...(node.impact && node.impact !== result.impact
      ? { impact: node.impact }
      : {}),
    ...(node.description ? { description: node.description } : {}),
    ...(node.link ? { link: node.link } : {}),
  }
  // What an analyzer reports of no element: in the paragraph it names (a field
  // that the page doesn't show), or of the page as a whole (a validation error
  // of no entity).
  const targets: FlaggedTarget[] = node.targets.length
    ? node.targets
    : [node.paragraph ? { paragraph: node.paragraph } : {}]
  return targets
    .filter(
      (target) => !within || (!!target.paragraph && within(target.paragraph)),
    )
    .map((target) => ({
      ...(target.paragraph ? { paragraph: target.paragraph } : {}),
      ...(target.field ? { field: target.field } : {}),
      ...(target.text ? { text: target.text } : {}),
      ...shared,
    }))
}

/**
 * The description that every finding has, if there are several: an analyzer
 * often says the same of each node ("Image without alt text").
 */
function sharedDescription(findings: Finding[]): string | undefined {
  const first = findings[0]?.description
  if (!first || findings.length < 2) {
    return
  }
  return findings.every((finding) => finding.description === first)
    ? first
    : undefined
}

/**
 * What tells a finding from the others of a run, and is the same in the next
 * run: the check, its result and where the finding is. Not what the analyzer
 * says of it: axe's description has what it measured.
 */
function keyOf(run: CheckRun, result: FlaggedResult, finding: Finding): string {
  return [
    run.check,
    result.id,
    finding.paragraph ?? '',
    finding.field ?? '',
    finding.text ?? '',
  ].join('\n')
}

/**
 * A result's findings that the options leave in, how many the user ignored,
 * and whether `within` or `known` left some out.
 */
function reported(
  run: CheckRun,
  result: FlaggedResult,
  options: ReportOptions,
): { findings: Finding[]; ignored: number; partial: boolean } {
  const findings: Finding[] = []
  let ignored = 0
  let partial = false
  for (const node of result.nodes) {
    const all = Math.max(node.targets.length, 1)
    if (
      node.identifier &&
      options.ignored?.has(result.id + ':' + node.identifier)
    ) {
      ignored += all
      continue
    }
    const kept = findingsOf(result, node, options.within).filter(
      (finding) => !options.known?.has(keyOf(run, result, finding)),
    )
    partial ||= kept.length < all
    findings.push(...kept)
  }
  return { findings, ignored, partial }
}

/**
 * The key of every finding that a report of these runs has, the ones beyond
 * its cap too: what a report of a later run leaves out as `known`.
 */
export function findingKeys(
  runs: CheckRun[],
  options: ReportOptions,
): Set<string> {
  const keys = new Set<string>()
  for (const run of runs) {
    for (const result of run.results) {
      for (const finding of reported(run, result, options).findings) {
        keys.add(keyOf(run, result, finding))
      }
    }
  }
  return keys
}

export function buildReport(
  runs: CheckRun[],
  options: ReportOptions,
): PageIssuesReport {
  const flagged: string[] = []
  const nothingFlagged: string[] = []
  const failed: { check: string; reason: string }[] = []
  const issues: Issue[] = []
  let ignored = 0

  for (const run of runs) {
    if (run.failed !== undefined) {
      failed.push({ check: run.check, reason: run.failed })
      continue
    }

    let hasIssue = false
    for (const result of run.results) {
      const {
        findings,
        ignored: left,
        partial,
      } = reported(run, result, options)
      ignored += left
      if (!findings.length) {
        continue
      }

      const note = sharedDescription(findings)
      const shown = findings
        .slice(0, MAX_FINDINGS)
        .map(({ description, ...finding }) =>
          note || !description ? finding : { ...finding, description },
        )
      issues.push({
        check: run.check,
        title: result.title,
        status: result.status === 'incomplete' ? 'to_review' : 'violation',
        ...(result.impact ? { impact: result.impact } : {}),
        // It speaks of all the result found: not of a part of it.
        ...(partial ? {} : { description: result.description }),
        ...(note ? { note } : {}),
        findings: shown,
        ...(findings.length > MAX_FINDINGS
          ? { more: findings.length - MAX_FINDINGS }
          : {}),
      })
      hasIssue = true
    }

    if (hasIssue) {
      flagged.push(run.check)
    } else {
      nothingFlagged.push(run.check)
    }
  }

  return {
    checks: {
      flagged,
      nothingFlagged,
      ...(failed.length ? { failed } : {}),
    },
    issues,
    ...(ignored ? { ignored } : {}),
  }
}
