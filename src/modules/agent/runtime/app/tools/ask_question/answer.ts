type Option = { label: string; description?: string }

type Question = {
  question: string
  options: Option[]
  multiSelect?: boolean
}

/**
 * What the agent gets for its question. `label` is also the tool's row in the
 * conversation: the question with the answer, once the card is gone.
 */
export type Answer = {
  selected: string | string[] | null
  ownAnswer?: string
  label: string
}

/** Why the options can't be asked, or null. */
export function optionsError(options: Option[]): string | null {
  if (options.length < 2) {
    return 'Questions must have at least 2 options. Either add more options or rephrase as a yes/no question.'
  }
  // The label is the answer: two options with one label can't be told apart.
  const labels = new Set<string>()
  for (const option of options) {
    const label = option.label.trim()
    if (labels.has(label)) {
      return `Two options have the same label "${label}". The label is the answer you get: give each option one of its own.`
    }
    labels.add(label)
  }
  return null
}

function withQuestion(question: string, answer: string): string {
  return `${question} -> ${answer}`
}

/**
 * The answer for the options at the picked positions: their labels in the
 * order of the options, however they were clicked.
 */
export function pickedAnswer(question: Question, picked: number[]): Answer {
  const labels = question.options
    .filter((_, index) => picked.includes(index))
    .map((option) => option.label)
  return {
    selected: question.multiSelect ? labels : (labels[0] ?? null),
    label: withQuestion(question.question, labels.join(', ')),
  }
}

/** The answer that the user typed in place of an option. */
export function typedAnswer(question: string, text: string): Answer {
  const ownAnswer = text.trim()
  return {
    selected: null,
    ownAnswer,
    label: withQuestion(question, ownAnswer),
  }
}
