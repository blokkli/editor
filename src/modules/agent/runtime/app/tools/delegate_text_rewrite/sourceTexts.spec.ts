import { describe, expect, it } from 'vitest'
import { withSourceTexts } from './sourceTexts'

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
  it("gives a field the original's text, beside the translation it has", () => {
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
  it('leaves a field without a text in the original as it is', () => {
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
