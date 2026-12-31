import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterEach, describe, expect, it } from 'vitest'
import type { ClientMessage, MockScript } from '#blokkli/agent/shared/types'
import {
  openAgentPanel,
  runComponentTool,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
import { interceptAgentSocket } from '../../support/agentSocket'
import { applyDiff, diffGroup, diffRows } from '../../support/diff'
import { storedFieldValue } from '../../support/editable'
import { countMutations, nextMutation } from '../../support/mutations'
import { pageOf, registeredAs } from '../../support/pager'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'
import { openSidebar } from '../../support/sidebar'

// The page "Pager" (content/nodes/pager.yml): its first gallery is a slider of
// three images. While editing, the field shows the first one, and the other
// two only as pages of its band: nothing renders their captions.
const FIRST = seedUuid('paragraph', 'pager-image-1')
const SECOND = seedUuid('paragraph', 'pager-image-2')
const THIRD = seedUuid('paragraph', 'pager-image-3')

const CAPTIONS = {
  [SECOND]: 'The second picture',
  [THIRD]: 'The third picture',
}

/**
 * A conversation that asks for a rewrite of the two captions, gets `stream`
 * as the complete response to it, and then replies.
 */
function rewriteScript(stream: string, reply: string): MockScript {
  return [
    { type: 'routing', tools: ['delegate_text_rewrite'] },
    {
      type: 'agent',
      content: [
        {
          type: 'tool_use',
          id: 'tu_rewrite',
          name: 'delegate_text_rewrite',
          input: {
            request: { template: 'rewrite', instruction: 'Rewrite them.' },
            fields: [
              { uuid: SECOND, fieldName: 'field_caption' },
              { uuid: THIRD, fieldName: 'field_caption' },
            ],
          },
        },
      ],
    },
    { type: 'stream', content: stream },
    { type: 'agent', content: [{ type: 'text', text: reply }] },
  ]
}

/**
 * A rewrite offers the texts that changed. Whether one changed is decided
 * against the text that is stored, also for a field that the page doesn't
 * show while it is edited: the caption of a slider's image that isn't the
 * shown one. The writer returns many texts as they are, and such a text is no
 * change to approve.
 *
 * The approval lists a change of such a field with the text that goes and the
 * one that comes, and says that the page doesn't show it.
 *
 * Page lifecycle: a page per test, for its script, and a fresh sandbox: the
 * captions are written by each test.
 */
describe("agent: a rewrite of texts that the page doesn't show", async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page | undefined
  /** The results the editor sent for the model. */
  let results: Extract<ClientMessage, { type: 'tool_result' }>[]

  afterEach(async () => {
    await page?.close()
  })

  async function open(script: MockScript): Promise<Page> {
    resetSandbox(sandbox)
    const opened = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/pager', 'pager'),
      { mockScript: script },
    )
    results = []
    await interceptAgentSocket(opened, {
      fromEditor(message) {
        if (message.type === 'tool_result') results.push(message)
      },
    })

    // The two images get their captions.
    await openSidebar(opened, 'test-cases')
    await runComponentTool(opened, 'update_text_fields', {
      updates: Object.entries(CAPTIONS).map(([uuid, value]) => ({
        uuid,
        fieldName: 'field_caption',
        value,
      })),
      requireApproval: false,
    })
    for (const [uuid, value] of Object.entries(CAPTIONS)) {
      await expect
        .poll(() => storedFieldValue(opened, uuid, 'field_caption'))
        .toBe(value)
    }

    await openAgentPanel(opened)
    return opened
  }

  /**
   * Where the rewrite is: at its approval, or what the row of its call says
   * (`active`, `success` or `error`).
   */
  async function rewriteState(page: Page): Promise<string> {
    if (await page.locator('[data-test="diff-approval-apply"]').isVisible()) {
      return 'approval'
    }
    const row = page.locator('[data-test="agent-tool"]')
    if (!(await row.count())) return 'none'
    return (await row.first().getAttribute('data-test-status')) ?? 'none'
  }

  it('reports no change when the writer writes them as they are', async () => {
    page = await open(
      rewriteScript(
        `[[[FIELD:0]]]\n[[[FULL]]]\n${CAPTIONS[SECOND]}\n[[[FIELD:1]]]\n[[[FULL]]]\n${CAPTIONS[THIRD]}`,
        'Nothing to change.',
      ),
    )
    const writes = countMutations(page, 'pbBulkUpdateFieldValues')

    await submitAgentPrompt(page, 'Rewrite the two captions.')
    // The call ends by itself: there is nothing to approve.
    await expect.poll(() => rewriteState(page!)).toBe('success')
    await waitForAgentReply(page, 'Nothing to change.')

    expect(results).toHaveLength(1)
    expect(results[0]!.error).toBeUndefined()
    expect(JSON.stringify(results[0]!.result)).toContain(
      'produced no changes to any fields',
    )
    expect(writes()).toBe(0)
  })

  it('offers only the one that changed', async () => {
    // The second caption as it is, the third anew.
    page = await open(
      rewriteScript(
        `[[[FIELD:0]]]\n[[[FULL]]]\n${CAPTIONS[SECOND]}\n[[[FIELD:1]]]\n[[[FULL]]]\nA new caption`,
        'One changed.',
      ),
    )

    await submitAgentPrompt(page, 'Rewrite the two captions.')
    await expect.poll(() => rewriteState(page!)).toBe('approval')

    // The list has the change, as the third image's, with the caption that
    // goes and the one that comes: the page shows neither.
    const row = diffRows(page)
    await expect.poll(() => row.count()).toBe(1)
    expect(
      await diffGroup(page, THIRD)
        .locator('[data-test="diff-approval-row"]')
        .count(),
    ).toBe(1)
    expect(await row.getAttribute('data-test-shown')).toBe('false')
    expect((await row.locator('del').allTextContents()).join(' ')).toContain(
      'third picture',
    )
    expect((await row.locator('ins').allTextContents()).join(' ')).toContain(
      'new caption',
    )

    // A caption that isn't rendered has no rectangle: the image's page in the
    // slider's band is marked.
    expect(
      await page.locator('[data-test="diff-approval-highlight-item"]').count(),
    ).toBe(0)
    const marker = page.locator('[data-test="diff-approval-marker"]')
    await marker.waitFor()
    await expect
      .poll(async () => {
        const frame = await marker.boundingBox()
        const place = await pageOf(page!, THIRD).boundingBox()
        return (
          !!frame &&
          !!place &&
          Math.abs(frame.x + frame.width / 2 - place.x - place.width / 2) < 3 &&
          Math.abs(frame.y + frame.height / 2 - place.y - place.height / 2) < 3
        )
      })
      .toBe(true)
    // The slider shows the image it showed: the approval moves nothing.
    expect(await registeredAs(page, FIRST)).toBe('block')
    expect(await registeredAs(page, THIRD)).toBe('page')

    const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await applyDiff(page)
    expect((await stored).items).toEqual([
      { uuid: THIRD, name: 'field_caption', value: 'A new caption' },
    ])

    await waitForAgentReply(page, 'One changed.')
    expect(results).toHaveLength(1)
    expect(results[0]!.error).toBeUndefined()
    expect(results[0]!.result).toMatchObject({ acceptedCount: 1 })
    const told = JSON.stringify(results[0]!.result)
    expect(told).toContain(THIRD)
    expect(told).not.toContain(SECOND)
    expect(told).toContain(
      '1 other field(s) of the request are as they were: the writer changed nothing in them.',
    )
  })
})
