// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { fragmentBlockBundle, itemEntityType } from '#blokkli-build/config'
import fieldValueProvider, { type TextFieldValue } from './fieldValue'
import type { BlockText } from './types'

const ENTITY_TYPE = 'content'

/**
 * Build a provider whose rendered read always resolves to `rendered`, so any
 * test that gets that string back proves the raw path fell through.
 */
function createProvider(options: {
  textFieldValues?: TextFieldValue[]
  /** Block uuids the mapped state walked. */
  knownBlocks?: string[]
  rendered?: string
  /** The texts of blocks by key (`field_texts:title`), as resolvers give them. */
  blockTexts?: Record<string, BlockText>
}) {
  const rendered = options.rendered ?? '<p>RENDERED</p>'
  const element = document.createElement('div')
  element.innerHTML = rendered

  const knownBlocks = new Set(options.knownBlocks ?? [])

  const directive = {
    findEditableElement: () => element,
    findEditable: () => ({ element, isComponent: false }),
  }
  const state = {
    stateAvailable: { value: true },
    getMappedState: () => ({ textFieldValues: options.textFieldValues }),
    getFieldListItem: (uuid: string) =>
      knownBlocks.has(uuid) ? { uuid, props: {} } : undefined,
    mutatedEntity: { value: {} },
  }
  const types = {
    getEditableField: () => ({ type: 'markup' }),
    getBlockText: (_host: unknown, name: string) => options.blockTexts?.[name],
  }
  const definitions = {
    getProviderDefinition: () => undefined,
    getBlockDefinition: () => undefined,
  }
  const blocks = { getBlock: () => undefined }

  return fieldValueProvider(
    directive as never,
    state as never,
    types as never,
    definitions as never,
    blocks as never,
  )
}

function value(
  uuid: string,
  fieldName: string,
  v: string,
  entityBundle = 'text',
): TextFieldValue {
  return {
    uuid,
    fieldName,
    value: v,
    fieldType: 'markup',
    entityType: itemEntityType,
    entityBundle,
  }
}

describe('getTextFieldValues', () => {
  it("leaves out the texts that a fragment's definition no longer has", () => {
    const rows = [
      value('f1', 'field_texts:title', 'Title', fragmentBlockBundle),
      value('f1', 'field_texts:removed', 'Removed', fragmentBlockBundle),
      value('f1', 'field_other', 'Other', fragmentBlockBundle),
      // A composition's texts all stay: its keys come from the backend too.
      value('c1', 'field_texts:removed', 'Composition', 'composition'),
    ]
    const provider = createProvider({
      textFieldValues: rows,
      blockTexts: {
        'field_texts:title': { key: 'title', label: 'Title' },
      },
    })
    expect(provider.getTextFieldValues().map((row) => row.value)).toEqual([
      'Title',
      'Other',
      'Composition',
    ])
  })
})

describe('readRawValue', () => {
  it('returns the stored value when the adapter exposes it', () => {
    const provider = createProvider({
      textFieldValues: [value('block-1', 'text', '<p>STORED</p>')],
      knownBlocks: ['block-1'],
    })
    expect(
      provider.readRawValue(
        itemEntityType,
        'block-1',
        'text',
        'text',
        'markup',
      ),
    ).toBe('<p>STORED</p>')
  })

  it('reports an empty field as empty even when the block has no stored values at all', () => {
    // Adapters emit a row per NON-EMPTY field, so a block whose text fields are
    // all empty contributes no rows. Inferring coverage from row presence would
    // send it down the rendered path, where a template placeholder
    // (`{{ title || 'Learn more' }}`) reads back as authored content.
    const provider = createProvider({
      textFieldValues: [value('block-other', 'text', '<p>STORED</p>')],
      knownBlocks: ['block-other', 'block-empty'],
      rendered: '<p>Learn more</p>',
    })
    expect(
      provider.readRawValue(
        itemEntityType,
        'block-empty',
        'text',
        'text',
        'markup',
      ),
    ).toBe('')
  })

  it('reports an absent field as empty when a sibling field is present', () => {
    const provider = createProvider({
      textFieldValues: [value('block-1', 'title', 'Titel')],
      knownBlocks: ['block-1'],
    })
    expect(
      provider.readRawValue(
        itemEntityType,
        'block-1',
        'text',
        'text',
        'markup',
      ),
    ).toBe('')
  })

  it("reads a text that isn't stored as its default, which the block shows", () => {
    // A fragment shows the default of its code until an editor changes the
    // text: that is what the agent and the translations must read.
    const provider = createProvider({
      textFieldValues: [value('block-1', 'field_texts:title', 'Stored')],
      knownBlocks: ['block-1'],
      rendered: 'RENDERED',
      blockTexts: {
        'field_texts:subtitle': {
          key: 'subtitle',
          label: 'Subtitle',
          default: 'The default',
        },
        'field_texts:note': { key: 'note', label: 'Note' },
      },
    })
    const read = (name: string) =>
      provider.readRawValue(
        itemEntityType,
        'block-1',
        'blokkli_fragment',
        name,
        'plain',
      )
    expect(read('field_texts:title')).toBe('Stored')
    expect(read('field_texts:subtitle')).toBe('The default')
    // A text without a default (a composition's) is empty.
    expect(read('field_texts:note')).toBe('')

    const isDefault = (name: string, uuid = 'block-1') =>
      provider.isDefaultText(
        { type: itemEntityType, uuid, bundle: 'blokkli_fragment' },
        name,
      )
    expect(isDefault('field_texts:subtitle')).toBe(true)
    expect(isDefault('field_texts:title')).toBe(false)
    expect(isDefault('field_texts:note')).toBe(false)
    // A block the state never walked: nothing tells.
    expect(isDefault('field_texts:subtitle', 'block-2')).toBe(false)
  })

  it('falls back to the rendered value when the adapter exposes an empty array', () => {
    // The Drupal adapter maps missing data to `[]`, so treating an empty array
    // as "raw values are available" would silently serve every field from the
    // DOM — the exact bug this path exists to prevent — with no warning.
    const provider = createProvider({
      textFieldValues: [],
      knownBlocks: ['block-1'],
    })
    expect(
      provider.readRawValue(
        itemEntityType,
        'block-1',
        'text',
        'text',
        'markup',
      ),
    ).toBe('<p>RENDERED</p>')
  })

  it('falls back to the rendered value when the adapter exposes nothing', () => {
    const provider = createProvider({ knownBlocks: ['block-1'] })
    expect(
      provider.readRawValue(
        itemEntityType,
        'block-1',
        'text',
        'text',
        'markup',
      ),
    ).toBe('<p>RENDERED</p>')
  })

  it('falls back to the rendered value for a block the mapped state never walked', () => {
    const provider = createProvider({
      textFieldValues: [value('block-1', 'text', '<p>STORED</p>')],
      knownBlocks: ['block-1'],
    })
    expect(
      provider.readRawValue(
        itemEntityType,
        'block-unwalked',
        'text',
        'text',
        'markup',
      ),
    ).toBe('<p>RENDERED</p>')
  })

  it('treats the host entity as covered, so an absent field reads as empty', () => {
    const provider = createProvider({
      textFieldValues: [value('block-1', 'text', '<p>STORED</p>')],
      knownBlocks: ['block-1'],
    })
    expect(
      provider.readRawValue(ENTITY_TYPE, 'entity-1', 'page', 'lead', 'markup'),
    ).toBe('')
  })
})
