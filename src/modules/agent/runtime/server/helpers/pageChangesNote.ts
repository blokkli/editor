import {
  MAX_PAGE_CHANGES,
  type PageChange,
  type PageChanges,
} from '../../shared/types'

/** What a change is called in a note. */
function name(change: PageChange, undone: boolean): string {
  const where = change.uuid
    ? `on paragraph ${change.uuid}`
    : "(which paragraph isn't known)"
  return `${undone ? 'undone: ' : ''}"${change.label}" ${where}`
}

/**
 * The note that tells the model what changed on the page without it: the
 * user's changes, between two messages or while the model worked, and the
 * changes that the conversation has no record of.
 *
 * It states what changed and which earlier reads that outdates. Nothing in
 * an earlier result is touched.
 */
export function pageChangesNote(
  changes: PageChanges,
  when: 'between' | 'during',
): string {
  const byUser = changes.by === 'user'

  if (changes.rewritten) {
    const intro = byUser
      ? when === 'during'
        ? 'While you were working, the user changed the page'
        : 'The user changed the page since your last response'
      : "The page was changed in a way that this conversation doesn't show"
    return `${intro}, and the page's history no longer shows how: changes were undone and others made, or all of them were published or discarded. What you read of the page before may be outdated.`
  }

  const all = [...changes.made, ...changes.undone]
  const lines = [
    ...changes.made.map((change) => name(change, false)),
    ...changes.undone.map((change) => name(change, true)),
  ]
  if (changes.omitted) {
    lines.push(`and ${changes.omitted} more changes`)
  }
  const one = lines.length === 1

  const intro = byUser
    ? when === 'during'
      ? 'While you were working, the user changed the page:'
      : 'The user changed the page since your last response:'
    : `The page has ${one ? 'a change' : 'changes'} that this conversation doesn't show:`

  // Every change names its paragraph: only those are outdated.
  const outdated =
    !changes.omitted && all.every((change) => change.uuid)
      ? `What you read of ${one ? 'this paragraph' : 'these paragraphs'} before is outdated.`
      : 'What you read of the page before may be outdated.'

  if (one) return `${intro} ${lines[0]}. ${outdated}`
  return [intro, ...lines.map((line) => `- ${line}`), outdated].join('\n')
}

/**
 * One report of several: the reports that came with the results of one
 * response's calls.
 */
export function mergePageChanges(reports: PageChanges[]): PageChanges | null {
  if (!reports.length) return null

  let omitted = reports.reduce((sum, report) => sum + (report.omitted ?? 0), 0)

  /** Each change once, and no more than a report lists. */
  function collect(key: 'made' | 'undone'): PageChange[] {
    const seen = new Set<string>()
    const unique = reports
      .flatMap((report) => report[key])
      .filter((change) => {
        const id = `${change.label}|${change.uuid ?? ''}`
        if (seen.has(id)) return false
        seen.add(id)
        return true
      })
    omitted += Math.max(0, unique.length - MAX_PAGE_CHANGES)
    return unique.slice(0, MAX_PAGE_CHANGES)
  }

  const made = collect('made')
  const undone = collect('undone')

  return {
    by: reports.every((report) => report.by === 'user') ? 'user' : 'unknown',
    made,
    undone,
    ...(omitted ? { omitted } : {}),
    ...(reports.some((report) => report.rewritten) ? { rewritten: true } : {}),
  }
}
