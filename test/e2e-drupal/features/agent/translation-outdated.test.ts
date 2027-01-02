import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterEach, describe, expect, it } from 'vitest'
import type { ClientMessage, MockScript } from '#blokkli/agent/shared/types'
import {
  openAgentPanel,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
import { interceptAgentSocket } from '../../support/agentSocket'
import { applyDiff } from '../../support/diff'
import { countMutations, nextMutation } from '../../support/mutations'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'

/** The text of the page "Waste collection", whose German is outdated. */
const TEXT = seedUuid('paragraph', 'waste-collection-text')

/** What the model is told of a translation that leaves the editor's mark. */
const STILL_MARKED = `The editor still marks the translation of 1 paragraph(s) of this request as outdated: ${TEXT}.`

/**
 * A conversation that asks the writer for a translation of the text, gets
 * `stream` as its complete response, replies, and then marks the translation
 * as up to date when the user asks for it.
 */
function translationScript(stream: string): MockScript {
  return [
    { type: 'routing', tools: ['delegate_text_rewrite'] },
    {
      type: 'agent',
      content: [
        {
          type: 'tool_use',
          id: 'tu_translate',
          name: 'delegate_text_rewrite',
          input: {
            request: { template: 'translate', targetLanguage: 'German' },
            fields: [{ uuid: TEXT, fieldName: 'field_text' }],
          },
        },
      ],
    },
    { type: 'stream', content: stream },
    { type: 'agent', content: [{ type: 'text', text: 'It is still marked.' }] },
    // The routing never loads the tool: the model loads it once the user
    // asks for the mark to be cleared.
    {
      type: 'agent',
      content: [
        {
          type: 'tool_use',
          id: 'tu_load',
          name: 'load_tools',
          input: { tools: ['mark_translations_up_to_date'] },
        },
      ],
    },
    {
      type: 'agent',
      content: [
        {
          type: 'tool_use',
          id: 'tu_mark',
          name: 'mark_translations_up_to_date',
          input: { uuids: [TEXT] },
        },
      ],
    },
    { type: 'agent', content: [{ type: 'text', text: 'Marked.' }] },
  ]
}

/**
 * A translation that the agent brings up to date leaves the editor's mark of
 * an outdated translation: the text is saved like any other, and only
 * "Mark as up-to-date" clears the mark. So the model is told which of the
 * request's paragraphs are still marked, and that the mark is the user's to
 * clear: it says so, and marks them once the user asks for it.
 *
 * Page lifecycle: a page per test, for its script, and a fresh sandbox: the
 * German translation of the page "Waste collection"
 * (content/nodes/waste-collection.yml), whose text is marked as outdated.
 */
describe('agent: a translation that is marked as outdated', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page | undefined
  /** The results the editor sent for the model. */
  let results: Extract<ClientMessage, { type: 'tool_result' }>[]

  afterEach(async () => {
    await page?.close()
  })

  async function open(script: MockScript): Promise<Page> {
    resetSandbox(sandbox)
    const opened = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/de/kehrichtabfuhr', 'waste-collection'),
      { mockScript: script },
    )
    results = []
    await interceptAgentSocket(opened, {
      fromEditor(message) {
        if (message.type === 'tool_result') results.push(message)
      },
    })
    await openAgentPanel(opened)
    return opened
  }

  /** The languages in which the editor marks the text as outdated. */
  const marks = (page: Page) =>
    page.evaluate(
      (uuid) =>
        window.__BLOKKLI__!.app!.blocks.getBlock(uuid)?.outdatedTranslations ??
        [],
      TEXT,
    )

  it('says which paragraphs a new translation leaves marked, and marks them when the user asks', async () => {
    page = await open(
      translationScript(
        '[[[FIELD:0]]]\n[[[FULL]]]\n<p>Der Hauskehricht wird jeden Dienstag und Freitag abgeholt.</p>',
      ),
    )
    const cleared = countMutations(page, 'pbClearOutdatedTranslation')

    await submitAgentPrompt(page, 'Translate the text anew.')
    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'visible' })
    const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await applyDiff(page)
    expect((await stored).items).toEqual([
      {
        uuid: TEXT,
        name: 'field_text',
        value:
          '<p>Der Hauskehricht wird jeden Dienstag und Freitag abgeholt.</p>',
      },
    ])
    await waitForAgentReply(page, 'It is still marked.')

    // The new text is saved, the mark is where it was, and the model knows.
    expect(results).toHaveLength(1)
    const told = JSON.stringify(results[0]!.result)
    expect(told).toContain(STILL_MARKED)
    expect(told).toContain(
      'Call mark_translations_up_to_date only once they ask for it.',
    )
    expect(await marks(page)).toEqual(['de'])
    expect(cleared()).toBe(0)

    const marked = nextMutation(page, 'pbClearOutdatedTranslation')
    await submitAgentPrompt(page, 'Mark it as up to date.')
    expect(await marked).toMatchObject({ uuids: [TEXT], langcode: 'de' })
    await waitForAgentReply(page, 'Marked.')

    expect(results).toHaveLength(2)
    expect(results[1]!.error).toBeUndefined()
    expect(results[1]!.result).toMatchObject({ markedUpToDate: [TEXT] })
    await expect.poll(() => marks(page!)).toEqual([])
    expect(
      await page
        .locator(
          '[data-test="agent-tool"][data-test-tool="mark_translations_up_to_date"]',
        )
        .getAttribute('data-test-status'),
    ).toBe('success')
  })

  // What a translation that is still right comes to: the writer leaves the
  // field out, nothing is offered, and the paragraph is marked as before.
  it('says so too when the writer leaves the translation as it is', async () => {
    page = await open(translationScript(''))

    await submitAgentPrompt(page, 'Translate the text anew.')
    await waitForAgentReply(page, 'It is still marked.')

    expect(results).toHaveLength(1)
    expect(results[0]!.error).toBeUndefined()
    const told = JSON.stringify(results[0]!.result)
    expect(told).toContain(
      'the writer found that every translation still says what the text in the source language says',
    )
    expect(told).toContain(STILL_MARKED)
    expect(await marks(page)).toEqual(['de'])
  })

  // A rewrite of a translation is no word on whether it is up to date.
  it('says nothing of the mark after a rewrite', async () => {
    const script = translationScript(
      '[[[FIELD:0]]]\n[[[FULL]]]\n<p>Der Kehricht wird jeden Dienstag abgeholt.</p>',
    )
    const call = script[1]
    if (call?.type !== 'agent' || typeof call.content === 'string') {
      throw new Error('The script has no call.')
    }
    const block = call.content[0]
    if (block?.type !== 'tool_use') throw new Error('The script has no call.')
    block.input = {
      request: { template: 'rewrite', instruction: 'Shorter.' },
      fields: [{ uuid: TEXT, fieldName: 'field_text' }],
    }
    page = await open(script)

    await submitAgentPrompt(page, 'Make the text shorter.')
    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'visible' })
    await applyDiff(page)
    await waitForAgentReply(page, 'It is still marked.')

    expect(results).toHaveLength(1)
    expect(JSON.stringify(results[0]!.result)).not.toContain(
      'marks the translation',
    )
  })
})
