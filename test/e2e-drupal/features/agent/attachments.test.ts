import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { MAX_PROMPT_LENGTH } from '../../../../src/modules/agent/runtime/shared/types'
import type { MockScript } from '#blokkli/agent/shared/types'
import {
  attachText,
  getAgentTranscript,
  openAgentPanel,
  submitAgentPrompt,
  transcriptText,
  waitForAgentReply,
  withoutNoteRows,
} from '../../support/agent'
import { dismissMessages, shownMessages } from '../../support/overlays'
import { resetSandbox, sandboxHost, workerSandbox } from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'

const PATH = editorPath('/en/empty', 'empty')

const script: MockScript = [
  { type: 'agent', content: [{ type: 'text', text: 'Reply one.' }] },
  { type: 'agent', content: [{ type: 'text', text: 'Reply two.' }] },
]

const MINUTES = 'The council met. '.repeat(40).trim()

/**
 * A long text that is pasted into the input is attached to the message: the
 * panel shows it beside the user's words, the model gets it after them.
 */
describe('agent: the attachments of a message', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(sandbox, 'Anna Keller', PATH, {
      mockScript: script,
    })
    await openAgentPanel(page)
  })

  afterAll(async () => {
    await page.close()
  })

  it('stay with a message that is edited', async () => {
    const message = page.locator('[data-test="agent-user-message"]')
    const words = message.locator('[data-test="agent-message-text"]')
    /** What the model got of the conversation's only message. */
    const sent = async () =>
      transcriptText(withoutNoteRows(await getAgentTranscript(page))[0]!)

    await attachText(page, MINUTES)
    await submitAgentPrompt(page, 'Summarise this')
    await waitForAgentReply(page, 'Reply one.')

    // Twice: the second edit starts from what the first one left.
    for (const edit of ['Shorten this', 'Translate this']) {
      await message.hover()
      await page.locator('[data-test="agent-message-edit"]').click()
      const input = page.locator('[data-test="agent-message-edit-input"]')
      await input.fill(edit)
      await page.locator('[data-test="agent-message-edit-save"]').click()
      await input.waitFor({ state: 'detached' })

      // The model gets the new words and the text, once.
      await expect
        .poll(sent)
        .toBe(`${edit}\n\n<attachment type="text">\n${MINUTES}\n</attachment>`)
      await waitForAgentReply(page, 'Reply one.')

      // The panel shows the words, and the text as an attachment.
      await expect.poll(() => words.innerText()).toBe(edit)
      expect(
        await message.locator('[data-test="agent-attachment"]').count(),
      ).toBe(1)
    }
  })

  it('leave no room for an edit that is too long', async () => {
    const message = page.locator('[data-test="agent-user-message"]').last()
    const tooLong = 'y'.repeat(MAX_PROMPT_LENGTH)
    await message.hover()
    await message.locator('[data-test="agent-message-edit"]').click()
    const input = page.locator('[data-test="agent-message-edit-input"]')
    await input.fill(tooLong)
    await page.locator('[data-test="agent-message-edit-save"]').click()

    await expect.poll(() => shownMessages(page)).toHaveLength(1)
    // What the user wrote is still there, to be shortened.
    expect((await input.inputValue()).length).toBe(tooLong.length)
    await input.press('Escape')
    await dismissMessages(page)
  })

  it('stay in the input when they are too long to send', async () => {
    const messages = page.locator('[data-test="agent-user-message"]')
    const before = await messages.count()
    await attachText(page, 'x'.repeat(MAX_PROMPT_LENGTH))
    await submitAgentPrompt(page, 'Summarise this')

    await expect.poll(() => shownMessages(page)).toHaveLength(1)
    expect(await messages.count()).toBe(before)
    const input = page.locator('[data-test="agent-input"]')
    expect(await input.locator('textarea').inputValue()).toBe('Summarise this')
    expect(await input.locator('[data-test="agent-attachment"]').count()).toBe(
      1,
    )
  })
})
