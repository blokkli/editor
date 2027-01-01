import { describe, expect, it } from 'vitest'
import {
  answered,
  answerOf,
  blankAnswer,
  isAnswered,
  questionsError,
  type Question,
} from './answer'

const options = [
  {
    label: 'In the library',
    description: 'The change shows on every page that uses the table.',
  },
  { label: 'On this page only' },
  { label: 'Not at all' },
]

const where: Question = {
  header: 'Table from the library',
  question: 'The table comes from the library. Where should the entry change?',
  options,
  multiSelect: false,
}

const which: Question = {
  header: 'Findings',
  question: 'Which of the findings should I fix?',
  options,
  multiSelect: true,
}

describe('questionsError', () => {
  it('takes questions whose options each have a label of their own', () => {
    expect(questionsError([where, which])).toBeNull()
  })

  it('refuses a question with one option', () => {
    expect(
      questionsError([{ ...where, options: [{ label: 'Yes' }] }]),
    ).toContain('at least 2 options')
  })

  it('refuses two options with the same label, and names it', () => {
    const error = questionsError([
      {
        ...where,
        options: [
          { label: 'Yes' },
          { label: 'No' },
          { label: ' Yes ', description: 'With another description.' },
        ],
      },
    ])
    expect(error).toContain('"Yes"')
    expect(error).toContain('same label')
  })

  it('names the question, where there are several', () => {
    const error = questionsError([
      where,
      { ...which, options: [{ label: 'Yes' }] },
    ])
    expect(error).toContain('"Findings"')
    expect(error).toContain('at least 2 options')
    expect(
      questionsError([{ ...which, options: [{ label: 'Yes' }] }]),
    ).not.toContain('"Findings"')
  })
})

describe('isAnswered', () => {
  it('is false until an option is picked', () => {
    expect(isAnswered(where, blankAnswer())).toBe(false)
    expect(isAnswered(which, blankAnswer())).toBe(false)
    expect(isAnswered(where, { picked: [1], ownAnswer: null })).toBe(true)
    expect(isAnswered(which, { picked: [0, 2], ownAnswer: null })).toBe(true)
  })

  it('needs words, where the user types an answer of their own', () => {
    expect(isAnswered(where, { picked: [], ownAnswer: '  ' })).toBe(false)
    expect(isAnswered(where, { picked: [], ownAnswer: 'Ask first' })).toBe(true)
  })
})

describe('answerOf', () => {
  it('is the label of the picked option, under the question’s header', () => {
    expect(answerOf(where, { picked: [1], ownAnswer: null })).toEqual({
      header: 'Table from the library',
      selected: 'On this page only',
    })
  })

  it('is the labels in the order of the options, with several answers', () => {
    expect(answerOf(which, { picked: [2, 0], ownAnswer: null })).toEqual({
      header: 'Findings',
      selected: ['In the library', 'Not at all'],
    })
  })

  it('is a list too when one of several was picked', () => {
    expect(answerOf(which, { picked: [1], ownAnswer: null }).selected).toEqual([
      'On this page only',
    ])
  })

  it('is the user’s own words, and none of the options', () => {
    expect(
      answerOf(where, { picked: [], ownAnswer: '  Ask the depot first ' }),
    ).toEqual({
      header: 'Table from the library',
      selected: null,
      ownAnswer: 'Ask the depot first',
    })
  })
})

describe('answered', () => {
  it('has an answer per question, in their order', () => {
    const result = answered(
      [where, which],
      [
        { picked: [], ownAnswer: 'Ask the depot first' },
        { picked: [0, 1], ownAnswer: null },
      ],
    )
    expect(result.answers).toEqual([
      {
        header: 'Table from the library',
        selected: null,
        ownAnswer: 'Ask the depot first',
      },
      { header: 'Findings', selected: ['In the library', 'On this page only'] },
    ])
  })

  it('labels the conversation’s row with a line per question: its header and the answer', () => {
    expect(answered([where], [{ picked: [0], ownAnswer: null }]).label).toBe(
      'Table from the library -> In the library',
    )
    expect(
      answered(
        [where, which],
        [
          { picked: [], ownAnswer: 'Ask the depot first' },
          { picked: [0, 1], ownAnswer: null },
        ],
      ).label,
    ).toBe(
      'Table from the library -> Ask the depot first\nFindings -> In the library, On this page only',
    )
  })
})
