import { describe, it, expect } from 'vitest'
import type { TranslationState } from '#blokkli/editor/types/state'
import type { TextFieldValue } from '#blokkli/editor/providers/fieldValue'
import {
  getValueTranslationState,
  hasOtherTranslations,
  needsAutoTranslation,
} from './index'

const translation: TranslationState = {
  isTranslatable: true,
  sourceLanguage: 'en',
  translations: [
    { id: 'en', url: '/en', exists: true, status: true },
    { id: 'de', url: '/de', exists: true, status: true },
    { id: 'fr', url: '/fr', exists: false, status: false },
  ],
}

const block = (...langcodes: string[]) =>
  langcodes.map((langcode) => ({ langcode, isPublished: true }))

describe('hasOtherTranslations', () => {
  it('checks the translations that the page has', () => {
    expect(hasOtherTranslations(translation, null)).toBe(true)
    expect(
      hasOtherTranslations(
        {
          ...translation,
          translations: translation.translations!.filter((v) => v.id !== 'de'),
        },
        null,
      ),
    ).toBe(false)
  })

  it("checks a block's own translations", () => {
    expect(hasOtherTranslations(translation, block('en', 'de'))).toBe(true)
    // Not translated, although the page is.
    expect(hasOtherTranslations(translation, block('en'))).toBe(false)
    expect(hasOtherTranslations(translation, [])).toBe(false)
  })

  it('is false for a page that is not translatable', () => {
    expect(
      hasOtherTranslations({ ...translation, isTranslatable: false }, null),
    ).toBe(false)
    expect(
      hasOtherTranslations(
        { ...translation, isTranslatable: false },
        block('en', 'de'),
      ),
    ).toBe(false)
    expect(
      hasOtherTranslations({ ...translation, sourceLanguage: null }, null),
    ).toBe(false)
  })
})

describe('getValueTranslationState', () => {
  const source = { value: 'Hello' }

  it('is missing without a value of its own', () => {
    expect(getValueTranslationState(source, undefined, 'de', false)).toBe(
      'missing',
    )
    expect(getValueTranslationState(source, { value: '' }, 'de', false)).toBe(
      'missing',
    )
    // The source's fallback.
    expect(
      getValueTranslationState(
        source,
        { value: 'Hello', langcode: 'en' },
        'de',
        true,
      ),
    ).toBe('missing')
    // A copy of the source.
    expect(
      getValueTranslationState(
        source,
        { value: 'Hello', langcode: 'de' },
        'de',
        false,
      ),
    ).toBe('missing')
  })

  it("follows the value's own state", () => {
    const target = { value: 'Hallo', langcode: 'de' }
    expect(
      getValueTranslationState(
        source,
        { ...target, isOutdated: true },
        'de',
        false,
      ),
    ).toBe('outdated')
    // The block is outdated, but not this value.
    expect(
      getValueTranslationState(
        source,
        { ...target, isOutdated: false },
        'de',
        true,
      ),
    ).toBe('translated')
  })

  it('counts a default as translating a default', () => {
    const sourceDefault = { value: 'Hello', isDefault: true }
    // The target language's own default, also when it reads the same.
    for (const value of ['Hallo', 'Hello']) {
      expect(
        getValueTranslationState(
          sourceDefault,
          { value, langcode: 'de', isDefault: true },
          'de',
          true,
        ),
      ).toBe('translated')
    }
    // A text of the source's own: the default translates nothing.
    expect(
      getValueTranslationState(
        source,
        { value: 'Hallo', langcode: 'de', isDefault: true },
        'de',
        false,
      ),
    ).toBe('missing')
    // A default that the target language lacks: the first one's.
    expect(
      getValueTranslationState(
        sourceDefault,
        { value: 'Hello', langcode: 'en', isDefault: true },
        'de',
        false,
      ),
    ).toBe('missing')
    // A text of the target's own translates the source's default.
    expect(
      getValueTranslationState(
        sourceDefault,
        { value: 'Hallo', langcode: 'de', isOutdated: false },
        'de',
        true,
      ),
    ).toBe('translated')
  })

  it("follows the block's state when the adapter doesn't say", () => {
    // Without a language, the value is the target's own.
    expect(
      getValueTranslationState(source, { value: 'Hallo' }, 'de', true),
    ).toBe('outdated')
    expect(
      getValueTranslationState(source, { value: 'Hallo' }, 'de', false),
    ).toBe('translated')
  })
})

describe('needsAutoTranslation', () => {
  const value = (fieldName: string, value: string): TextFieldValue => ({
    uuid: 'a',
    fieldName,
    value,
    fieldType: 'plain',
    entityType: 'paragraph',
    entityBundle: 'composition',
  })
  const translated = (fieldName: string) => ({
    ...value(fieldName, 'Hallo'),
    langcode: 'de',
    isOutdated: false,
  })

  it('translates a text of a field of texts that is missing or outdated', () => {
    const source = value('field_texts:title', 'Hello')
    expect(needsAutoTranslation(source, undefined, 'de', false)).toBe(true)
    expect(
      needsAutoTranslation(
        source,
        { ...translated('field_texts:title'), isOutdated: true },
        'de',
        false,
      ),
    ).toBe(true)
    expect(
      needsAutoTranslation(source, translated('field_texts:title'), 'de', true),
    ).toBe(false)
  })

  it("never replaces a fragment's default that translates a default", () => {
    const source = { ...value('field_texts:title', 'Hello'), isDefault: true }
    const germanDefault = {
      ...value('field_texts:title', 'Hallo'),
      langcode: 'de',
      isDefault: true,
    }
    expect(needsAutoTranslation(source, germanDefault, 'de', true)).toBe(false)
    // A default that German lacks is translated.
    expect(
      needsAutoTranslation(source, { ...source, langcode: 'en' }, 'de', false),
    ).toBe(true)
  })

  it('translates every other value', () => {
    expect(
      needsAutoTranslation(
        value('field_title', 'Hello'),
        translated('field_title'),
        'de',
        false,
      ),
    ).toBe(true)
  })
})
