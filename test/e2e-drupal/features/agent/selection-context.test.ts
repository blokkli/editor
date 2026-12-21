import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import { blockCount, selectBlocks } from '../../support/blocks'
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
import {
  BLOCKS_EDITOR_PATH,
  editorPath,
  openEditor,
  withApp,
} from '../../support/session'
import { openSidebar } from '../../support/sidebar'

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
    const selected = 'Selected in the editor when the user sent their message: '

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

  // The agent's tools select what they changed. An edit of the message takes
  // the page back, which removes the paragraph while it's still selected.
  test("an edited message doesn't name a paragraph that the edit removed", async () => {
    const added = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/empty', 'empty'),
      {
        mockScript: [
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
                    {
                      bundle: 'title',
                      contentFields: { field_title: 'Trams' },
                    },
                  ],
                },
              },
            ],
          },
          { type: 'agent', content: [{ type: 'text', text: 'Added.' }] },
        ],
      },
    )

    try {
      await openSidebar(added, 'agent')
      const before = await blockCount(added)
      await submitAgentPrompt(added, 'Add a title.')
      await waitForAgentReply(added, 'Added.')
      // The new paragraph is selected, by the tool.
      const selected = await withApp(added, (app) => app.selection.uuids.value)
      expect(selected).toHaveLength(1)

      const message = added.locator('[data-test="agent-user-message"]').first()
      await message.hover()
      await message.locator('[data-test="agent-message-edit"]').click()
      await added
        .locator('[data-test="agent-message-edit-input"]')
        .fill('Add a heading.')
      await added.locator('[data-test="agent-message-edit-save"]').click()

      // The conversation again, from the edited message on: the page went
      // back, and the model's first response adds the paragraph anew.
      const rows = async () => {
        const transcript = await getAgentTranscript(added)
        return transcript.messages.map(
          (row) => `${row.type}: ${transcriptText(row)}`,
        )
      }
      await expect.poll(rows, { timeout: 15000 }).toContain('agent: Added.')
      await expect.poll(rows).toContain('user: Add a heading.')
      expect(await rows()).not.toContain('user: Add a title.')
      await expect.poll(() => blockCount(added)).toBe(before + 1)

      const transcript = await getAgentTranscript(added)
      const notes = transcript.messages.flatMap(transcriptNotes)
      expect(notes.join('\n')).not.toContain(selected[0])
      expect(
        notes.filter((note) => note.startsWith('Selected in the editor ')),
      ).toEqual([])
    } finally {
      await added.close()
    }
  }, 45000)
})
