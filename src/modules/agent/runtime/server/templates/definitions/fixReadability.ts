import { defineStreamTemplate } from '../defineStreamTemplate'

type FixReadabilityIssue = {
  fieldIndex: number
  text: string
  impact: string
  score: number
}

type FixReadabilityRetryField = {
  fieldIndex: number
  fieldLabel: string
  originalValue: string
  previousAttempt: string
  score?: number
}

type FixReadabilityParams = {
  issues: FixReadabilityIssue[]
  scoreLabel?: string
  scoreReference?: string
  retryFields?: FixReadabilityRetryField[]
  passingFields?: Array<{
    fieldLabel: string
    value: string
    score?: number
  }>
}

/** A text, cut to what a request needs of it. */
const cut = (text: string, length: number) =>
  text.length > length ? text.slice(0, length) + '...' : text

const issueLine = (issue: FixReadabilityIssue, label: string) =>
  `"${issue.text}" [impact: ${issue.impact}, ${label}: ${issue.score}]`

/**
 * What a retry adds: the fields that read well by now, and for each field
 * that doesn't, its text before the first attempt, the attempt and what is
 * still flagged in it.
 */
function earlierAttempt(params: FixReadabilityParams, label: string): string {
  const retries = params.retryFields ?? []
  if (!retries.length) return ''

  const parts: string[] = ['You rewrote these texts once already.', '']

  const passing = params.passingFields ?? []
  if (passing.length) {
    parts.push('These fields read well now, and are no part of this request:')
    for (const field of passing) {
      const score =
        field.score != null ? ` (${label}: ${Math.round(field.score)})` : ''
      parts.push(`- "${field.fieldLabel}": "${cut(field.value, 200)}"${score}`)
    }
    parts.push('')
  }

  parts.push('These fields are still hard to read after your rewrite:', '')
  for (const retry of retries) {
    parts.push(`- Field ${retry.fieldIndex} ("${retry.fieldLabel}"):`)
    parts.push(`  Original text: "${cut(retry.originalValue, 500)}"`)
    parts.push(`  Your rewrite: "${cut(retry.previousAttempt, 500)}"`)
    const flagged = params.issues.filter(
      (issue) => issue.fieldIndex === retry.fieldIndex,
    )
    if (flagged.length) {
      parts.push('  Still flagged:')
      for (const issue of flagged) {
        parts.push(`    - ${issueLine(issue, label)}`)
      }
    }
    parts.push('')
  }

  parts.push(
    'Go about it another way this time: sentences of ten to twelve words at most, each with one statement, and a simple word for every rare or long one.',
  )
  return parts.join('\n')
}

export default defineStreamTemplate<FixReadabilityParams>({
  name: 'fix_readability',

  system: `You make texts of a page of a website easier to read. An editor of the site asked for it, and sees each change before they accept it.

The user's message has the fields with their texts, and then the passages that a readability check flagged as hard to read, each with the number of its field and its score.

- Rewrite the flagged passages, and leave the rest of a field as it is: the editor asked for a fix of what is hard to read, not for a new text.
- Replace a flagged passage within its field: search for the passage as it is flagged, or for the part of it that you change. A field that is flagged from its beginning to its end can be written anew.
- A passage keeps what it says: every piece of information, and none added.`,

  defaultInstructions: `- Make two or three sentences of a long one, each with one statement.
- Take a common word for a rare or a long one.
- Say who does what: a verb in the active voice in place of a passive or of a noun made from a verb.`,

  task: (params) => {
    const label = params.scoreLabel || 'score'
    const flagged = params.issues
      .map((issue) => `- Field ${issue.fieldIndex}: ${issueLine(issue, label)}`)
      .join('\n')
    return [
      `The flagged passages:\n\n${flagged}`,
      params.scoreReference?.trim(),
      earlierAttempt(params, label),
      'Rewrite the flagged passages so that they are easier to read.',
    ]
      .filter(Boolean)
      .join('\n\n')
  },
})
