import { describe, expect, it } from 'vitest'
import { computed, ref } from 'vue'
import {
  createFragmentTexts,
  getFragmentText,
  resolveTextDefault,
  type FragmentTextItem,
} from '.'

describe('resolveTextDefault', () => {
  it("gives the language's default, else the first", () => {
    const definition = { en: 'Today', de: 'Heute' }
    expect(resolveTextDefault(definition, 'de')).toBe('Heute')
    expect(resolveTextDefault(definition, 'fr')).toBe('Today')
    expect(resolveTextDefault(definition, null)).toBe('Today')
    expect(resolveTextDefault('Today', 'de')).toBe('Today')
  })

  it('gives an empty default of the language, not the first', () => {
    expect(resolveTextDefault({ en: 'Note', de: '' }, 'de')).toBe('')
  })
})

describe('getFragmentText', () => {
  const definition = { en: 'Today', de: 'Heute' }

  it('gives the stored text in the language', () => {
    const items: FragmentTextItem[] = [
      { key: 'title', value: 'Now', langcode: 'en' },
    ]
    expect(getFragmentText(items, 'title', definition, 'en')).toBe('Now')
  })

  it("gives the language's default for a text stored in another language", () => {
    // A paragraph without a translation has its source's texts.
    const items: FragmentTextItem[] = [
      { key: 'title', value: 'Now', langcode: 'en' },
    ]
    expect(getFragmentText(items, 'title', definition, 'de')).toBe('Heute')
  })

  it('counts a text without a language, and every text without one', () => {
    expect(
      getFragmentText(
        [{ key: 'title', value: 'Now' }],
        'title',
        definition,
        'de',
      ),
    ).toBe('Now')
    expect(
      getFragmentText(
        [{ key: 'title', value: 'Jetzt', langcode: 'de' }],
        'title',
        definition,
        null,
      ),
    ).toBe('Jetzt')
  })

  it('gives the default for an empty text, and for another key', () => {
    const items: (FragmentTextItem | null)[] = [
      null,
      { key: 'title', value: '', langcode: 'de' },
      { key: 'lead', value: 'Lead', langcode: 'de' },
    ]
    expect(getFragmentText(items, 'title', definition, 'de')).toBe('Heute')
  })
})

describe('createFragmentTexts', () => {
  it('names each text by the field and the key, and reads its value anew', () => {
    const items = ref<FragmentTextItem[]>([])
    const language = ref('en')
    const texts = createFragmentTexts(
      { title: { default: { en: 'Today', de: 'Heute' } } },
      'field_texts',
      () => items.value,
      () => language.value,
    )
    const title = texts.title!
    const shown = computed(() => title.value)
    expect(title.name).toBe('field_texts:title')
    expect(shown.value).toBe('Today')

    items.value = [{ key: 'title', value: 'Now', langcode: 'en' }]
    expect(shown.value).toBe('Now')

    language.value = 'de'
    expect(shown.value).toBe('Heute')
  })

  it('gives no handles without defaults', () => {
    expect(
      createFragmentTexts(
        undefined,
        'field_texts',
        () => [],
        () => null,
      ),
    ).toEqual({})
  })
})
