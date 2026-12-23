import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Frame, Page } from 'playwright-core'
import { emitEvent } from '../../support/events'
import { countMutations, nextMutation } from '../../support/mutations'
import { selectRadiosOption } from '../../support/options'
import { getPreviewFrame } from '../../support/preview'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { editorPath, openEditor, openPage } from '../../support/session'
import { openSidebar } from '../../support/sidebar'
import { undo } from '../../support/toolbar'

const PATH = '/en/seeded-composition'
const COMPOSITION = seedUuid('paragraph', 'seeded-composition')

/** The path of a seeded node in a preview of its own. */
const previewPath = (path: string, nodeKey: string) =>
  editorPath(path, nodeKey).replace('blokkliEditing', 'blokkliPreview')

/** How many headers of an editorial page the page or the preview shows. */
const headers = (page: Page | Frame) =>
  page.locator('[data-test="host-header"]').count()

/**
 * The options of the page itself, in the preview: the option `header` of an
 * editorial page removes the band with its title.
 *
 * Page lifecycle: one editor page, with the preview's sidebar open. The first
 * test takes its change back.
 */
describe("The page's options in the preview", async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath(PATH, 'seeded-composition'),
    )
  })

  afterAll(async () => {
    await page.close()
  })

  /** Picks the header in the options form, which stores it when it closes. */
  async function storeHeader(value: string) {
    await emitEvent(page, 'select:host')
    await selectRadiosOption(page, 'header', value)
    const stored = nextMutation(page, 'pbUpdateHostOptions')
    await emitEvent(page, 'select:host:unselect')
    await stored
  }

  test('follow the options form, and an undo', async () => {
    await openSidebar(page, 'mobile-preview')
    const frame = await getPreviewFrame(page)
    await expect.poll(() => headers(frame)).toBe(1)

    // The preview follows right away, before Drupal has stored the option.
    const sent = countMutations(page, 'pbUpdateHostOptions')
    await emitEvent(page, 'select:host')
    await selectRadiosOption(page, 'header', 'none')
    await expect.poll(() => headers(frame)).toBe(0)
    expect(sent()).toBe(0)

    const stored = nextMutation(page, 'pbUpdateHostOptions')
    await emitEvent(page, 'select:host:unselect')
    await stored
    await expect.poll(() => headers(page)).toBe(0)
    expect(await headers(frame)).toBe(0)

    await undo(page)
    await expect.poll(() => headers(page)).toBe(1)
    await expect.poll(() => headers(frame)).toBe(1)
  })

  test('show in a preview of its own, and end with it', async () => {
    const preview = await openPage(
      sandbox,
      'Anna Keller',
      previewPath(PATH, 'seeded-composition'),
    )
    await preview.locator(`[data-bk-uuid="${COMPOSITION}"]`).waitFor()
    await expect.poll(() => headers(preview)).toBe(1)

    await storeHeader('none')
    await expect.poll(() => headers(preview)).toBe(0)

    // Another editorial page, opened within the app.
    await preview.evaluate(() => window.useNuxtApp!().$router.push('/en/blank'))
    await preview
      .locator(`[data-bk-uuid="${COMPOSITION}"]`)
      .waitFor({ state: 'detached' })
    await expect.poll(() => headers(preview)).toBe(1)

    // And from one preview to another.
    await preview.evaluate(
      (path) => window.useNuxtApp!().$router.push(path),
      previewPath('/en/blank', 'blank'),
    )
    await expect.poll(() => headers(preview)).toBe(1)
    await preview.evaluate(
      (path) => window.useNuxtApp!().$router.push(path),
      previewPath(PATH, 'seeded-composition'),
    )
    await preview.locator(`[data-bk-uuid="${COMPOSITION}"]`).waitFor()
    await expect.poll(() => headers(preview)).toBe(0)
    await preview.close()
  })
})
