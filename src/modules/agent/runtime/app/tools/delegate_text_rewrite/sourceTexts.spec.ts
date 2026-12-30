import { describe, expect, it } from 'vitest'
import { requestField, withSourceTexts } from './sourceTexts'

const field = (uuid: string, fieldName: string, currentValue: string) => ({
  uuid,
  fieldName,
  currentValue,
  fieldType: 'plain' as const,
  entityType: 'paragraph',
  entityBundle: 'title',
})

const row = (uuid: string, fieldName: string, value: string) => ({
  uuid,
  fieldName,
  value,
})

describe('the texts a translation is made from', () => {
  it('gives a field its text in the source language, beside the translation it has', () => {
    const [title] = withSourceTexts(
      [field('a', 'field_title', 'Übersetzte Mitteilung')],
      [row('a', 'field_title', 'Translated notice')],
    )
    expect(title).toMatchObject({
      currentValue: 'Übersetzte Mitteilung',
      sourceValue: 'Translated notice',
    })
  })

  // The translation is then made from what the field has, as outside a
  // translation.
  it('leaves a field without a text in the source language as it is', () => {
    const fields = withSourceTexts(
      [
        field('a', 'field_title', 'Nur auf Deutsch'),
        field('b', 'field_title', 'Leer im Original'),
      ],
      [row('b', 'field_title', '  '), row('c', 'field_title', 'Another')],
    )
    expect(fields.map((f) => f.sourceValue)).toEqual([undefined, undefined])
  })

  it('tells fields of one paragraph apart by their names', () => {
    const fields = withSourceTexts(
      [field('a', 'field_title', 'Titel'), field('a', 'field_lead', 'Lead')],
      [
        row('a', 'field_lead', 'The lead'),
        row('a', 'field_title', 'The title'),
      ],
    )
    expect(fields.map((f) => f.sourceValue)).toEqual(['The title', 'The lead'])
  })
})

describe("a field of the writer's request", () => {
  it('has the text of the field, outside a translation', () => {
    expect(requestField(field('a', 'field_title', 'Titel'))).toEqual({
      uuid: 'a',
      fieldName: 'field_title',
      currentValue: 'Titel',
      fieldType: 'plain',
    })
  })

  // The writer translates the source language's text, and takes the page's
  // names and terms from the translation.
  it("has the source language's text to translate, and the translation that the field has", () => {
    expect(
      requestField({
        ...field('a', 'field_title', 'Übersetzte Mitteilung'),
        sourceValue: 'Translated notice',
      }),
    ).toEqual({
      uuid: 'a',
      fieldName: 'field_title',
      currentValue: 'Translated notice',
      fieldType: 'plain',
      translation: 'Übersetzte Mitteilung',
    })
  })

  // A field without a translation shows the source language's text.
  it("has no translation for a field that has the source language's text", () => {
    expect(
      requestField({
        ...field('a', 'field_title', ' First notice\n'),
        sourceValue: 'First notice',
      }),
    ).toEqual({
      uuid: 'a',
      fieldName: 'field_title',
      currentValue: 'First notice',
      fieldType: 'plain',
    })
  })

  it('has no translation for an empty field', () => {
    expect(
      requestField({
        ...field('a', 'field_title', ' '),
        sourceValue: 'First notice',
      }),
    ).not.toHaveProperty('translation')
  })
})
