import { describe, it, expect, vi } from 'vitest'
import { computed } from 'vue'
import type { FieldConfig } from '../types/definitions'
import typesProvider from './types'

const config = vi.hoisted(() => ({ maxNestingDepth: null as number | null }))

vi.mock('#blokkli-build/config', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  itemEntityType: 'block',
  get addListMaxNestingDepth() {
    return config.maxNestingDepth
  },
}))

// The page allows a container, the container a section, the section an item.
// The item allows itself.
const FIELDS: Record<string, string[]> = {
  container: ['section'],
  section: ['item'],
  item: ['item'],
}

function field(
  entityType: string,
  entityBundle: string,
  allowedBundles: string[],
): FieldConfig {
  return {
    name: 'field_blocks',
    entityType,
    entityBundle,
    label: 'Blocks',
    cardinality: -1,
    canEdit: true,
    allowedBundles,
  }
}

async function listedBundles(maxNestingDepth: number | null) {
  config.maxNestingDepth = maxNestingDepth
  const adapter = {
    getAllBundles: () =>
      ['container', 'section', 'item', 'unused'].map((id) => ({
        id,
        label: id,
        permissions: [],
      })),
    getFieldConfig: () => [
      field('node', 'page', ['container']),
      ...Object.entries(FIELDS).map(([bundle, allowed]) =>
        field('block', bundle, allowed),
      ),
    ],
  }
  const context = computed(() => ({
    entityType: 'node',
    entityBundle: 'page',
    entityUuid: 'page',
    language: 'en',
  }))
  const types = await typesProvider(
    adapter as never,
    { items: computed(() => []) } as never,
    context as never,
  )
  return types.generallyAvailableBundles.map((v) => v.id)
}

describe('generallyAvailableBundles', () => {
  it('lists bundles at any depth without a limit', async () => {
    expect(await listedBundles(null)).toEqual(['container', 'section', 'item'])
  })

  it('lists only the page level with a limit of 1', async () => {
    expect(await listedBundles(1)).toEqual(['container'])
  })

  it('lists two levels with a limit of 2', async () => {
    expect(await listedBundles(2)).toEqual(['container', 'section'])
  })

  it('lists three levels with a limit of 3', async () => {
    expect(await listedBundles(3)).toEqual(['container', 'section', 'item'])
  })
})
