// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { createApp, h, nextTick } from 'vue'
import type { CompositionText } from '../../types'
import TextSpan from '../TextSpan'
import { markedName, renderedTexts, textProp } from './texts'

const words = new Map([
  ['title', { value: 'Hello' }],
  ['constructor', { value: 'Any key' }],
  ['intro', { value: '<p>Raw</p><script>x</script>', processed: '<p>Raw</p>' }],
  ['outro', { value: '<p>Stored</p>', processed: null }],
])

describe('the texts of the paragraph', () => {
  const texts = renderedTexts(words, 'field_texts')

  it('give their words, a missing one empty, never a member of Object', () => {
    expect(texts.get('title')).toBe('Hello')
    expect(texts.get('constructor')).toBe('Any key')
    expect(texts.get('missing')).toBe('')
    expect(renderedTexts(new Map(), 'field_texts').get('toString')).toBe('')
  })

  it('give a markup text the filtered HTML only, never the stored value', () => {
    expect(texts.html('intro')).toBe('<p>Raw</p>')
    expect(texts.html('outro')).toBe('')
    expect(texts.html('title')).toBe('')
    expect(texts.html('missing')).toBe('')
  })

  it('mark an element whose whole content is a text', () => {
    expect(markedName(texts, [{ kind: 'reference', key: 'title' }])).toBe(
      'field_texts:title',
    )
    expect(markedName(texts, [{ kind: 'markup', key: 'intro' }])).toBe(
      'field_texts:intro',
    )
    expect(markedName(texts, [{ kind: 'text', text: 'Literal' }])).toBe(
      undefined,
    )
    expect(
      markedName(texts, [
        { kind: 'reference', key: 'title' },
        { kind: 'text', text: '!' },
      ]),
    ).toBe(undefined)
  })

  it('give a text prop its words and name, a literal no name', () => {
    expect(textProp(texts, undefined, 'title')).toEqual({
      name: 'field_texts:title',
      value: 'Hello',
    })
    expect(textProp(texts, 'Fixed', undefined)).toEqual({ value: 'Fixed' })
    expect(textProp(texts, undefined, undefined)).toBeUndefined()
  })

  it('mark nothing without the field of texts', () => {
    const unmarked = renderedTexts(words, '')
    expect(markedName(unmarked, [{ kind: 'reference', key: 'title' }])).toBe(
      undefined,
    )
    expect(textProp(unmarked, undefined, 'title')).toEqual({ value: 'Hello' })
  })
})

describe('TextSpan', () => {
  /** The span it renders, with the name the editable directive got. */
  async function render(text: CompositionText | undefined) {
    const root = document.createElement('div')
    const app = createApp({ render: () => h(TextSpan, { text }) })
    app.directive('blokkli-editable', {
      mounted(el: HTMLElement, binding) {
        el.dataset.editable = binding.value?.name
      },
    })
    app.mount(root)
    await nextTick()
    return root
  }

  it('marks a text of the paragraph', async () => {
    const root = await render({ name: 'field_texts:tab', value: 'Tab' })
    expect(root.innerHTML).toBe(
      '<span data-editable="field_texts:tab">Tab</span>',
    )
  })

  it('shows a literal unmarked, and nothing without a text', async () => {
    expect((await render({ value: 'Fixed' })).innerHTML).toBe(
      '<span>Fixed</span>',
    )
    expect((await render(undefined)).innerHTML).toBe('<!---->')
  })
})
