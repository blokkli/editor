import { describe, expect, it } from 'vitest'
import type { TextFieldValue } from '#blokkli/editor/providers/fieldValue'
import { pairTexts } from './texts'

function row(
  uuid: string,
  fieldName: string,
  value: string,
  more: Partial<TextFieldValue> = {},
): TextFieldValue {
  return {
    uuid,
    fieldName,
    value,
    fieldType: 'plain',
    entityType: 'paragraph',
    entityBundle: 'title',
    ...more,
  }
}

const notOutdated = () => false

describe('pairTexts', () => {
  it("puts a field's translation beside its text in the source language", () => {
    expect(
      pairTexts(
        [row('a', 'field_title', 'Opening hours')],
        [row('a', 'field_title', 'Öffnungszeiten')],
        'de',
        notOutdated,
      ),
    ).toEqual([
      {
        uuid: 'a',
        fieldName: 'field_title',
        source: 'Opening hours',
        translation: 'Öffnungszeiten',
      },
    ])
  })

  it('keeps the order of the source language', () => {
    const texts = pairTexts(
      [row('a', 'field_title', 'One'), row('b', 'field_title', 'Two')],
      [row('b', 'field_title', 'Zwei'), row('a', 'field_title', 'Eins')],
      'de',
      notOutdated,
    )
    expect(texts.map((text) => text.uuid)).toEqual(['a', 'b'])
  })

  it('says that a field has no translation, in place of a text', () => {
    const untranslated = {
      uuid: 'a',
      fieldName: 'field_title',
      source: 'Opening hours',
      untranslated: true,
    }
    // No text of its own in the language.
    expect(
      pairTexts([row('a', 'field_title', 'Opening hours')], [], 'de', () => {
        return false
      }),
    ).toEqual([untranslated])
    // The source language's text, as its fallback.
    expect(
      pairTexts(
        [row('a', 'field_title', 'Opening hours')],
        [row('a', 'field_title', 'Opening hours', { langcode: 'en' })],
        'de',
        notOutdated,
      ),
    ).toEqual([untranslated])
    // A copy of the source's text.
    expect(
      pairTexts(
        [row('a', 'field_title', 'Opening hours')],
        [row('a', 'field_title', 'Opening hours', { langcode: 'de' })],
        'de',
        notOutdated,
      ),
    ).toEqual([untranslated])
  })

  it('marks a translation of a paragraph whose translation is outdated, and one that the adapter says is outdated', () => {
    const texts = pairTexts(
      [
        row('a', 'field_title', 'One'),
        row('b', 'field_title', 'Two'),
        row('c', 'texts:first', 'Three'),
        row('c', 'texts:second', 'Four'),
      ],
      [
        row('a', 'field_title', 'Eins'),
        row('b', 'field_title', 'Zwei'),
        // The adapter says it per text: the paragraph's mark doesn't count.
        row('c', 'texts:first', 'Drei', { isOutdated: true }),
        row('c', 'texts:second', 'Vier', { isOutdated: false }),
      ],
      'de',
      (uuid) => uuid === 'b' || uuid === 'c',
    )
    expect(texts.map((text) => text.translationOutdated)).toEqual([
      undefined,
      true,
      true,
      undefined,
    ])
  })

  it('never marks a field without a translation as outdated', () => {
    expect(
      pairTexts([row('a', 'field_title', 'One')], [], 'de', () => true)[0],
    ).not.toHaveProperty('translationOutdated')
  })

  it('leaves out a field that has a text in neither language', () => {
    expect(
      pairTexts(
        [row('a', 'field_title', ''), row('b', 'field_title', '  ')],
        [row('a', 'field_title', '')],
        'de',
        notOutdated,
      ),
    ).toEqual([])
  })

  it('has a translation of a field whose source is empty', () => {
    expect(
      pairTexts(
        [row('a', 'field_title', '')],
        [row('a', 'field_title', 'Nur auf Deutsch')],
        'de',
        notOutdated,
      ),
    ).toEqual([
      {
        uuid: 'a',
        fieldName: 'field_title',
        source: '',
        translation: 'Nur auf Deutsch',
      },
    ])
  })

  it('adds a text that only the translation has, with an empty source', () => {
    expect(
      pairTexts(
        [row('a', 'field_title', 'One')],
        [
          row('a', 'field_title', 'Eins'),
          row('a', 'field_caption', 'Nur auf Deutsch'),
          // The source language's value as a fallback: no text of the
          // translation's own.
          row('b', 'field_title', 'Two', { langcode: 'en' }),
        ],
        'de',
        notOutdated,
      ),
    ).toEqual([
      {
        uuid: 'a',
        fieldName: 'field_title',
        source: 'One',
        translation: 'Eins',
      },
      {
        uuid: 'a',
        fieldName: 'field_caption',
        source: '',
        translation: 'Nur auf Deutsch',
      },
    ])
  })
})
