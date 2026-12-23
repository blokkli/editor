import { setup, url } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import type { Page } from 'playwright-core'
import { runAgentTool } from '../../support/agent'
import { selectBlock } from '../../support/blocks'
import {
  closeComplexOption,
  complexOptionOverlay,
} from '../../support/complexOptions'
import { recordHydrationMessages } from '../../support/hydration'
import { clickItemAction } from '../../support/itemActions'
import { nextMutation } from '../../support/mutations'
import { getPreviewFrame } from '../../support/preview'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { selectedUuids } from '../../support/selection'
import { openSidebar } from '../../support/sidebar'
import {
  editorPath,
  openAnonymousPage,
  openEditor,
} from '../../support/session'
import { measuredFor } from '../../../../src/modules/composition/runtime/shared/measured'

const PATH = '/en/seeded-composition'

const SOURCE = readFileSync(
  new URL('../../content/compositions/seeded.composition', import.meta.url),
  'utf8',
)

const CHILDREN = {
  picture: seedUuid('paragraph', 'seeded-picture'),
  more: seedUuid('paragraph', 'seeded-more'),
}

/**
 * A composition from the bake (content/nodes/seeded-composition.yml): its
 * source is compiled and signed with the environment's key before the seed
 * (.ddev/compile-compositions.sh), and its image and link are paragraphs of the
 * content files.
 *
 * Page lifecycle: an anonymous page for the server's HTML, then one editor
 * page for the other tests, which the last three change.
 */
describe('composition: seeded', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  beforeAll(() => {
    resetSandbox(sandbox)
  })

  test('renders on the server, signed, with its paragraphs', async () => {
    const page = await openAnonymousPage(sandbox, { public: true })
    const messages = recordHydrationMessages(page)
    const response = await page.goto(url(PATH), { waitUntil: 'hydration' })
    expect(response?.status()).toBe(200)
    const html = (await response?.text()) ?? ''

    // Its rules come only with a verified signature.
    const scope = /data-bkc="([^"]+)"/.exec(html)?.[1]
    expect(scope).toBeTruthy()
    expect(html).toMatch(
      new RegExp(
        `<style[^>]*>[^<]*\\[data-bkc="${scope}"\\] \\.title-${scope}\\b`,
      ),
    )
    expect(html).toContain('A seeded composition')
    expect(html).toContain('data-bkc-child="picture"')
    expect(html).toContain('data-bkc-child="more"')
    expect(html).toContain('More')

    await expect
      .poll(() => page.locator('[data-bkc-child="picture"] img').count())
      .toBe(1)
    // The bake measured nothing: its image is as wide as the frame (`wide`),
    // uncropped, and loads lazily.
    expect(
      await page
        .locator('[data-bkc-child="picture"] img')
        .evaluate((img) => [
          img.getAttribute('sizes'),
          img.getAttribute('loading'),
        ]),
    ).toEqual([
      '(min-width: 1296px) 1200px, (min-width: 1024px) calc(100vw - 96px), (min-width: 768px) calc(100vw - 64px), calc(100vw - 32px)',
      'lazy',
    ])
    // Its tabs link their triggers and panels with ids from useId(), which
    // must be the same on the server and in the browser. Vue reports ids that
    // differ at hydration, and so does the E2E build (Nuxt's `debug.hydration`,
    // sandbox/frontend/nuxt.config.ts).
    const controls = await page
      .locator('[data-bkc] [data-part="trigger"]')
      .first()
      .getAttribute('aria-controls')
    expect(
      await page.locator(`[id="${controls}"]`).getAttribute('data-part'),
    ).toBe('panel')
    expect(messages).toEqual([])
    await page.close()
  })

  let page: Page

  afterAll(async () => {
    await page?.close()
  })

  test('in the editor, its image and link are blocks', async () => {
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath(PATH, 'seeded-composition'),
    )
    for (const [key, uuid] of Object.entries(CHILDREN)) {
      const child = page.locator(`[data-bkc-child="${key}"]`)
      await expect.poll(() => child.getAttribute('data-bk-uuid')).toBe(uuid)
      expect(
        await child.evaluate(
          (el, uuid) =>
            window.__BLOKKLI__!.app!.dom.registeredBlocks.value[uuid] === el,
          uuid,
        ),
      ).toBe(true)
      await selectBlock(page, uuid)
      await expect.poll(() => selectedUuids(page)).toEqual([uuid])
    }
  })

  test("its stored source belongs to it, its paragraphs' values come beside it", async () => {
    await openSidebar(page, 'test-cases')
    // Stored beside the signed output by the bake, loaded on its own.
    const read = await runAgentTool(page, 'get_composition', {
      uuid: seedUuid('paragraph', 'seeded-composition'),
    })
    expect(read.notice).toBeUndefined()
    expect(read.source).toContain('A seeded composition')
    expect(read.source).toMatch(/<ParagraphImage key="picture"[^>]*\/>/)
    expect(read.source).toMatch(/<ParagraphLink key="more"[^>]*\/>/)
    expect(read.paragraphs).toEqual({
      picture: {
        contentFields: {
          field_media: { entityType: 'media', entityId: expect.any(String) },
        },
      },
      more: {
        contentFields: {
          field_link: expect.stringMatching(/^entity:node\/\d+$/),
          field_title: 'More',
        },
      },
    })
  })

  test('compiled again, its image is measured', async () => {
    const uuid = seedUuid('paragraph', 'seeded-composition')
    const image = page.locator('[data-bkc-child="picture"] img')
    const loading = () =>
      image.evaluate((img) => [
        img.getAttribute('loading'),
        img.getAttribute('fetchpriority'),
      ])
    expect(await loading()).toEqual(['lazy', null])

    await selectBlock(page, uuid)
    await clickItemAction(page, 'edit')
    const overlay = complexOptionOverlay(page, 'composition')
    const images = overlay.locator('[data-test="composition-images"]')
    await expect
      .poll(() => images.getAttribute('data-test-state'))
      .toBe('unmeasured')
    const button = overlay.locator('[data-test="composition-compile"]')
    await expect.poll(() => button.isDisabled()).toBe(false)

    const stored = nextMutation(
      page,
      'pbUpdateParagraphOption',
      (variables) => variables.uuid === uuid,
    )
    await button.click()
    const value = JSON.parse((await stored).value)
    expect(value.measured.for).toBe(measuredFor(value.signature))
    expect(Object.keys(value.measured.images)).toEqual(['picture'])
    await expect
      .poll(() => images.getAttribute('data-test-state'))
      .toBe('measured')
    await closeComplexOption(page, 'composition')

    // The first block, its image in the first screen: loaded with the page,
    // and first.
    await expect.poll(loading).toEqual(['eager', 'high'])
  })

  test('a changed source keeps them', async () => {
    const uuid = seedUuid('paragraph', 'seeded-composition')
    const { version } = await runAgentTool(page, 'get_composition', { uuid })
    const result = await runAgentTool(page, 'update_composition', {
      uuid,
      version,
      source: SOURCE.replace('A seeded composition', 'A changed composition'),
    })
    expect(result).toMatchObject({ success: true })

    await expect
      .poll(() => page.locator('[data-bkc] h2').textContent())
      .toBe('A changed composition')
    for (const [key, uuid] of Object.entries(CHILDREN)) {
      expect(
        await page
          .locator(`[data-bkc-child="${key}"]`)
          .getAttribute('data-bk-uuid'),
      ).toBe(uuid)
    }
  })

  test('the responsive preview shows a changed source', async () => {
    await openSidebar(page, 'mobile-preview')
    const frame = await getPreviewFrame(page)
    const title = () => frame.locator('[data-bkc] h2').textContent()
    await expect.poll(title).toBe('A changed composition')

    const result = await runAgentTool(page, 'edit_composition', {
      uuid: seedUuid('paragraph', 'seeded-composition'),
      edits: [
        { old_string: 'A changed composition', new_string: 'Changed again' },
      ],
    })
    expect(result).toMatchObject({ success: true })
    await expect.poll(title).toBe('Changed again')
  })
})
