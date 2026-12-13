import { describe, expect, it } from 'vitest'
import { fragmentTextsResolver, type FragmentTextsResolverContext } from '.'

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
