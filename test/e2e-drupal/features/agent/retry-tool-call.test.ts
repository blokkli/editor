import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import type { MockScript } from '#blokkli/agent/shared/types'
import { pageStructure } from '../../support/blocks'
import {
  getAgentTranscript,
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
import { editorPath, openEditor } from '../../support/session'

const PROMPT = 'Add a title and a text about the tram.'

// Long enough for the refused call to be worth a retry: over 2,000
// characters.
const TEXT = Array.from(
  { length: 80 },
  () => 'The tram runs every ten minutes.',
).join(' ')

const SCRIPT: MockScript = [
  { type: 'user', content: PROMPT },
  {
    type: 'agent',
    content: [
      {
        type: 'tool_use',
        id: 'tu_add',
        name: 'add_paragraphs',
        input: {
          parent: {
            type: 'node',
            uuid: seedUuid('node', 'empty'),
            field: 'field_paragraphs',
          },
          position: 'end',
          paragraphs: [
            // A title has no such field: the tool refuses the call.
            { bundle: 'title', contentFields: { field_heading: 'Trams' } },
            { bundle: 'text', contentFields: { field_text: TEXT } },
          ],
        },
      },
    ],
  },
  {
    type: 'agent',
    content: [
      {
        type: 'tool_use',
        id: 'tu_retry',
        name: 'retry_tool_call',
        input: {
          call: 'r1',
          set: { 'paragraphs.0.contentFields': { field_title: 'Trams' } },
        },
      },
    ],
  },
  { type: 'agent', content: [{ type: 'text', text: 'Added.' }] },
]

/**
 * A refused call with a long input is made again with `retry_tool_call`: the
 * model gives the call's handle and only what changes, the server puts the
 * call together again, and the editor gets the tool itself.
 */
describe('agent: a refused call that is made again with changes', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/empty', 'empty'),
      { mockScript: SCRIPT },
    )
  })

  afterAll(async () => {
    await page.close()
  })

  test('runs the tool with the changed input', async () => {
    await openAgentPanel(page)
    await submitAgentPrompt(page, PROMPT)
    // The reply comes after the tool's mutation, so Drupal has stored it.
    await waitForAgentReply(page, 'Added.')

    expect(
      await pageStructure(page, { rootField: 'field_paragraphs' }),
    ).toEqual([
      { bundle: 'title', props: { title: 'Trams' } },
      { bundle: 'text', props: { text: TEXT } },
    ])

    // The panel shows the tool both times: refused, then run.
    const tools = await page
      .locator('[data-test="agent-tool"]')
      .evaluateAll((elements) =>
        elements.map((element) => [
          element.getAttribute('data-test-tool'),
          element.getAttribute('data-test-status'),
        ]),
      )
    expect(tools).toEqual([
      ['add_paragraphs', 'error'],
      ['add_paragraphs', 'success'],
    ])

    const transcript = await getAgentTranscript(page)
    const results = transcript.messages.flatMap((row) =>
      row.seen.flatMap((block) =>
        block.type === 'tool_result' ? [block] : [],
      ),
    )
    // The refusal names the handle that the retry gives.
    const refusal: { error: string } = JSON.parse(results[0]!.content)
    expect(refusal.error).toContain(
      'Field "field_heading" does not exist on bundle "title".',
    )
    expect(refusal.error).toContain(
      '\nTo fix this without sending the whole call again: retry_tool_call with call "r1" and only what changes.',
    )
    expect(results[0]!.refused).toEqual({ handle: 'r1' })
    // The retry's result is the tool's.
    expect(results[1]!.tool_use_id).toBe('tu_retry')
    expect(JSON.parse(results[1]!.content)).toMatchObject({ success: true })
    // Nothing of an earlier request was rewritten for it.
    expect(transcript.requests.map((r) => r.verdict.unchanged)).toEqual([
      true,
      true,
      true,
    ])
  })
})
