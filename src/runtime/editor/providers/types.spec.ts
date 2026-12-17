import { describe, it, expect } from 'vitest'
import { computed } from 'vue'
import typesProvider, { type BlockTextsResolver } from './types'

const COMPOSITION = { type: 'paragraph', bundle: 'composition', uuid: 'c1' }
const OTHER_COMPOSITION = { ...COMPOSITION, uuid: 'c2' }
const FRAGMENT = { type: 'paragraph', bundle: 'blokkli_fragment', uuid: 'f1' }

const TITLE = {
  name: 'field_title',
  entityType: 'paragraph',
  entityBundle: 'composition',
  label: 'Title',
  type: 'plain',
  required: false,
  maxLength: 255,
}

const FRAGMENT_NAME = {
  ...TITLE,
  name: 'field_blokkli_fragment_name',
  entityBundle: 'blokkli_fragment',
  label: 'Name',
}

/**
 * The composition has a plain title and a field of texts, which takes markup
 * texts unless `markup` is false. The resolver knows the texts of the
 * composition "c1" only. The fragment has a plain name and a field of texts.
 */
async function createProvider(
  options: {
    readOnly?: boolean
    markup?: boolean
    resolver?: BlockTextsResolver
  } = {},
) {
  const adapter = {
    getAllBundles: () => Promise.resolve([]),
    getFieldConfig: () => Promise.resolve([]),
    getEditableFieldConfig: () => Promise.resolve([TITLE, FRAGMENT_NAME]),
    getTextsFieldConfig: () =>
      Promise.resolve([
        {
          name: 'field_texts',
          entityType: 'paragraph',
          entityBundle: 'composition',
          label: 'Texts',
          maxLength: 20000,
          markup: options.markup ?? true,
          readOnly: options.readOnly,
        },
        {
          name: 'field_blokkli_fragment_texts',
          entityType: 'paragraph',
          entityBundle: 'blokkli_fragment',
          label: 'Texts',
          maxLength: 20000,
          markup: true,
        },
      ]),
  }
  const context = computed(() => ({
    entityType: 'node',
    entityBundle: 'page',
    entityUuid: 'page',
    language: 'en',
  }))
  const types = await typesProvider(
    adapter as never,
    { items: { value: [] } } as never,
    context as never,
  )
  types.addBlockTextsResolver(
    options.resolver ??
      ((block) =>
        block.uuid === 'c1'
          ? [
              { key: 'title', label: 'Heading' },
              { key: 'intro', label: 'Intro', markup: true, required: true },
            ]
          : null),
  )
  return types
}

describe('getBlockText', () => {
  it('finds a text of the block by its name, as the resolver gives it', async () => {
    const types = await createProvider()
    expect(types.getBlockText(COMPOSITION, 'field_texts:intro')).toEqual({
      key: 'intro',
      label: 'Intro',
      markup: true,
      required: true,
    })
  })

  it("finds nothing for a field, another field's text or one the block doesn't have", async () => {
    const types = await createProvider()
    expect(types.getBlockText(COMPOSITION, 'field_title')).toBeUndefined()
    expect(types.getBlockText(COMPOSITION, 'field_other:title')).toBeUndefined()
    expect(types.getBlockText(COMPOSITION, 'field_texts:lead')).toBeUndefined()
  })
})

describe('getEditableField', () => {
  it('finds a field by its bundle', async () => {
    const types = await createProvider()
    expect(types.getEditableField(COMPOSITION, 'field_title')).toEqual(TITLE)
  })

  it('finds a text of the block', async () => {
    const types = await createProvider()
    expect(types.getEditableField(COMPOSITION, 'field_texts:title')).toEqual({
      name: 'field_texts:title',
      entityType: 'paragraph',
      entityBundle: 'composition',
      label: 'Heading',
      type: 'plain',
      required: false,
      maxLength: 20000,
    })
    expect(types.getEditableField(COMPOSITION, 'field_texts:intro')).toEqual({
      name: 'field_texts:intro',
      entityType: 'paragraph',
      entityBundle: 'composition',
      label: 'Intro',
      type: 'frame',
      required: true,
      maxLength: 20000,
    })
  })

  it('makes a markup text read-only on a field without markup texts', async () => {
    const types = await createProvider({ markup: false })
    expect(
      types.getEditableField(COMPOSITION, 'field_texts:intro'),
    ).toMatchObject({ type: 'frame', readOnly: true })
    expect(
      types.getEditableField(COMPOSITION, 'field_texts:title')?.readOnly,
    ).toBeUndefined()
  })

  it("doesn't find a text the block doesn't have", async () => {
    const types = await createProvider()
    expect(
      types.getEditableField(COMPOSITION, 'field_texts:missing'),
    ).toBeUndefined()
    expect(
      types.getEditableField(OTHER_COMPOSITION, 'field_texts:title'),
    ).toBeUndefined()
    expect(
      types.getEditableField(COMPOSITION, 'field_title:title'),
    ).toBeUndefined()
  })

  it("doesn't find the field of texts itself", async () => {
    const types = await createProvider()
    expect(types.getEditableField(COMPOSITION, 'field_texts')).toBeUndefined()
  })

  it('passes on that the field of texts is read-only', async () => {
    const types = await createProvider({ readOnly: true })
    expect(
      types.getEditableField(COMPOSITION, 'field_texts:title')?.readOnly,
    ).toBe(true)
  })

  it('leaves out keys against the pattern', async () => {
    const types = await createProvider({
      resolver: () => [
        { key: '__proto__', label: 'Proto' },
        { key: 'Title', label: 'Title' },
        { key: 'ok', label: 'OK' },
      ],
    })
    expect(
      types.getEditableField(COMPOSITION, 'field_texts:__proto__'),
    ).toBeUndefined()
    expect(types.getEditableField(COMPOSITION, 'field_texts:ok')).toBeDefined()
  })
})

describe('getEditableFields', () => {
  it("lists the bundle's fields and the block's texts", async () => {
    const types = await createProvider()
    expect(types.getEditableFields(COMPOSITION).map((v) => v.name)).toEqual([
      'field_title',
      'field_texts:title',
      'field_texts:intro',
    ])
    expect(
      types.getEditableFields(OTHER_COMPOSITION).map((v) => v.name),
    ).toEqual(['field_title'])
  })
})

describe('resolvers', () => {
  it('ask the first that knows the block, until removed', async () => {
    const first: BlockTextsResolver = (block) =>
      block.uuid === 'c1' ? [{ key: 'first', label: 'First' }] : null
    const types = await createProvider({ resolver: first })
    types.addBlockTextsResolver(() => [{ key: 'second', label: 'Second' }])

    expect(types.getEditableFields(COMPOSITION).map((v) => v.name)).toEqual([
      'field_title',
      'field_texts:first',
    ])
    expect(
      types.getEditableFields(OTHER_COMPOSITION).map((v) => v.name),
    ).toEqual(['field_title', 'field_texts:second'])

    types.removeBlockTextsResolver(first)
    expect(types.getEditableFields(COMPOSITION).map((v) => v.name)).toEqual([
      'field_title',
      'field_texts:second',
    ])
  })

  it('are not asked for a bundle without a field of texts', async () => {
    const types = await createProvider({
      resolver: () => [{ key: 'title', label: 'Title' }],
    })
    const text = { type: 'paragraph', bundle: 'text', uuid: 't1' }
    expect(types.getEditableFields(text)).toEqual([])
    expect(types.getEditableField(text, 'field_texts:title')).toBeUndefined()
  })
})

describe('a fragment', () => {
  it('edits its texts, none of its fields', async () => {
    const types = await createProvider({
      resolver: (block) =>
        block.uuid === 'f1' ? [{ key: 'title', label: 'Title' }] : null,
    })
    expect(
      types.getEditableField(FRAGMENT, 'field_blokkli_fragment_name'),
    ).toBeUndefined()
    expect(
      types.editableFieldConfig.forName(
        'paragraph',
        'blokkli_fragment',
        'field_blokkli_fragment_name',
      ),
    ).toBeUndefined()
    expect(types.getEditableFields(FRAGMENT).map((v) => v.name)).toEqual([
      'field_blokkli_fragment_texts:title',
    ])
  })
})
