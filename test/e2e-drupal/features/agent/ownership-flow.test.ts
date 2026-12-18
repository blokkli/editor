import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import {
  withApp,
  claimEditState,
  editorPath,
  openEditor,
} from '../../support/session'
import {
  getAgentTranscript,
  openAgentPanel,
  submitAgentPrompt,
  transcriptNotes,
  transcriptText,
  waitForAgentReply,
} from '../../support/agent'
import { blockCount } from '../../support/blocks'
import type {
  GenericToolResultBlock,
  Transcript,
} from '#blokkli/agent/shared/types'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'

const EMPTY_PATH = editorPath('/en/empty', 'empty')

/** A call that adds a title to the page: only allowed when editing. */
const addText = (id: string) => ({
  type: 'tool_use' as const,
  id,
  name: 'add_paragraphs',
  input: {
    parent: {
      type: 'node',
      uuid: seedUuid('node', 'empty'),
      field: 'field_paragraphs',
    },
    position: 'end',
    paragraphs: [{ bundle: 'title', contentFields: { field_title: 'Trams' } }],
  },
})

/**
 * The reported bug: the user opens the editor NOT owning the edit state (agent
 * session starts in readonly), takes ownership mid-conversation, and the agent
 * must follow: its mutation tools are no longer refused, and the next user
 * message comes with a note that says the edit mode changed.
 *
 * This works because every user message carries the live page state. The
 * system prompt and the tools stay as they were: they are written once for a
 * conversation, and every tool is declared whatever the mode.
 *
 * Lea opens the page "Empty", whose edit state is Anna's. She takes ownership
 * programmatically (the same call the banner button makes,
 * `features/ownership/index.vue`): the open agent sidebar covers the banner
 * here, and the banner UI has its own coverage in ownership/base.test.ts.
 */
describe('agent: follows ownership change mid-conversation', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    await claimEditState(sandbox, 'Anna Keller', EMPTY_PATH)
    page = await openEditor(sandbox, 'Lea Steiner', EMPTY_PATH, {
      mockScript: [
        { type: 'user', content: 'what can you do?' },
        { type: 'agent', content: [addText('tu_readonly')] },
        { type: 'agent', content: [{ type: 'text', text: 'Reply one.' }] },
        { type: 'user', content: 'add a text paragraph' },
        { type: 'agent', content: [addText('tu_editing')] },
        { type: 'agent', content: [{ type: 'text', text: 'Reply two.' }] },
      ],
    })
  })

  afterAll(async () => {
    await page.close()
  })

  /** The result of a call, as the model got it. */
  function resultOf(transcript: Transcript, id: string) {
    const block = transcript.messages
      .flatMap((row) => row.seen)
      .find((b) => b.type === 'tool_result' && b.tool_use_id === id)
    expect(block, `the result of "${id}"`).toBeTruthy()
    return block as GenericToolResultBlock
  }

  test('readonly at start, the tools run and a note says so after taking ownership', async () => {
    await openAgentPanel(page)

    // Turn 1 — not the owner, session is readonly: the call is refused.
    await submitAgentPrompt(page, 'what can you do?')
    await waitForAgentReply(page, 'Reply one.')

    const before = await getAgentTranscript(page)
    expect(resultOf(before, 'tu_readonly').is_error).toBe(true)
    expect(resultOf(before, 'tu_readonly').content).toContain(
      'is not available in the current edit mode (\\"readonly\\")',
    )
    expect(await blockCount(page)).toBe(0)
    expect(transcriptNotes(before.messages[0]!)[0]).toMatch(
      /^Editor state: the edit mode is "readonly"/,
    )

    await withApp(page, (app) =>
      app.state.mutateWithLoadingState(() => app.adapter.takeOwnership!()),
    )
    await expect
      .poll(() => withApp(page, (app) => app.state.editMode.value))
      .toBe('editing')

    // Turn 2 — same conversation, same socket. The message carries the
    // fresh page state: the server tells the model, and lets the call run.
    await page
      .locator('[data-test="agent-input"] textarea')
      .fill('add a text paragraph')
    await expect
      .poll(() => page.locator('[data-test="agent-submit"]').isEnabled())
      .toBe(true)
    // dispatchEvent instead of click(): after the readonly→editing flip an
    // ongoing animation keeps the button from ever passing Playwright's
    // stability check. The Vue handler still enforces canSubmit.
    await page.locator('[data-test="agent-submit"]').dispatchEvent('click')
    await waitForAgentReply(page, 'Reply two.')

    const after = await getAgentTranscript(page)
    expect(resultOf(after, 'tu_editing').is_error).toBeUndefined()
    expect(await blockCount(page)).toBe(1)

    // The note is an entry of its own, right before the user's message.
    const index = after.messages.findIndex(
      (row) => transcriptText(row) === 'add a text paragraph',
    )
    expect(transcriptNotes(after.messages[index - 1]!)).toEqual([
      'Editor state changed: the edit mode is now "editing" (was "readonly").',
    ])

    // Nothing of the system prompt or the tools changed with the mode.
    expect(after.system).toEqual(before.system)
    expect(after.tools).toEqual(before.tools)
    expect(after.requests.every((r) => r.verdict.unchanged)).toBe(true)
  }, 30000)
})
