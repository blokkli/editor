import { describe, expect, it } from 'vitest'
import { optionsError, pickedAnswer, typedAnswer } from './answer'

const QUESTION = 'Where should the entry change?'

const options = [
  {
    label: 'In the library',
    description: 'The change shows on every page that uses the table.',
  },
  { label: 'On this page only' },
  { label: 'Not at all' },
]

describe('optionsError', () => {
  it('takes options that each have a label of their own', () => {
    expect(optionsError(options)).toBeNull()
  })

  it('refuses a question with one option', () => {
    expect(optionsError([{ label: 'Yes' }])).toContain('at least 2 options')
  })

  it('refuses two options with the same label, and names it', () => {
    const error = optionsError([
      { label: 'Yes' },
      { label: 'No' },
      { label: ' Yes ', description: 'With another description.' },
    ])
    expect(error).toContain('"Yes"')
    expect(error).toContain('same label')
  })
})

describe('pickedAnswer', () => {
  it('is the label of the picked option', () => {
    const question = { question: QUESTION, options, multiSelect: false }
    expect(pickedAnswer(question, [1])).toEqual({
      selected: 'On this page only',
      label: `${QUESTION} -> On this page only`,
    })
  })

  it('is the labels in the order of the options, with several answers', () => {
    const question = { question: QUESTION, options, multiSelect: true }
    expect(pickedAnswer(question, [2, 0])).toEqual({
      selected: ['In the library', 'Not at all'],
      label: `${QUESTION} -> In the library, Not at all`,
    })
  })

  it('is a list too when one of several was picked', () => {
    const question = { question: QUESTION, options, multiSelect: true }
    expect(pickedAnswer(question, [1]).selected).toEqual(['On this page only'])
  })
})

describe('typedAnswer', () => {
  it('is the user’s own words, and none of the options', () => {
    expect(typedAnswer(QUESTION, '  Ask the depot first ')).toEqual({
      selected: null,
      ownAnswer: 'Ask the depot first',
      label: `${QUESTION} -> Ask the depot first`,
    })
  })
})
