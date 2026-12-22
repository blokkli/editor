import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import {
  afterOpening,
  getAgentTranscript,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
import { applyDiff } from '../../support/diff'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { openSidebar } from '../../support/sidebar'
import { editorPath, openEditor } from '../../support/session'

const TITLE = seedUuid('paragraph', 'reading-title')

/** A tool with an approval of its own, and one that applies at once. */
const UPDATE = {
  name: 'update_text_fields',
  mutation: 'pbBulkUpdateFieldValues',
  input: {
    updates: [{ uuid: TITLE, fieldName: 'field_title', value: 'A new title' }],
  },
}
const DELETE = {
  name: 'delete_paragraphs',
  mutation: 'pbDeleteMultipleParagraphs',
  input: { uuids: [TITLE] },
}

/**
 * The request that saves a change of the agent fails: the connection breaks,
 * or the server has an error. The call ends with an error that the model
 * reads, and the conversation goes on.
 */
describe('agent: a change whose request fails', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(() => {
    resetSandbox(sandbox)
  })

  afterEach(async () => {
    await page.close()
  })

  async function open(tool: typeof UPDATE | typeof DELETE): Promise<void> {
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/reading', 'reading'),
      {
        mockScript: [
          {
            type: 'agent',
            content: [
              {
                type: 'tool_use',
                id: 'tu_change',
                name: tool.name,
                input: tool.input,
              },
            ],
          },
          { type: 'agent', content: [{ type: 'text', text: 'It failed.' }] },
        ],
      },
    )
    await openSidebar(page, 'agent')
  }

  async function expectUnknownResult(): Promise<void> {
    const rows = afterOpening(await getAgentTranscript(page))
    expect(rows[2]!.seen).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 'tu_change',
        content: expect.stringContaining(
          "It isn't known whether the change was saved.",
        ),
        is_error: true,
      },
    ])
    // Not what a refused value gets: here nobody knows.
    expect(JSON.stringify(rows[2]!.seen)).not.toContain('None of the values')
    expect(
      await page.locator('[data-test="fatal-error-overlay"]').count(),
    ).toBe(0)
  }

  it.each([
    { tool: UPDATE, failure: 'connection' },
    { tool: UPDATE, failure: 'server' },
    { tool: DELETE, failure: 'connection' },
  ])('is told to the model ($tool.name, $failure)', async (test) => {
    await open(test.tool)
    await page.route(`**/mutation/${test.tool.mutation}*`, (route) =>
      test.failure === 'connection'
        ? route.abort()
        : route.fulfill({ status: 500, json: {} }),
    )
    await submitAgentPrompt(page, 'Change it.')
    if (test.tool === UPDATE) await applyDiff(page)

    await waitForAgentReply(page, 'It failed.')
    expect(
      await page
        .locator('[data-test="agent-tool"]')
        .getAttribute('data-test-status'),
    ).toBe('error')
    await expectUnknownResult()
  })

  it('ends a response that was stopped meanwhile', async () => {
    await open(UPDATE)
    let fail = () => {}
    const mayFail = new Promise<void>((resolve) => {
      fail = resolve
    })
    const save = `**/mutation/${UPDATE.mutation}*`
    const requested = page.waitForRequest(save)
    await page.route(save, async (route) => {
      await mayFail
      await route.abort()
    })
    await submitAgentPrompt(page, 'Change it.')
    await applyDiff(page)
    await requested

    const stop = page.locator('[data-test="agent-cancel"]')
    await stop.click()
    fail()
    await stop.waitFor({ state: 'detached' })
    await expectUnknownResult()
  })
})
