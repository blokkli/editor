import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import type { MockScript } from '#blokkli/agent/shared/types'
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

const COMPOSITION = seedUuid('paragraph', 'texts-composition')

const SCRIPT: MockScript = [
  { type: 'routing', tools: ['get_composition', 'edit_composition'] },
  { type: 'user', content: 'Rename the second panel.' },
  {
    type: 'agent',
    content: [
      {
        type: 'tool_use',
        id: 'tu_read',
        name: 'get_composition',
        input: { uuid: COMPOSITION },
      },
    ],
  },
  {
    type: 'agent',
    content: [
      {
        type: 'tool_use',
        id: 'tu_edit',
        name: 'edit_composition',
        input: {
          uuid: COMPOSITION,
          edits: [
            { old_string: 'The second panel.', new_string: 'The last panel.' },
          ],
        },
      },
    ],
  },
  { type: 'agent', content: [{ type: 'text', text: 'Renamed.' }] },
]

/**
 * What the model still has of a composition after it edited it: the source it
 * read, and the edit's result with the changed lines and the new version. With
 * both it writes the next edit without reading again; a read that an edit hid
 * would leave it the changed lines of a source it no longer sees.
 */
describe("agent: a composition's read stays after an edit", async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/texts-composition', 'texts-composition'),
      { mockScript: SCRIPT },
    )
  })

  afterAll(async () => {
    await page.close()
  })

  test('the model sees the source it read and what its edit changed', async () => {
    await openAgentPanel(page)
    await submitAgentPrompt(page, 'Rename the second panel.')
    await waitForAgentReply(page, 'Renamed.')

    const transcript = await getAgentTranscript(page)
    const results = Object.fromEntries(
      transcript.messages
        .filter((m) => m.type === 'user' && Array.isArray(m.seen))
        .flatMap(
          (m) =>
            m.seen as {
              type: string
              tool_use_id?: string
              content?: string
            }[],
        )
        .filter((block) => block.type === 'tool_result')
        .map((block) => [block.tool_use_id, JSON.parse(block.content!)]),
    ) as Record<string, Record<string, unknown>>

    // The read, as it was: not replaced by a note that it's outdated.
    expect(results.tu_read).not.toHaveProperty('stale')
    expect(results.tu_read!.source).toContain('<p>The second panel.</p>')

    // The edit: the source's new version, and its changed lines.
    expect(results.tu_edit).toMatchObject({ success: true })
    expect(results.tu_edit!.version).not.toBe(results.tu_read!.version)
    const changed = results.tu_edit!.changed as { line: number; text: string }[]
    expect(changed).toHaveLength(1)
    expect(changed[0]!.text).toContain('<p>The last panel.</p>')
  })
})
