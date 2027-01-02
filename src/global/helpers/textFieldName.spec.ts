import { describe, expect, it } from 'vitest'
import {
  TEXT_KEY_PATTERN,
  buildTextFieldName,
  splitFieldName,
} from './textFieldName'

describe('splitFieldName', () => {
  it('splits a text into its field and key', () => {
    expect(splitFieldName('field_texts:title')).toEqual({
      field: 'field_texts',
      key: 'title',
    })
  })

  it('splits at the first colon only', () => {
    expect(splitFieldName('field_texts:a:b')).toEqual({
      field: 'field_texts',
      key: 'a:b',
    })
  })

  it('keeps a field and a property path whole', () => {
    expect(splitFieldName('field_title')).toEqual({
      field: 'field_title',
      key: null,
    })
    expect(splitFieldName('field_link.title')).toEqual({
      field: 'field_link.title',
      key: null,
    })
  })

  it('reverses buildTextFieldName', () => {
    expect(splitFieldName(buildTextFieldName('field_texts', 'lead'))).toEqual({
      field: 'field_texts',
      key: 'lead',
    })
  })
})

describe('TEXT_KEY_PATTERN', () => {
  it.each(['title', 'a', 'note1930', 'cta_label', 'aB_9', 'constructor'])(
    'accepts %s',
    (key) => {
      expect(TEXT_KEY_PATTERN.test(key)).toBe(true)
    },
  )

  it.each([
    '',
    'Title',
    '_x',
    '1x',
    'a.b',
    'a:b',
    'a-b',
    '__proto__',
    'a'.repeat(65),
  ])('refuses %s', (key) => {
    expect(TEXT_KEY_PATTERN.test(key)).toBe(false)
  })

  it('accepts 64 characters', () => {
    expect(TEXT_KEY_PATTERN.test('a'.repeat(64))).toBe(true)
  })
})
