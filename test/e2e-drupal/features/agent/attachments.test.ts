import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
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
})
