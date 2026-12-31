import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import type { MockScript } from '#blokkli/agent/shared/types'
import {
  openAgentPanel,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import {
  BLOCKS_EDITOR_PATH,
  editorPath,
  openEditor,
  withApp,
} from '../../support/session'
import { openSidebar } from '../../support/sidebar'

const COMPOSITION = seedUuid('paragraph', 'texts-composition')

/**
 * Where the page of the composition starts: zoomed out to half, with the
 * composition in the middle of what the agent's panel leaves of the window.
 */
const START = { offset: { x: 110, y: -100 }, scale: 0.5 }

const SCRIPT: MockScript = [
  { type: 'routing', tools: ['get_composition', 'edit_composition'] },
  { type: 'user', content: 'Rename the second panel.' },
  {
    type: 'agent',
    content: [
      {
        type: 'tool_use',
        id: 'tu_edit',
        name: 'edit_composition',
        input: {
          uuid: COMPOSITION,
          edits: [
            { old_string: 'The second panel.', new_string: 'The last panel.' },
          ],
        },
      },
    ],
  },
  { type: 'agent', content: [{ type: 'text', text: 'Renamed.' }] },
]

type Transform = { x: number; y: number; scale: number }

function transform(page: Page): Promise<Transform> {
  return withApp(page, (app) => ({
    x: app.ui.artboardOffset.value.x,
    y: app.ui.artboardOffset.value.y,
    scale: Math.round(app.ui.artboardScale.value * 1000) / 1000,
  }))
}

/** The artboard's position and zoom, once it no longer moves. */
async function settledTransform(page: Page): Promise<Transform> {
  let last = await transform(page)
  await expect
    .poll(
      async () => {
        await page.waitForTimeout(150)
        const now = await transform(page)
        const same = JSON.stringify(now) === JSON.stringify(last)
        last = now
        return same
      },
      { timeout: 10000 },
    )
    .toBe(true)
  return last
}

/** How much of the block is in the part of the window that shows the page. */
function shownShare(page: Page, uuid: string): Promise<number> {
  return page.evaluate((uuid) => {
    const block = document
      .querySelector(`[data-bk-uuid="${uuid}"]`)!
      .getBoundingClientRect()
    const area = window.__BLOKKLI__!.app!.ui.visibleViewport.value
    const width =
      Math.min(block.right, area.x + area.width) - Math.max(block.x, area.x)
    const height =
      Math.min(block.bottom, area.y + area.height) - Math.max(block.y, area.y)
    return (
      (Math.max(width, 0) * Math.max(height, 0)) / (block.width * block.height)
    )
  }, uuid)
}

/**
 * Resolves when the editor was hidden for a check and is back. Started before
 * what hides it, awaited after.
 */
function hiddenAndBack(page: Page): Promise<void> {
  return page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const ui = window.__BLOKKLI__!.app!.ui
        let wasHidden = false
        const check = () => {
          const isHidden = ui.isAnalyzing.value
          if (wasHidden && !isHidden) {
            resolve()
            return
          }
          wasHidden ||= isHidden
          window.requestAnimationFrame(check)
        }
        check()
      }),
  )
}

/**
 * axe needs the page without the editor around it: for its run the editor is
 * hidden and the artboard taken off the page (`ui.isAnalyzing`). Afterwards
 * the page is where it was, at the zoom it had.
 */
describe('Analyze: the artboard after a check that hides the editor', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let composition: Page
  let unpersisted: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    ;[composition, unpersisted] = await Promise.all([
      openEditor(
        sandbox,
        'Anna Keller',
        editorPath('/en/texts-composition', 'texts-composition'),
        {
          mockScript: SCRIPT,
          localStorage: {
            [`blokkli:artboard:${seedUuid('node', 'texts-composition')}desktop`]:
              JSON.stringify(START),
          },
        },
      ),
      // The setting "Persist position and zoom" is off: it's for the next
      // visit, not for this one.
      openEditor(sandbox, 'Anna Keller', BLOCKS_EDITOR_PATH, {
        localStorage: {
          'blokkli:feature:artboard:settings': JSON.stringify({
            persist: false,
          }),
        },
      }),
    ])
  })

  afterAll(async () => {
    await Promise.all([composition.close(), unpersisted.close()])
  })

  test("the agent's write to a composition in view leaves the page where it is", async () => {
    const page = composition
    await openAgentPanel(page)
    const before = await settledTransform(page)
    expect(before.scale).toBe(START.scale)
    // In view: the agent's scroll to what it changed has nothing to do.
    expect(await shownShare(page, COMPOSITION)).toBeGreaterThan(0.9)

    // The write runs the checks on the composition before and after it.
    await submitAgentPrompt(page, 'Rename the second panel.')
    await waitForAgentReply(page, 'Renamed.')

    expect(await settledTransform(page)).toEqual(before)
  })

  test('a position that is not persisted is kept too', async () => {
    const page = unpersisted
    await openSidebar(page, 'analyze')
    const size = page.viewportSize()!
    await page.mouse.move(size.width / 3, size.height / 2)
    await page.mouse.wheel(0, 900)
    await expect.poll(async () => (await transform(page)).y).toBeLessThan(-300)
    const before = await settledTransform(page)

    const hidden = hiddenAndBack(page)
    await page.locator('[data-test="analyze-run"]').click()
    await hidden

    expect(await settledTransform(page)).toEqual(before)
  })
})
