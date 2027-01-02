import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { MockScript } from '#blokkli/agent/shared/types'
import {
  afterOpening,
  expectAgentTokenUsage,
  getAgentTranscript,
  submitAgentPrompt,
  transcriptNotes,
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
import { blockHost, waitForEditableText } from '../../support/editable'

const PATH = editorPath('/en/empty', 'empty')

/**
 * The user stops a response. The conversation keeps what the response did:
 * its text, its calls and their results, and a note that it was stopped. The
 * agent is busy until the server has all of that (`done`), then takes the
 * next message.
 */
describe('agent: a stopped response', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(() => {
    resetSandbox(sandbox)
  })

  afterEach(async () => {
    await page.close()
  })

  const script: MockScript = [
    { type: 'user', content: 'Add a title.' },
    {
      type: 'agent',
      content: [
        { type: 'text', text: 'Which title fits best?' },
        {
          type: 'tool_use',
          id: 'tu_ask',
          name: 'ask_question',
          input: {
            questions: [
              {
                header: 'Title',
                question: 'Which title fits best?',
                options: [{ label: 'Trams' }, { label: 'Buses' }],
                multiSelect: false,
              },
            ],
          },
        },
      ],
    },
    { type: 'agent', content: [{ type: 'text', text: 'Then no title.' }] },
  ]

  it('is recorded with the question that was open', async () => {
    page = await openEditor(sandbox, 'Anna Keller', PATH, {
      mockScript: script,
    })
    await openSidebar(page, 'agent')
    await submitAgentPrompt(page, 'Add a title.')
    await page
      .locator('[data-test="agent-ask-question"]')
      .waitFor({ state: 'visible' })

    const stop = page.locator('[data-test="agent-cancel"]')
    await stop.click()
    // The agent is idle again: the server has recorded the response.
    await stop.waitFor({ state: 'detached' })
    expect(await page.locator('[data-test="agent-ask-question"]').count()).toBe(
      0,
    )

    // The next message gets the model's next response.
    await submitAgentPrompt(page, 'Leave it.')
    await waitForAgentReply(page, 'Then no title.')

    const transcript = await getAgentTranscript(page)
    const rows = afterOpening(transcript)
    expect(
      rows.map((row) => [
        row.type,
        row.harness ?? false,
        row.seen.map((block) => block.type),
      ]),
    ).toEqual([
      ['user', false, ['text']],
      ['agent', false, ['text', 'tool_use']],
      ['user', false, ['tool_result']],
      ['user', true, ['note']],
      ['user', false, ['text']],
      ['agent', false, ['text']],
    ])
    // The question got its result: that the user stopped before answering.
    expect(rows[2]!.seen).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 'tu_ask',
        content: expect.stringContaining('stopped your response'),
        is_error: true,
      },
    ])
    // The second request begins with the first one.
    expect(transcript.requests.map((r) => r.verdict.unchanged)).toEqual([
      true,
      true,
    ])
    expect(transcript.requests.map((r) => r.messages)).toEqual([1, 3])
  })

  it('is a line of the panel, not a reply', async () => {
    page = await openEditor(sandbox, 'Anna Keller', PATH, {
      mockScript: script,
    })
    await openSidebar(page, 'agent')
    await submitAgentPrompt(page, 'Add a title.')
    await page
      .locator('[data-test="agent-ask-question"]')
      .waitFor({ state: 'visible' })
    const stop = page.locator('[data-test="agent-cancel"]')
    await stop.click()
    await stop.waitFor({ state: 'detached' })

    const replies = page.locator('[data-test="agent-assistant-message"]')
    expect(await replies.allInnerTexts()).toEqual(['Which title fits best?'])
    expect(
      await page.locator('[data-test-notice="stopped"]').allInnerTexts(),
    ).toEqual(['You stopped the response.'])
    // "How was this response?" is asked about a reply only.
    const feedback = page.locator('[data-test="agent-feedback"]')
    expect(await feedback.count()).toBe(0)

    await submitAgentPrompt(page, 'Leave it.')
    await waitForAgentReply(page, 'Then no title.')
    await feedback.waitFor({ state: 'visible' })
  })

  // A response's usage comes at its end, which a stopped one doesn't
  // reach. What its request took is told when the response begins.
  it('keeps what its request took', async () => {
    const [prompt, question, answer] = script
    page = await openEditor(sandbox, 'Anna Keller', PATH, {
      mockScript: [
        prompt!,
        { ...question!, usage: { inputTokens: 1200, outputTokens: 40 } },
        { ...answer!, usage: { inputTokens: 1300, outputTokens: 5 } },
      ] as MockScript,
    })
    await openSidebar(page, 'agent')
    await submitAgentPrompt(page, 'Add a title.')
    await page
      .locator('[data-test="agent-ask-question"]')
      .waitFor({ state: 'visible' })

    const stop = page.locator('[data-test="agent-cancel"]')
    await stop.click()
    await stop.waitFor({ state: 'detached' })

    // Without the response's own tokens: its end never came.
    await expectAgentTokenUsage(page, { inputTokens: 1200, outputTokens: 0 })
    const stopped = (await getAgentTranscript(page)).requests
    expect(stopped.map((r) => [r.stopReason, r.usage])).toEqual([
      [
        undefined,
        {
          inputTokens: 1200,
          outputTokens: 0,
          cacheCreationInputTokens: 0,
          cacheReadInputTokens: 0,
        },
      ],
    ])

    // The next request's usage is added to it, and doesn't replace it.
    await page.locator('[data-test="agent-more"]').click()
    await submitAgentPrompt(page, 'Leave it.')
    await waitForAgentReply(page, 'Then no title.')
    await expectAgentTokenUsage(page, { inputTokens: 2500, outputTokens: 5 })
  })

  it('needs no response to stop', async () => {
    // The script's response never comes: the question keeps the turn open.
    page = await openEditor(sandbox, 'Anna Keller', PATH, {
      mockScript: script,
    })
    await openSidebar(page, 'agent')
    await submitAgentPrompt(page, 'Add a title.')
    await page
      .locator('[data-test="agent-ask-question"]')
      .waitFor({ state: 'visible' })

    const stop = page.locator('[data-test="agent-cancel"]')
    // A second stop changes nothing.
    await stop.click()
    await stop.click({ timeout: 1000 }).catch(() => undefined)
    await stop.waitFor({ state: 'detached' })

    const transcript = await getAgentTranscript(page)
    expect(
      afterOpening(transcript).filter((row) =>
        row.seen.some((block) => block.type === 'note'),
      ),
    ).toHaveLength(1)
  })

  // A save that runs can't be taken back: what the agent is told is what came
  // of it.
  it('waits for a change that is being saved', async () => {
    const title = seedUuid('paragraph', 'reading-title')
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
                id: 'tu_update',
                name: 'update_text_fields',
                input: {
                  updates: [
                    {
                      uuid: title,
                      fieldName: 'field_title',
                      value: 'A new title',
                    },
                  ],
                },
              },
            ],
          },
          { type: 'agent', content: [{ type: 'text', text: 'All right.' }] },
        ],
      },
    )
    const SAVE = '**/mutation/pbBulkUpdateFieldValues*'
    let save = () => {}
    const mayBeSaved = new Promise<void>((resolve) => {
      save = resolve
    })
    const requested = page.waitForRequest(SAVE)
    await page.route(SAVE, async (route) => {
      await mayBeSaved
      await route.continue()
    })
    await openSidebar(page, 'agent')
    await submitAgentPrompt(page, 'Change the title.')
    await applyDiff(page)
    await requested

    const stop = page.locator('[data-test="agent-cancel"]')
    await stop.click()
    save()
    await stop.waitFor({ state: 'detached' })
    await waitForEditableText(
      page,
      'field_title',
      await blockHost(page, title),
      'A new title',
    )

    await submitAgentPrompt(page, 'Go on.')
    await waitForAgentReply(page, 'All right.')
    const rows = afterOpening(await getAgentTranscript(page))
    expect(rows[2]!.seen).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 'tu_update',
        content: expect.stringContaining('"acceptedCount":1'),
      },
    ])
    // The change is the agent's own: only the stop is noted.
    expect(rows.flatMap(transcriptNotes)).toEqual([
      'The user stopped your response at this point.',
    ])
  })
})
