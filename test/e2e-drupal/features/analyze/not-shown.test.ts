import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import { emitEvent } from '../../support/events'
import { dismissMessages } from '../../support/overlays'
import { registeredAs } from '../../support/pager'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { selectedUuids } from '../../support/selection'
import { editorPath, openEditor } from '../../support/session'
import {
  analyzeResult,
  expandAnalyzeNodes,
  openSidebar,
} from '../../support/sidebar'

// The page "Pager" (content/nodes/pager.yml): its first gallery, a slider,
// has three images. The second one's media has no alt text.
const IMAGES = [1, 2, 3].map((i) => seedUuid('paragraph', `pager-image-${i}`))

/**
 * A field in proxy mode shows one of its blocks while editing, and renders the
 * other ones out of sight. The analyzers read those too: what they find in one
 * doesn't depend on which block the field shows. Such a finding has no place
 * on the page, so it points to the block's page in the field's band.
 */
describe('Analyze — a block that its field does not show', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  const missingResult = () =>
    analyzeResult(page, 'blokkli:image-alt-text:missing', 'violation')

  /** What the highlights of the images without an alt text are drawn on. */
  function highlights(): Promise<{ uuid?: string; on?: string }[]> {
    return page.evaluate(() =>
      window
        .__BLOKKLI__!.app!.plugins.get('highlight')
        .filter((item) =>
          item.id?.startsWith('blokkli:image-alt-text:missing_____'),
        )
        .map((item) => ({
          uuid: item.uuid,
          on: item.element?.dataset.test ?? item.element?.tagName,
        })),
    )
  }

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/pager', 'pager'),
    )
    await openSidebar(page, 'analyze')
  })

  afterAll(async () => {
    await page.close()
  })

  afterEach(async () => {
    await emitEvent(page, 'select:unselect')
    await dismissMessages(page)
  })

  test('an image without an alt text is reported while the gallery shows another one', async () => {
    // The gallery shows its first image, which has an alt text.
    expect(await registeredAs(page, IMAGES[0]!)).toBe('block')
    expect(await registeredAs(page, IMAGES[1]!)).toBe('page')

    await expect.poll(() => missingResult().count()).toBe(1)

    // Its highlight is on its page in the band: the image itself has no place.
    await expect
      .poll(async () =>
        (await highlights()).filter((item) => item.uuid === IMAGES[1]),
      )
      .toEqual([{ uuid: IMAGES[1], on: 'field-pager-page' }])
  })

  test('pressing its row shows the image', async () => {
    const row = missingResult()
    await expect.poll(() => row.count()).toBe(1)
    await expandAnalyzeNodes(row)
    // The first gallery's image is the first one on the page.
    await row.locator('[data-test="analyze-target-button"]').first().click()

    await expect.poll(() => selectedUuids(page)).toEqual([IMAGES[1]])
    await expect.poll(() => registeredAs(page, IMAGES[1]!)).toBe('block')

    // Still reported, now where the image is: the only shown image without
    // an alt text.
    await expect
      .poll(async () =>
        (await highlights()).filter((item) => item.on === 'IMG'),
      )
      .toHaveLength(1)
    expect(
      (await highlights()).filter((item) => item.uuid === IMAGES[1]),
    ).toEqual([])
  })
})
