import { describe, expect, test } from 'vitest'
import {
  MAX_FRAGMENT_TEXT_LENGTH,
  MAX_FRAGMENT_TEXTS,
  validateFragmentTexts,
} from './validateFragmentTexts'
import { parseTsObject } from '../helpers'

function messages(texts: unknown): string[] {
  return validateFragmentTexts(texts).map((error) => {
    expect(error.severity).toBe('error')
    return error.message
  })
}

describe('validateFragmentTexts', () => {
  test('accepts a fragment without texts', () => {
    expect(messages(undefined)).toEqual([])
  })

  test('accepts texts with a default as a string or per language', () => {
    expect(
      messages({
        title: { default: { en: 'Title', de: 'Titel' }, label: 'Title' },
        note: { default: '' },
        lead_2: {
          default: 'Lead',
          label: { en: 'Lead', de: 'Lead' },
          required: true,
        },
        intro: { default: '<p>Intro</p>', markup: true },
      }),
    ).toEqual([])
  })

  test('refuses texts that are not an object of texts', () => {
    for (const texts of [[], 'title', null]) {
      expect(messages(texts)).toEqual([
        expect.stringContaining('"texts" must be an object'),
      ])
    }
  })

  test('refuses an object literal whose "__proto__" key set its prototype', () => {
    // The build evaluates the definition: the key isn't a text.
    const { object } = parseTsObject<{ texts: unknown }>(
      `{ texts: { __proto__: { default: 'x' } } }`,
    )
    expect(messages(object.texts)).toEqual([
      expect.stringContaining('"texts" must be an object'),
    ])
  })

  test('refuses a key the editor and Drupal can not address', () => {
    for (const key of ['Title', '1title', 'a.b', 'a:b', 'a'.repeat(65)]) {
      expect(messages({ [key]: { default: 'x' } })).toEqual([
        expect.stringContaining(`Text "${key}": a key starts with`),
      ])
    }
  })

  test('refuses a text without a default, or with one that is not text', () => {
    for (const text of [
      {},
      { default: 1 },
      { default: {} },
      { default: { en: 1 } },
      { default: null },
    ]) {
      expect(messages({ title: text })).toEqual([
        expect.stringContaining('Text "title" needs a default'),
      ])
    }
    expect(messages({ title: 'Title' })).toEqual([
      expect.stringContaining('Text "title" must be an object with a default'),
    ])
  })

  test('refuses an unknown property, such as a misspelt one', () => {
    expect(messages({ title: { default: 'x', defualt: 'y' } })).toEqual([
      expect.stringContaining('unknown property "defualt"'),
    ])
  })

  test('refuses a required text with an empty default', () => {
    expect(
      messages({ title: { default: { en: 'Title', de: '' }, required: true } }),
    ).toEqual([expect.stringContaining('is required')])
    expect(messages({ title: { default: 'x', required: 'yes' } })).toEqual([
      expect.stringContaining('"required" must be true or false'),
    ])
  })

  test('refuses a "markup" that is not true or false', () => {
    expect(messages({ title: { default: 'x', markup: 'yes' } })).toEqual([
      expect.stringContaining('"markup" must be true or false'),
    ])
  })

  test('refuses a label that is not text', () => {
    expect(messages({ title: { default: 'x', label: 1 } })).toEqual([
      expect.stringContaining('"label" must be a string'),
    ])
  })

  test("refuses more texts, or a longer default, than Drupal's field holds", () => {
    const many = Object.fromEntries(
      Array.from({ length: MAX_FRAGMENT_TEXTS + 1 }, (_, i) => [
        `text${i}`,
        { default: 'x' },
      ]),
    )
    expect(messages(many)).toEqual([
      expect.stringContaining(`at most ${MAX_FRAGMENT_TEXTS} texts`),
    ])
    expect(
      messages({
        title: { default: { en: 'x'.repeat(MAX_FRAGMENT_TEXT_LENGTH + 1) } },
      }),
    ).toEqual([expect.stringContaining('a default has at most')])
    expect(
      messages({ title: { default: 'x'.repeat(MAX_FRAGMENT_TEXT_LENGTH) } }),
    ).toEqual([])
  })
})
