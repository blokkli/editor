import { describe, expect, test } from 'vitest'
import { textsToSave, startValues, textProblems, type TextInput } from './index'

const rows = [
  { fieldName: 'texts:title', value: 'Hallo', langcode: 'de' },
  { fieldName: 'texts:note', value: 'Note', langcode: 'en' },
  { fieldName: 'texts:hint', value: 'Hint' },
]

const inputs: TextInput[] = [
  { name: 'texts:title', maxLength: 10, readOnly: false, allowEmpty: false },
  { name: 'texts:note', maxLength: 10, readOnly: false, allowEmpty: false },
  { name: 'texts:hint', maxLength: 10, readOnly: false, allowEmpty: false },
  { name: 'texts:intro', maxLength: 10, readOnly: true, allowEmpty: false },
]

describe('startValues', () => {
  test("a translation's text in the source's language starts empty", () => {
    expect(startValues(rows, 'en')).toEqual({
      'texts:title': 'Hallo',
      'texts:note': '',
      'texts:hint': 'Hint',
    })
  })

  test('in the source language, every text starts with its value', () => {
    expect(startValues(rows, null)).toEqual({
      'texts:title': 'Hallo',
      'texts:note': 'Note',
      'texts:hint': 'Hint',
    })
  })
})

describe('textsToSave', () => {
  const start = startValues(rows, 'en')

  test('only the texts that differ from the start, in order', () => {
    expect(
      textsToSave(inputs, start, {
        ...start,
        'texts:hint': 'Hinweis',
        'texts:note': 'Notiz',
      }),
    ).toEqual([
      { fieldName: 'texts:note', value: 'Notiz' },
      { fieldName: 'texts:hint', value: 'Hinweis' },
    ])
  })

  test('nothing when nothing changed', () => {
    expect(textsToSave(inputs, start, { ...start })).toEqual([])
  })

  test('a cleared text is a change; a read-only one is left out', () => {
    expect(
      textsToSave(inputs, start, {
        ...start,
        'texts:title': '',
        'texts:intro': '<p>New</p>',
      }),
    ).toEqual([{ fieldName: 'texts:title', value: '' }])
  })

  test('a confirmed text as it is, in order; a read-only one is left out', () => {
    expect(
      textsToSave(
        inputs,
        start,
        { ...start, 'texts:hint': 'Hinweis' },
        new Set(['texts:intro', 'texts:hint', 'texts:title']),
      ),
    ).toEqual([
      { fieldName: 'texts:title', value: 'Hallo' },
      { fieldName: 'texts:hint', value: 'Hinweis' },
    ])
  })
})

describe('textProblems', () => {
  const changed = [
    { fieldName: 'texts:title', value: ' ' },
    { fieldName: 'texts:note', value: 'Far too long' },
  ]

  test('an empty text and a long one', () => {
    expect(textProblems(inputs, changed)).toEqual({
      'texts:title': 'empty',
      'texts:note': 'tooLong',
    })
  })

  test('a text that allows it may be empty, but not too long', () => {
    const allowing = inputs.map((input) => ({ ...input, allowEmpty: true }))
    expect(textProblems(allowing, changed)).toEqual({
      'texts:note': 'tooLong',
    })
  })
})
