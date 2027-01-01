type Option = { label: string; description?: string }

export type Question = {
  header: string
  question: string
  options: Option[]
  multiSelect?: boolean
}

/** What the user gave for a question, in the card. */
export type Given = {
  /** The positions of the picked options. */
  picked: number[]

  /**
   * The user's own words in place of an option. Null while an option is what
   * they pick.
   */
  ownAnswer: string | null
}

/** What the agent gets for one of its questions. */
export type QuestionAnswer = {
  header: string
  selected: string | string[] | null
  ownAnswer?: string
}

/**
 * What the agent gets for its call. `label` is also the tool's row in the
 * conversation, once the card is gone: a line per question, its header with
 * the answer.
 */
export type Answers = {
  answers: QuestionAnswer[]
  label: string
}

/** Why the options can't be asked, or null. */
function optionsError(options: Option[]): string | null {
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

/** Why the questions can't be asked, or null. */
export function questionsError(questions: Question[]): string | null {
  for (const question of questions) {
    const error = optionsError(question.options)
    if (error) {
      return questions.length > 1
        ? `The question "${question.header}": ${error}`
        : error
    }
  }
  return null
}

export function blankAnswer(): Given {
  return { picked: [], ownAnswer: null }
}

export function isAnswered(question: Question, given: Given): boolean {
  if (given.ownAnswer !== null) {
    return given.ownAnswer.trim().length > 0
  }
  return given.picked.length > 0
}

/**
 * The answer to a question: the labels of the picked options in the order of
 * the options, however they were clicked, or the words that the user typed.
 */
export function answerOf(question: Question, given: Given): QuestionAnswer {
  if (given.ownAnswer !== null) {
    return {
      header: question.header,
      selected: null,
      ownAnswer: given.ownAnswer.trim(),
    }
  }
  const labels = question.options
    .filter((_, index) => given.picked.includes(index))
    .map((option) => option.label)
  return {
    header: question.header,
    selected: question.multiSelect ? labels : (labels[0] ?? null),
  }
}

function answerText(answer: QuestionAnswer): string {
  if (answer.ownAnswer !== undefined) {
    return answer.ownAnswer
  }
  return Array.isArray(answer.selected)
    ? answer.selected.join(', ')
    : (answer.selected ?? '')
}

/** The answers to the call's questions, in their order. */
export function answered(questions: Question[], given: Given[]): Answers {
  const answers = questions.map((question, index) =>
    answerOf(question, given[index] ?? blankAnswer()),
  )
  return {
    answers,
    label: answers
      .map((answer) => `${answer.header} -> ${answerText(answer)}`)
      .join('\n'),
  }
}
