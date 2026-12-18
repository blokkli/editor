import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import { selectBlocks } from '../../support/blocks'
import {
  getAgentTranscript,
  openAgentPanel,
  submitAgentPrompt,
  transcriptNotes,
  transcriptText,
  waitForAgentReply,
} from '../../support/agent'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { BLOCKS_EDITOR_PATH, openEditor } from '../../support/session'

// The paragraphs of the page "Blocks" (content/nodes/blocks.yml).
const uuidA = seedUuid('paragraph', 'first-title')
const uuidB = seedUuid('paragraph', 'first-text')
const uuidC = seedUuid('paragraph', 'second-text')

/**
 * The editor selection is reported to the LLM on EVERY message the user
 * writes, not just the first one of a conversation.
 *
 * The note's absence is meaningful — it tells the agent nothing was
 * selected — so this asserts both directions: a changed selection must produce
 * a new note with the follow-up message, and clearing the selection must
 * produce no note at all.
 *
 * The note is a block of its own in the user's message, before their words:
 * the assertions read the conversation as it was recorded, via
 * `getAgentTranscript`.
 */
describe('agent: selection context per message', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(sandbox, 'Anna Keller', BLOCKS_EDITOR_PATH, {
      mockScript: [
        { type: 'agent', content: [{ type: 'text', text: 'Reply one.' }] },
        { type: 'agent', content: [{ type: 'text', text: 'Reply two.' }] },
        { type: 'agent', content: [{ type: 'text', text: 'Reply three.' }] },
      ],
    })
  })

  afterAll(async () => {
    await page.close()
  })

  test('each user message carries the selection that was live when it was sent', async () => {
    await openAgentPanel(page)

    // Turn 1 — two blocks selected.
    await selectBlocks(page, [uuidA, uuidB])
    await submitAgentPrompt(page, 'first prompt')
    await waitForAgentReply(page, 'Reply one.')

    // Turn 2 — selection changed. This is the regression: previously only
    // the first message said what was selected.
    await selectBlocks(page, [uuidC])
    await submitAgentPrompt(page, 'second prompt')
    await waitForAgentReply(page, 'Reply two.')

    // Turn 3 — nothing selected.
    await selectBlocks(page, [])
    await submitAgentPrompt(page, 'third prompt')
    await waitForAgentReply(page, 'Reply three.')

    const transcript = await getAgentTranscript(page)

    /** The notes of the row with the user's message. */
    const find = (prompt: string): string[] => {
      const row = transcript.messages.find(
        (m) => m.type === 'user' && transcriptText(m) === prompt,
      )
      expect(row, `no user message "${prompt}"`).toBeTruthy()
      return transcriptNotes(row!)
    }
    const selected =
      'The user had these paragraphs selected in the editor when they sent their message: '

    const first = find('first prompt')
    expect(first).toHaveLength(1)
    expect(first[0]).toContain(selected)
    expect(first[0]).toContain(uuidA)
    expect(first[0]).toContain(uuidB)

    const second = find('second prompt')
    expect(second).toHaveLength(1)
    expect(second[0]).toContain(selected)
    expect(second[0]).toContain(uuidC)
    expect(second[0]).not.toContain(uuidA)

    expect(find('third prompt')).toEqual([])
  }, 45000)
})
