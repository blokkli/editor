import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { MockScript } from '#blokkli/agent/shared/types'
import {
  getAgentStreams,
  openAgentPanel,
  submitAgentPrompt,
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
} from '../../support/session'

// The title of the page "Blocks" (content/nodes/blocks.yml).
const TITLE = seedUuid('paragraph', 'first-title')

const RESPONSE = '[[[FIELD:0]]]\n[[[FULL]]]\nRewritten title'

const SCRIPT: MockScript = [
  { type: 'routing', tools: ['delegate_text_rewrite'] },
  { type: 'user', content: 'Rewrite the title.' },
  {
    type: 'agent',
    content: [
      {
        type: 'tool_use',
        id: 'tu_rewrite',
        name: 'delegate_text_rewrite',
        input: {
          request: { template: 'rewrite', instruction: 'Make it shorter.' },
          fields: [{ uuid: TITLE, fieldName: 'field_title' }],
        },
      },
    ],
  },
  { type: 'stream', content: RESPONSE },
]

// A title of the page "Notices" (content/nodes/notices.yml) that has a German
// translation of its own: "Übersetzte Mitteilung" for "Translated notice".
const TRANSLATED = seedUuid('paragraph', 'notices-translated-title')
// One without: its German is the original's "First notice".
const UNTRANSLATED = seedUuid('paragraph', 'notices-first-title')

const TRANSLATION: MockScript = [
  { type: 'routing', tools: ['delegate_text_rewrite'] },
  { type: 'user', content: 'Translate the title again.' },
  {
    type: 'agent',
    content: [
      {
        type: 'tool_use',
        id: 'tu_translate',
        name: 'delegate_text_rewrite',
        input: {
          request: { template: 'translate', targetLanguage: 'Italian' },
          fields: [
            { uuid: TRANSLATED, fieldName: 'field_title' },
            { uuid: UNTRANSLATED, fieldName: 'field_title' },
          ],
        },
      },
    ],
  },
  { type: 'stream', content: '[[[FIELD:0]]]\n[[[FULL]]]\nNeu übersetzt' },
]

/**
 * A field edit stream is a request of its own, which the conversation's
 * transcript doesn't have. Where the mock is on, the route tells the editor
 * what it sent to the model and what the model wrote, and the editor keeps
 * it with the conversation: the model test stores it.
 *
 * Page lifecycle: a page per test, for its script. Nothing is stored.
 */
describe('agent: the record of a field edit stream', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page | undefined

  beforeAll(() => {
    resetSandbox(sandbox)
  })

  afterEach(async () => {
    await page?.close()
  })

  it("keeps a stream's request and response, until the conversation is a new one", async () => {
    page = await openEditor(sandbox, 'Anna Keller', BLOCKS_EDITOR_PATH, {
      mockScript: SCRIPT,
    })
    await openAgentPanel(page)
    expect(await getAgentStreams(page)).toEqual([])

    await submitAgentPrompt(page, 'Rewrite the title.')
    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'visible' })

    const streams = await getAgentStreams(page)
    expect(streams).toHaveLength(1)
    const [stream] = streams
    expect(stream).toMatchObject({
      template: 'rewrite',
      response: RESPONSE,
    })
    expect(stream!.model).toBeTruthy()
    expect(stream!.at).toBeGreaterThan(0)
    // The request as the model got it: the format's rules, and the task.
    expect(stream!.system).toContain('[[[FIELD:')
    expect(`${stream!.system}\n${stream!.message}`).toContain(
      'Make it shorter.',
    )

    await page.locator('[data-test="agent-cancel"]').click()
    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'detached' })

    await page.locator('[data-test="agent-new-conversation"]').click()
    await page.locator('[data-test="agent-welcome"]').waitFor()
    expect(await getAgentStreams(page)).toEqual([])
  })

  // In a translation, the field has the translation. A translation is made
  // from the original, in the host's source language, into the language
  // that is edited: whatever the model names. The translation that a field
  // has goes along, for the names and terms it uses.
  it("translates from the original's text, into the language that is edited", async () => {
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/de/mitteilungen', 'notices'),
      { mockScript: TRANSLATION },
    )
    await openAgentPanel(page)
    await submitAgentPrompt(page, 'Translate the title again.')
    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'visible' })

    const [stream] = await getAgentStreams(page)
    expect(stream).toMatchObject({ template: 'translate' })
    expect(stream!.message).toContain(
      '<field number="0" type="plain text">\nTranslated notice\n</field>',
    )
    expect(stream!.message).toContain(
      '<field number="1" type="plain text">\nFirst notice\n</field>',
    )
    expect(stream!.message).toContain(
      '<translation field="0">\nÜbersetzte Mitteilung\n</translation>',
    )
    // A field that isn't translated yet has the original's text, which is
    // no translation.
    expect(stream!.message).not.toContain('<translation field="1">')
    expect(stream!.message).toContain(
      'Translate every field from English into German.',
    )

    await page.locator('[data-test="agent-cancel"]').click()
    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'detached' })
  })
})
