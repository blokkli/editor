// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  provide,
  ref,
} from 'vue'
import { defineBlokkliFragment } from './defineBlokkliFragment'
import {
  INJECT_EDIT_CONTEXT,
  INJECT_FIELD_USES_PROXY,
  INJECT_FRAGMENT_CONTEXT,
  INJECT_FRAGMENT_TEXTS,
} from '../helpers/injections'
import type { FragmentTextItem } from '../helpers/fragmentTexts'

const UUID = 'f3a1b2c4-0000-4000-8000-000000000001'

/**
 * Mount a fragment component the way <BlokkliFragment> renders it, and return
 * the uuids it registered.
 */
function mountFragment(options: {
  isEditing: boolean
  usesProxy?: boolean
}): string[] {
  const registered: string[] = []

  const Fragment = defineComponent({
    setup() {
      defineBlokkliFragment({ name: 'test' } as never)
      return () => h('div')
    },
  })

  const Parent = defineComponent({
    setup() {
      provide(INJECT_FRAGMENT_CONTEXT, {
        uuid: UUID,
        isEditing: options.isEditing,
      } as never)
      provide(INJECT_EDIT_CONTEXT, {
        dom: {},
        useBlockRegistration: (_dom: unknown, uuid: string) =>
          registered.push(uuid),
      } as never)
      if (options.usesProxy) {
        provide(INJECT_FIELD_USES_PROXY, true)
      }
      return () => h(Fragment)
    },
  })

  const app = createApp(Parent)
  app.mount(document.createElement('div'))
  app.unmount()
  return registered
}

describe('defineBlokkliFragment', () => {
  it('registers the fragment where it is edited', () => {
    expect(mountFragment({ isEditing: true })).toEqual([UUID])
  })

  it("doesn't register it in a preview, which doesn't edit it", () => {
    expect(mountFragment({ isEditing: false })).toEqual([])
  })

  it("doesn't register it where a field in proxy mode renders it as on the site", () => {
    expect(mountFragment({ isEditing: true, usesProxy: true })).toEqual([])
  })
})

describe('defineBlokkliFragment: texts', () => {
  const DEFINITION = {
    name: 'test',
    label: 'Test',
    texts: {
      title: { label: 'Title', default: { en: 'Today', de: 'Heute' } },
    },
  }

  // What the build passes for the definition's texts.
  const DEFAULTS = { title: { default: { en: 'Today', de: 'Heute' } } }

  /**
   * Mount a fragment with the stored texts and the page's language, and
   * return what it renders.
   */
  function mountTexts(
    items: { value: FragmentTextItem[] },
    language: { value: string },
  ): { element: HTMLElement; name: string } {
    let name = ''
    const Fragment = defineComponent({
      setup() {
        const { texts } = defineBlokkliFragment(DEFINITION, DEFAULTS)
        name = texts.title.name
        return () => h('p', texts.title.value)
      },
    })
    const Parent = defineComponent({
      setup() {
        provide(INJECT_FRAGMENT_CONTEXT, {
          uuid: UUID,
          isEditing: false,
          provider: computed(() => ({ language: language.value })),
        } as never)
        provide(
          INJECT_FRAGMENT_TEXTS,
          computed(() => items.value),
        )
        return () => h(Fragment)
      },
    })
    const element = document.createElement('div')
    createApp(Parent).mount(element)
    return { element, name }
  }

  it('shows the stored text in the language, else the default in it', async () => {
    const items = ref<FragmentTextItem[]>([
      { key: 'title', value: 'Now', langcode: 'en' },
    ])
    const language = ref('en')
    const { element, name } = mountTexts(items, language)
    // The module option's default field.
    expect(name).toBe('field_blokkli_fragment_texts:title')
    expect(element.textContent).toBe('Now')

    // A text stored in another language isn't the page's.
    language.value = 'de'
    await nextTick()
    expect(element.textContent).toBe('Heute')

    items.value = [{ key: 'title', value: 'Jetzt', langcode: 'de' }]
    await nextTick()
    expect(element.textContent).toBe('Jetzt')
  })

  it('shows the first default where it is rendered on its own', () => {
    let value = ''
    const Fragment = defineComponent({
      setup() {
        const { texts } = defineBlokkliFragment(DEFINITION, DEFAULTS)
        value = texts.title.value
        return () => h('p')
      },
    })
    createApp(Fragment).mount(document.createElement('div'))
    expect(value).toBe('Today')
  })
})
