import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { MockScript, Transcript } from '#blokkli/agent/shared/types'
import {
  afterOpening,
  getAgentTranscript,
  submitAgentPrompt,
  transcriptNotes,
  waitForAgentReply,
} from '../../support/agent'
import { addBlock, blockCount } from '../../support/blocks'
import { applyDiff } from '../../support/diff'
import { nextMutation } from '../../support/mutations'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { openSidebar } from '../../support/sidebar'
import { editorPath, openEditor, withApp } from '../../support/session'
import { undo } from '../../support/toolbar'
import { switchLanguage } from '../../support/translations'

const PATH = editorPath('/en/empty', 'empty')

const reply = (text: string): MockScript[number] => ({
  type: 'agent',
  content: [{ type: 'text', text }],
})

/**
 * The notes on the page's changes, as the model gets them: not those on the
 * editor's state and the user's language (with the first message and after
 * a restore), nor those on the selection (the paragraph the agent added is
 * selected).
 */
function notes(transcript: Transcript): string[] {
  return transcript.messages
    .flatMap(transcriptNotes)
    .filter(
      (note) =>
        !/^(Editor state: |Page title: |The user's language is |Selected in the editor )/.test(
          note,
        ),
    )
}

/**
 * The editor tells the server what changed on the page without the agent:
 * with the user's next message, and with the results of the agent's tool
 * calls. The model gets it as a note. Its earlier reads stay as they were.
 */
describe('agent: changes of the page', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  const pages: Page[] = []

  beforeAll(() => {
    resetSandbox(sandbox)
  })

  afterEach(async () => {
    await Promise.all(pages.splice(0).map((page) => page.close()))
  })

  /**
   * A page of its own per test. Its panel is opened with `openSidebar`: a
   * fresh page has no conversation that `openAgentPanel` would have to clear.
   */
  async function open(mockScript: MockScript): Promise<Page> {
    const page = await openEditor(sandbox, 'Anna Keller', PATH, { mockScript })
    pages.push(page)
    return page
  }

  it("come with the user's next message", async () => {
    const page = await open([reply('One.'), reply('Two.'), reply('Three.')])
    await openSidebar(page, 'agent')
    await submitAgentPrompt(page, 'first')
    await waitForAgentReply(page, 'One.')

    const uuid = await addBlock(page, { bundle: 'text' })
    await submitAgentPrompt(page, 'second')
    await waitForAgentReply(page, 'Two.')

    let transcript = await getAgentTranscript(page)
    expect(notes(transcript)).toEqual([
      expect.stringMatching(
        new RegExp(
          `^The user changed the page since your last response: ".+" on paragraph ${uuid}\\. What you read of this paragraph before is outdated\\.$`,
        ),
      ),
    ])
    // Before the message it came with, and after the model's response.
    expect(
      afterOpening(transcript).map((row) =>
        row.seen.map((block) => block.type),
      ),
    ).toEqual([['text'], ['text'], ['note'], ['text'], ['text']])
    expect(transcript.requests.map((r) => r.verdict.unchanged)).toEqual([
      true,
      true,
    ])

    // Reported once.
    await submitAgentPrompt(page, 'third')
    await waitForAgentReply(page, 'Three.')
    transcript = await getAgentTranscript(page)
    expect(notes(transcript)).toHaveLength(1)
  })

  it("leave out the agent's own, until the user undoes them", async () => {
    const page = await open([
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
                { bundle: 'title', contentFields: { field_title: 'Trams' } },
              ],
            },
          },
        ],
      },
      reply('Added.'),
      reply('Nothing new.'),
      reply('I see.'),
    ])
    await openSidebar(page, 'agent')
    const before = await blockCount(page)
    await submitAgentPrompt(page, 'Add a title.')
    await waitForAgentReply(page, 'Added.')
    await expect.poll(() => blockCount(page)).toBe(before + 1)

    await submitAgentPrompt(page, 'Anything else?')
    await waitForAgentReply(page, 'Nothing new.')
    expect(notes(await getAgentTranscript(page))).toEqual([])

    await undo(page)
    await expect.poll(() => blockCount(page)).toBe(before)
    await submitAgentPrompt(page, 'I undid it.')
    await waitForAgentReply(page, 'I see.')
    // The history names no paragraph for a mutation that adds several.
    expect(notes(await getAgentTranscript(page))).toEqual([
      expect.stringMatching(
        /^The user changed the page since your last response: undone: ".+" \(which paragraph isn't known\)\. What you read of the page before may be outdated\.$/,
      ),
    ])
  })

  it('made while a text is rewritten come with its result', async () => {
    const page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/reading', 'reading'),
      {
        mockScript: [
          { type: 'routing', tools: ['delegate_text_rewrite'] },
          {
            type: 'agent',
            content: [
              {
                type: 'tool_use',
                id: 'tu_rewrite',
                name: 'delegate_text_rewrite',
                input: {
                  request: { template: 'rewrite', instruction: 'Rewrite it.' },
                  fields: [
                    {
                      uuid: seedUuid('paragraph', 'reading-title'),
                      fieldName: 'field_title',
                    },
                  ],
                },
              },
            ],
          },
          { type: 'stream', content: '[[[FIELD:0]]]\n[[[FULL]]]\nRewritten.' },
          reply('One.'),
          reply('Two.'),
        ],
      },
    )
    pages.push(page)
    // The time in which the model writes the text.
    let write = () => {}
    const written = new Promise<void>((resolve) => {
      write = resolve
    })
    const requested = page.waitForRequest('**/api/blokkli/agent/stream')
    await page.route('**/api/blokkli/agent/stream', async (route) => {
      await written
      await route.continue()
    })
    await openSidebar(page, 'agent')
    await submitAgentPrompt(page, 'Rewrite the title.')
    await requested

    const uuid = await addBlock(page, { bundle: 'text' })
    write()
    await applyDiff(page)
    await waitForAgentReply(page, 'One.')

    // The user's change, and not the rewrite.
    const told = [
      expect.stringMatching(
        new RegExp(
          `^While you were working, the user changed the page: ".+" on paragraph ${uuid}\\. What you read of this paragraph before is outdated\\.$`,
        ),
      ),
    ]
    expect(notes(await getAgentTranscript(page))).toEqual(told)
    // Once.
    await submitAgentPrompt(page, 'Anything else?')
    await waitForAgentReply(page, 'Two.')
    expect(notes(await getAgentTranscript(page))).toEqual(told)
  })

  it('leave out a translation of the agent', async () => {
    const page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/de/mitteilungen', 'notices'),
      {
        mockScript: [
          { type: 'routing', tools: ['auto_translate_paragraphs'] },
          {
            type: 'agent',
            content: [
              {
                type: 'tool_use',
                id: 'tu_translate',
                name: 'auto_translate_paragraphs',
                input: {
                  uuids: [seedUuid('paragraph', 'notices-first-title')],
                },
              },
            ],
          },
          reply('Translated.'),
          reply('Nothing new.'),
        ],
      },
    )
    pages.push(page)
    await openSidebar(page, 'agent')
    await submitAgentPrompt(page, 'Translate the title.')
    const stored = nextMutation(page, 'pbBulkTranslateFieldValues')
    await applyDiff(page)
    await stored
    await waitForAgentReply(page, 'Translated.')
    await submitAgentPrompt(page, 'Anything else?')
    await waitForAgentReply(page, 'Nothing new.')
    expect(notes(await getAgentTranscript(page))).toEqual([])
  })

  it('made since a conversation was saved come when it goes on', async () => {
    const script = [reply('One.'), reply('Two.')]
    const writer = await open(script)
    await openSidebar(writer, 'agent')
    const saved = nextMutation(
      writer,
      'pbAgentConversationUpsert',
      (variables) => variables.dataUser.includes('One.'),
    )
    await submitAgentPrompt(writer, 'first')
    await saved
    // After the save: the conversation has no record of it.
    const uuid = await addBlock(writer, { bundle: 'text' })

    const reader = await open([{ type: 'restore' }, ...script])
    await openSidebar(reader, 'agent')
    await waitForAgentReply(reader, 'One.')
    await submitAgentPrompt(reader, 'second')
    await waitForAgentReply(reader, 'Two.')

    expect(notes(await getAgentTranscript(reader))).toEqual([
      expect.stringMatching(
        new RegExp(
          `^The page has a change that this conversation doesn't show: ".+" on paragraph ${uuid}\\. What you read of this paragraph before is outdated\\.$`,
        ),
      ),
    ])
  })

  // The edit state is the same in every language, but Drupal translates its
  // labels: "Add Title" is "Add Titel" on the German page.
  it("are none when only the page's language changes", async () => {
    const page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/library', 'translated'),
      {
        // The German page restores the conversation.
        mockScript: [
          { type: 'restore' },
          reply('One.'),
          reply('Two.'),
          reply('Three.'),
        ],
      },
    )
    pages.push(page)
    const lastLabel = () =>
      withApp(page, (app) => app.state.mutations.value.at(-1)?.plugin?.label)

    await addBlock(page, { bundle: 'title' })
    await openSidebar(page, 'agent')
    const saved = nextMutation(page, 'pbAgentConversationUpsert', (variables) =>
      variables.dataUser.includes('One.'),
    )
    await submitAgentPrompt(page, 'first')
    await waitForAgentReply(page, 'One.')
    await saved
    expect(await lastLabel()).toBe('Add Title')

    await switchLanguage(page, 'de')
    await openSidebar(page, 'agent')
    await waitForAgentReply(page, 'One.')
    expect(await lastLabel()).toBe('Add Titel')

    // The message can still be sent again: the page can go back to it.
    expect(
      await page.locator('[data-test="agent-message-retry"]').count(),
    ).toBe(1)
    await submitAgentPrompt(page, 'second')
    await waitForAgentReply(page, 'Two.')
    expect(notes(await getAgentTranscript(page))).toEqual([])

    // A change of the user is still told.
    const uuid = await addBlock(page, { bundle: 'text' })
    await submitAgentPrompt(page, 'third')
    await waitForAgentReply(page, 'Three.')
    expect(notes(await getAgentTranscript(page))).toEqual([
      expect.stringContaining(`on paragraph ${uuid}`),
    ])
  })
})
