import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import type { MockScript } from '#blokkli/agent/shared/types'
import {
  answerAgentQuestion,
  openAgentPanel,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
import { emitEvent } from '../../support/events'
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
  revertAllChanges,
  withApp,
} from '../../support/session'
import { openSidebar } from '../../support/sidebar'

const COMPOSITION = seedUuid('paragraph', 'texts-composition')
const WIDE_COMPOSITION = seedUuid('paragraph', 'seeded-composition')
const ASKED_ABOUT = seedUuid('paragraph', 'flip-composition')

/**
 * Where the page of the composition starts: zoomed out to half, with the
 * composition in the middle of what the agent's panel leaves of the window.
 */
const START = { offset: { x: 110, y: -100 }, scale: 0.5 }

/**
 * The agent edits the composition, which runs the checks on it before and
 * after the write, and with `look` takes a picture of it in the same response.
 * The editor scrolls to what a tool changed, and to what one read.
 */
function script(uuid: string, look = false): MockScript {
  return [
    {
      type: 'routing',
      tools: ['get_composition', 'edit_composition', 'take_screenshot'],
    },
    { type: 'user', content: 'Rename the second panel.' },
    {
      type: 'agent',
      content: [
        {
          type: 'tool_use',
          id: 'tu_edit',
          name: 'edit_composition',
          input: {
            uuid,
            edits: [
              {
                old_string: 'The second panel.',
                new_string: 'The last panel.',
              },
            ],
          },
        },
        ...(look
          ? [
              {
                type: 'tool_use' as const,
                id: 'tu_look',
                name: 'take_screenshot',
                input: { devices: ['phone'], paragraph: uuid, screens: 1 },
              },
            ]
          : []),
      ],
    },
    { type: 'agent', content: [{ type: 'text', text: 'Renamed.' }] },
  ]
}

/** The agent asks about a paragraph: the editor selects it and scrolls to it. */
const QUESTION: MockScript = [
  { type: 'user', content: 'Which one?' },
  {
    type: 'agent',
    content: [
      {
        type: 'tool_use',
        id: 'tu_ask',
        name: 'ask_question',
        input: {
          questions: [
            {
              header: 'This one',
              question: 'Keep this one?',
              options: [{ label: 'Yes' }, { label: 'No' }],
              multiSelect: false,
              paragraphUuids: [ASKED_ABOUT],
            },
          ],
        },
      },
    ],
  },
  { type: 'agent', content: [{ type: 'text', text: 'Fine.' }] },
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

/**
 * How much of the block is in the part of the window that shows the page: of
 * the block, and of what that part can show of it (a block that is larger
 * can't be shown whole).
 */
function shown(
  page: Page,
  uuid: string,
): Promise<{ ofBlock: number; ofWhatFits: number }> {
  return page.evaluate((uuid) => {
    const block = document
      .querySelector(`[data-bk-uuid="${uuid}"]`)!
      .getBoundingClientRect()
    const area = window.__BLOKKLI__!.app!.ui.visibleViewport.value
    const width = Math.max(
      Math.min(block.right, area.x + area.width) - Math.max(block.x, area.x),
      0,
    )
    const height = Math.max(
      Math.min(block.bottom, area.y + area.height) - Math.max(block.y, area.y),
      0,
    )
    return {
      ofBlock: (width * height) / (block.width * block.height),
      ofWhatFits:
        (width * height) /
        (Math.min(block.width, area.width) *
          Math.min(block.height, area.height)),
    }
  }, uuid)
}

/**
 * Moves the page up or down, so that this share of the block's height is in
 * view at the bottom of the part of the window that shows the page. Below 0,
 * the block is out of view.
 */
async function showAtBottom(
  page: Page,
  uuid: string,
  share: number,
): Promise<Transform> {
  const y = await page.evaluate(
    ({ uuid, share }) => {
      const block = document
        .querySelector(`[data-bk-uuid="${uuid}"]`)!
        .getBoundingClientRect()
      const ui = window.__BLOKKLI__!.app!.ui
      const area = ui.visibleViewport.value
      return Math.round(
        ui.artboardOffset.value.y +
          area.y +
          area.height -
          share * block.height -
          block.y,
      )
    },
    { uuid, share },
  )
  await emitEvent(page, 'setArtboardOffset', { y, immediate: true })
  const placed = await settledTransform(page)
  expect(placed.y).toBe(y)
  return placed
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
 * the page is where it was, at the zoom it had: also after the agent's write
 * to a composition, which runs the checks and then scrolls to the composition
 * if it isn't in view.
 */
describe('Analyze: the artboard after a check that hides the editor', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let composition: Page
  let wide: Page
  let question: Page
  let unpersisted: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    ;[composition, wide, question, unpersisted] = await Promise.all([
      openEditor(
        sandbox,
        'Anna Keller',
        editorPath('/en/texts-composition', 'texts-composition'),
        {
          mockScript: script(COMPOSITION),
          localStorage: {
            [`blokkli:artboard:${seedUuid('node', 'texts-composition')}desktop`]:
              JSON.stringify(START),
          },
        },
      ),
      openEditor(
        sandbox,
        'Anna Keller',
        editorPath('/en/seeded-composition', 'seeded-composition'),
        { mockScript: script(WIDE_COMPOSITION, true) },
      ),
      openEditor(
        sandbox,
        'Anna Keller',
        editorPath('/en/flip-composition', 'flip-composition'),
        { mockScript: QUESTION },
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
    await Promise.all(
      [composition, wide, question, unpersisted].map((page) => page.close()),
    )
  })

  test("the agent's write to a composition in view leaves the page where it is", async () => {
    const page = composition
    await openAgentPanel(page)
    const before = await settledTransform(page)
    expect(before.scale).toBe(START.scale)
    // In view: the agent's scroll to what it changed has nothing to do.
    expect((await shown(page, COMPOSITION)).ofBlock).toBeGreaterThan(0.9)

    // The write runs the checks on the composition before and after it.
    await submitAgentPrompt(page, 'Rename the second panel.')
    await waitForAgentReply(page, 'Renamed.')

    expect(await settledTransform(page)).toEqual(before)
  })

  test('nor does a composition that is larger than what the window shows of the page', async () => {
    const page = wide
    await openAgentPanel(page)
    // At 100 %, with the composition's top at the top of what the agent's
    // panel leaves of the window. It's wider than that: it can't be in view
    // any better.
    const top = await page.evaluate((uuid) => {
      const block = document.querySelector(`[data-bk-uuid="${uuid}"]`)!
      const ui = window.__BLOKKLI__!.app!.ui
      return Math.round(
        ui.artboardOffset.value.y +
          ui.visibleViewport.value.y +
          8 -
          block.getBoundingClientRect().y,
      )
    }, WIDE_COMPOSITION)
    await emitEvent(page, 'setArtboardOffset', { y: top, immediate: true })
    const before = await settledTransform(page)
    expect(before).toMatchObject({ y: top, scale: 1 })
    const share = await shown(page, WIDE_COMPOSITION)
    expect(share.ofBlock).toBeLessThan(0.75)
    expect(share.ofWhatFits).toBeGreaterThan(0.9)

    await submitAgentPrompt(page, 'Rename the second panel.')
    await waitForAgentReply(page, 'Renamed.')

    expect(await settledTransform(page)).toEqual(before)
  })

  // The agent's scroll is there for the user to spot what it changed.
  test('a part of the composition in view is enough', async () => {
    const page = composition
    // The edit of the test before undone: the script's edit applies again.
    await revertAllChanges(page)
    await openAgentPanel(page)
    const before = await showAtBottom(page, COMPOSITION, 0.3)
    const share = await shown(page, COMPOSITION)
    expect(share.ofBlock).toBeGreaterThan(0.2)
    expect(share.ofBlock).toBeLessThan(0.4)

    await submitAgentPrompt(page, 'Rename the second panel.')
    await waitForAgentReply(page, 'Renamed.')

    expect(await settledTransform(page)).toEqual(before)
  })

  test('a composition out of view is scrolled to, up or down only', async () => {
    const page = composition
    await revertAllChanges(page)
    await openAgentPanel(page)
    // Beside the middle of the window, whatever the test before left.
    await emitEvent(page, 'setArtboardOffset', {
      x: START.offset.x,
      immediate: true,
    })
    const before = await showAtBottom(page, COMPOSITION, -0.5)
    expect((await shown(page, COMPOSITION)).ofBlock).toBe(0)

    await submitAgentPrompt(page, 'Rename the second panel.')
    await waitForAgentReply(page, 'Renamed.')

    const after = await settledTransform(page)
    expect((await shown(page, COMPOSITION)).ofWhatFits).toBeGreaterThan(0.75)
    // Not sideways: across, the composition was in view.
    expect(after.x).toBe(before.x)
  })

  test("the agent's question about a paragraph that is partly in view moves nothing", async () => {
    const page = question
    await openAgentPanel(page)
    const before = await showAtBottom(page, ASKED_ABOUT, 0.3)

    await submitAgentPrompt(page, 'Which one?')
    await page.locator('[data-test="agent-ask-question"]').waitFor()
    expect(await settledTransform(page)).toEqual(before)

    await answerAgentQuestion(page, 0)
    await waitForAgentReply(page, 'Fine.')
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
