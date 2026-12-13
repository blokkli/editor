import { describe, expect, it } from 'vitest'
import {
  fragmentTextsResolver,
  resolveDefaultIn,
  withFragmentDefaults,
  type FragmentBlockTexts,
  type FragmentTextsResolverContext,
} from '.'
import type { TextFieldValue } from '#blokkli/editor/providers/fieldValue'

const BLOCK = { type: 'paragraph', bundle: 'blokkli_fragment', uuid: 'f1' }

function resolver(overrides: Partial<FragmentTextsResolverContext> = {}) {
  return fragmentTextsResolver({
    fragmentBlockBundle: 'blokkli_fragment',
    itemEntityType: 'paragraph',
    getFragmentName: (uuid) => (uuid === 'f1' ? 'today' : undefined),
    getFragmentDefinition: (name) =>
      name === 'today'
        ? {
            texts: {
              collection: {
                label: { en: 'Collection', de: 'Abfuhr' },
                default: { en: 'Next collection', de: 'Nächste Abfuhr' },
                required: true,
              },
              note: { default: '' },
              intro: { default: '<p>Intro</p>', markup: true },
            },
          }
        : undefined,
    getInterfaceLanguage: () => 'de',
    getContentLanguage: () => 'en',
    ...overrides,
  })
}

describe('fragmentTextsResolver', () => {
  it("gives a fragment block's texts: labels in the interface's language, defaults in the content's", () => {
    expect(resolver()(BLOCK)).toEqual([
      {
        key: 'collection',
        label: 'Abfuhr',
        required: true,
        default: 'Next collection',
      },
      // Without a label, the key.
      { key: 'note', label: 'note', required: false, default: '' },
      // Edited in the backend's rich text form.
      {
        key: 'intro',
        label: 'intro',
        required: false,
        default: '<p>Intro</p>',
        markup: true,
      },
    ])
  })

  it('reads the definition anew: hot reloading changes it', () => {
    let label = 'First'
    const resolve = resolver({
      getFragmentDefinition: () => ({
        texts: { title: { label, default: 'Title' } },
      }),
    })
    expect(resolve(BLOCK)?.[0]?.label).toBe('First')
    label = 'Second'
    expect(resolve(BLOCK)?.[0]?.label).toBe('Second')
  })

  it('gives no texts for a fragment without them', () => {
    expect(resolver({ getFragmentDefinition: () => ({}) })(BLOCK)).toEqual([])
  })

  it("doesn't know other blocks, nor a fragment block without a name", () => {
    const resolve = resolver()
    expect(resolve({ ...BLOCK, bundle: 'text' })).toBeNull()
    expect(resolve({ ...BLOCK, type: 'block_content' })).toBeNull()
    expect(resolve({ ...BLOCK, uuid: 'other' })).toBeNull()
  })
})

describe('resolveDefaultIn', () => {
  it("gives the language's default, else the first, with its language", () => {
    const defaults = { en: 'Today', de: 'Heute' }
    expect(resolveDefaultIn(defaults, 'de')).toEqual({
      value: 'Heute',
      langcode: 'de',
    })
    expect(resolveDefaultIn(defaults, 'fr')).toEqual({
      value: 'Today',
      langcode: 'en',
    })
    // One string is every language's.
    expect(resolveDefaultIn('Blockingen', 'fr')).toEqual({
      value: 'Blockingen',
      langcode: 'fr',
    })
  })
})

describe('withFragmentDefaults', () => {
  const row = (
    uuid: string,
    fieldName: string,
    value: string,
    entityBundle = 'blokkli_fragment',
  ): TextFieldValue => ({
    uuid,
    fieldName,
    value,
    fieldType: 'plain',
    entityType: 'paragraph',
    entityBundle,
    langcode: 'de',
  })
  const fragment: FragmentBlockTexts = {
    uuid: 'f1',
    entityType: 'paragraph',
    entityBundle: 'blokkli_fragment',
    texts: [
      {
        fieldName: 'texts:title',
        markup: false,
        default: { en: 'Title', de: 'Titel' },
      },
      {
        fieldName: 'texts:intro',
        markup: true,
        default: { en: '<p>Intro</p>', de: '<p>Einleitung</p>' },
      },
      { fieldName: 'texts:closing', markup: false, default: { en: 'Bye' } },
      { fieldName: 'texts:note', markup: false, default: '' },
    ],
  }

  it('adds the defaults of the texts that have no row, in the language', () => {
    const rows = [row('f1', 'texts:title', 'Mein Titel')]
    expect(withFragmentDefaults(rows, 'de', [fragment])).toEqual([
      rows[0],
      {
        ...row('f1', 'texts:intro', '<p>Einleitung</p>'),
        fieldType: 'markup',
        isDefault: true,
      },
      // A default that German lacks is the first language's.
      { ...row('f1', 'texts:closing', 'Bye'), langcode: 'en', isDefault: true },
      // An empty default is no text.
    ])
  })

  it("leaves out the keys that a fragment no longer has, nobody else's", () => {
    const rows = [
      row('f1', 'texts:removed', 'Alt'),
      row('c1', 'texts:removed', 'Kompositionstext', 'composition'),
      row('t1', 'field_title', 'Ein Titel', 'title'),
    ]
    const result = withFragmentDefaults(rows, 'de', [fragment])
    expect(result.map((v) => `${v.uuid}:${v.fieldName}`)).toEqual([
      'c1:texts:removed',
      't1:field_title',
      'f1:texts:title',
      'f1:texts:intro',
      'f1:texts:closing',
    ])
  })
})
