import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { FileCache } from '../FileCache'
import type { ModuleHelper } from '../ModuleHelper'
import { FeatureCollector } from './Features'

function feature(id: string, label = id): string {
  return `<template><div /></template>
<script setup lang="ts">
defineBlokkliFeature({ id: '${id}', label: '${label}', icon: 'bk_mdi_add' })
</script>
`
}

describe('FeatureCollector', () => {
  let root: string
  // The four places a feature comes from.
  let builtin: string
  let project: string
  let imported: string
  let fromModule: string
  // Files of a feature that aren't the feature.
  let nested: string
  let types: string

  function write(path: string, contents: string): string {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, contents)
    return path
  }

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'blokkli-features-'))
    builtin = write(
      join(root, 'module/runtime/editor/features/history/index.vue'),
      feature('history'),
    )
    project = write(
      join(root, 'project/blokkli/features/demo/index.vue'),
      feature('demo'),
    )
    imported = write(
      join(root, 'project/app/custom/Imported.vue'),
      feature('imported'),
    )
    fromModule = write(
      join(root, 'other-module/features/agent/index.vue'),
      feature('agent'),
    )
    nested = write(
      join(root, 'project/blokkli/features/demo/Part/index.vue'),
      '<template><div /></template>',
    )
    types = write(
      join(root, 'module/runtime/editor/features/history/types.ts'),
      'export type Foo = string',
    )
  })

  afterAll(() => {
    rmSync(root, { recursive: true, force: true })
  })

  async function collect(): Promise<{
    collector: FeatureCollector
    fileCache: FileCache
    ids: () => string[]
  }> {
    const fileCache = new FileCache()
    const helper = {
      options: {
        // A path of the project's config, and a module's absolute one.
        featureImports: ['./custom/*.vue', fromModule],
      },
      paths: { srcDir: join(root, 'project/app') },
      resolvers: {
        module: { resolve: (path: string) => join(root, 'module', path) },
        root: { resolve: (path: string) => join(root, 'project', path) },
      },
      fileCache,
    } as unknown as ModuleHelper
    const collector = new FeatureCollector(helper)
    await collector.init()
    return {
      collector,
      fileCache,
      ids: () =>
        collector
          .getEnabledFeatures()
          .map((v) => v.id)
          .sort(),
    }
  }

  /** What the watcher does with a file that changed on disk. */
  async function change(
    path: string,
    contents: string,
    { collector, fileCache }: Awaited<ReturnType<typeof collect>>,
  ) {
    writeFileSync(path, contents)
    fileCache.handleWatchEvent('change', path)
    return collector.handleWatchEvent('change', path)
  }

  test('collects the features of the module, the project and the imports', async () => {
    const { ids, collector } = await collect()
    expect(ids()).toEqual(['agent', 'demo', 'history', 'imported'])
    expect(collector.files.size).toBe(4)
  })

  test.each([
    ['the module', () => builtin, 'history'],
    ["the project's blokkli folder", () => project, 'demo'],
    ["an import of the project's config", () => imported, 'imported'],
    ["a module's import", () => fromModule, 'agent'],
  ])('keeps a feature of %s when its file changes', async (_, path, id) => {
    const collected = await collect()
    const result = await change(path(), feature(id, 'Changed'), collected)

    expect(result.hasChanged).toBe(true)
    expect(collected.ids()).toEqual(['agent', 'demo', 'history', 'imported'])
    expect(
      collected.collector.getEnabledFeatures().find((v) => v.id === id)
        ?.definition.label,
    ).toBe('Changed')

    await change(path(), feature(id), collected)
  })

  test("doesn't take a feature's other files for features", async () => {
    const collected = await collect()

    for (const path of [nested, types]) {
      expect(await collected.collector.applies(path)).toBe(false)
      expect(
        (await collected.collector.handleWatchEvent('add', path)).hasChanged,
      ).toBe(false)
      expect(
        (await collected.collector.handleWatchEvent('change', path)).hasChanged,
      ).toBe(false)
    }
    expect(collected.collector.files.size).toBe(4)
  })

  test('adds a feature that is new, and removes one that is deleted', async () => {
    const collected = await collect()
    const added = write(
      join(root, 'project/blokkli/features/added/index.vue'),
      feature('added'),
    )

    expect(
      (await collected.collector.handleWatchEvent('add', added)).hasChanged,
    ).toBe(true)
    expect(collected.ids()).toContain('added')

    rmSync(added)
    expect(
      (await collected.collector.handleWatchEvent('unlink', added)).hasChanged,
    ).toBe(true)
    expect(collected.ids()).toEqual(['agent', 'demo', 'history', 'imported'])
  })
})
