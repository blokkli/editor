import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import {
  getAgentTranscript,
  openAgentPanel,
  submitAgentPrompt,
  transcriptNotes,
  waitForAgentReply,
} from '../../support/agent'
import type { MockScript, Transcript } from '#blokkli/agent/shared/types'
import { resetSandbox, sandboxHost, workerSandbox } from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'

const EMPTY_PATH = editorPath('/en/empty', 'empty')

/**
 * What the model is told of the editor's edit mode.
 *
 * The system prompt and the tools of a conversation don't depend on the mode:
 * they are written once, and the mode can change while the conversation runs.
 * So every tool is declared in every mode, with the modes it is limited to in
 * its description, and a call the mode doesn't allow is refused
 * (`mode-guard.test.ts`). The mode itself, the content language and the page's
 * title come with the user's first message, as notes.
 *
 * One page per mode: editing (Anna on the page "Empty", which makes her the
 * owner of its edit state), translating (Anna on the German translation of the
 * page "Library"), read-only (Lea on the page "Empty", whose edit state is
 * Anna's). Each runs a single scripted turn.
 *
 * Representative tools:
 *  - `add_paragraphs`  always declared in full, editing only
 *  - `auto_translate_paragraphs`  always declared in full, translating only
 *  - `ask_question`  always declared in full, all modes
 *  - `update_text_fields`  loaded on demand, editing and translating
 *  - `delete_paragraphs`  loaded on demand, editing only
 *  - `get_page_structure`  loaded on demand, all modes
 */
describe('agent: edit mode context and tool availability', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let editingPage: Page
  let translatingPage: Page
  let readonlyPage: Page

  let editing: Transcript
  let translating: Transcript
  let readonly: Transcript

  const mockScript: MockScript = [
    { type: 'user', content: 'hello' },
    { type: 'agent', content: [{ type: 'text', text: 'Scripted reply.' }] },
  ]

  async function runTurnAndGetTranscript(page: Page): Promise<Transcript> {
    await openAgentPanel(page)
    await submitAgentPrompt(page, 'hello')
    await waitForAgentReply(page, 'Scripted reply.')
    return getAgentTranscript(page)
  }

  beforeAll(async () => {
    resetSandbox(sandbox)
    ;[editingPage, translatingPage] = await Promise.all([
      openEditor(sandbox, 'Anna Keller', EMPTY_PATH, { mockScript }),
      openEditor(
        sandbox,
        'Anna Keller',
        editorPath('/de/bibliothek', 'translated'),
        { mockScript },
      ),
    ])
    // Anna's editor created the edit state, so Lea's is read-only.
    readonlyPage = await openEditor(sandbox, 'Lea Steiner', EMPTY_PATH, {
      mockScript,
    })
  }, 60000)

  afterAll(async () => {
    await Promise.all([
      editingPage.close(),
      translatingPage.close(),
      readonlyPage.close(),
    ])
  })

  function systemSection(transcript: Transcript, id: string): string {
    const section = transcript.system.find((s) => s.id === id)
    expect(section, `system prompt section "${id}"`).toBeTruthy()
    return section!.content
  }

  function tool(transcript: Transcript, name: string) {
    const found = transcript.tools.find((t) => t.name === name)
    expect(found, `tool "${name}"`).toBeTruthy()
    return found!
  }

  /**
   * The `available-tools` section lists each tool to load in a line that
   * begins with its name. Match that form: a line can name another tool
   * (search_media's, in add_media_paragraph's), so a bare substring check
   * false-positives.
   */
  function toolLine(name: string): string {
    return '\n- `' + name + '`: '
  }

  // The tests after this one read its transcripts.
  test('every mode declares every tool, by name', async () => {
    ;[editing, translating, readonly] = await Promise.all([
      runTurnAndGetTranscript(editingPage),
      runTurnAndGetTranscript(translatingPage),
      runTurnAndGetTranscript(readonlyPage),
    ])

    for (const transcript of [editing, translating, readonly]) {
      const names = transcript.tools.map((t) => t.name)
      expect(names).toEqual(names.toSorted())
      expect(names).toEqual(
        expect.arrayContaining([
          'add_paragraphs',
          'ask_question',
          'auto_translate_paragraphs',
          'delete_paragraphs',
          'get_page_structure',
          'update_text_fields',
          'load_tools',
          'load_skills',
          'create_plan',
          'complete_plan_step',
        ]),
      )
    }
    // The same page and the same role in another mode: the same tools and
    // the same system prompt.
    expect(readonly.tools).toEqual(editing.tools)
    expect(readonly.system).toEqual(editing.system)
  }, 45000)

  test('a tool says which modes it is limited to', () => {
    expect(tool(editing, 'add_paragraphs').description).toMatch(
      / Only in the edit mode "editing"\.$/,
    )
    expect(tool(editing, 'auto_translate_paragraphs').description).toMatch(
      / Only in the edit mode "translating"\.$/,
    )
    expect(tool(editing, 'update_text_fields').description).toMatch(
      / Only in the edit modes "editing" and "translating"\.$/,
    )
    expect(tool(editing, 'ask_question').description).not.toContain(
      'Only in the edit mode',
    )
  })

  test('the tools to load are deferred, and listed in every mode', () => {
    for (const transcript of [editing, translating, readonly]) {
      expect(tool(transcript, 'add_paragraphs').deferred).toBeUndefined()
      expect(tool(transcript, 'ask_question').deferred).toBeUndefined()
      expect(tool(transcript, 'load_tools').deferred).toBeUndefined()
      expect(tool(transcript, 'update_text_fields').deferred).toBe(true)
      expect(tool(transcript, 'delete_paragraphs').deferred).toBe(true)
      expect(tool(transcript, 'get_page_structure').deferred).toBe(true)

      const list = systemSection(transcript, 'available-tools')
      expect(list).toContain(toolLine('update_text_fields'))
      expect(list).toContain(toolLine('delete_paragraphs'))
      expect(list).toContain(toolLine('get_page_structure'))
      expect(list).not.toContain(toolLine('add_paragraphs'))
    }
  })

  // A tool's description and parameters come when it's loaded. One without
  // a summary would be listed with its whole description, in the part of
  // the system prompt that every conversation begins with.
  test('a tool to load is listed with a sentence, not with its description', () => {
    const list = systemSection(editing, 'available-tools')
    const lines = list.split('\n').filter((line) => line.startsWith('- `'))
    const deferred = editing.tools.filter((t) => t.deferred).map((t) => t.name)

    expect(lines.map((line) => /^- `(\w+)`: /.exec(line)?.[1]).sort()).toEqual(
      deferred.toSorted(),
    )
    for (const line of lines) {
      expect(line.length, line).toBeLessThan(180)
    }
    // Those that read stand before those that change the page.
    expect(list.indexOf('\nThey read:\n')).toBeGreaterThan(0)
    expect(list.indexOf('\nThey change the page:\n')).toBeGreaterThan(
      list.indexOf(toolLine('get_page_structure')),
    )
    expect(
      list.indexOf(
        toolLine('delete_paragraphs') + 'Delete paragraphs. (editing)',
      ),
    ).toBeGreaterThan(list.indexOf('\nThey change the page:\n'))
  })

  // A text that names a section has to name one that the system prompt has.
  test('the texts that name a section of the system prompt name its title', () => {
    const title = (id: string) => editing.system.find((s) => s.id === id)!.name
    expect(tool(editing, 'load_tools').description).toContain(
      `"${title('available-tools')}"`,
    )
    expect(tool(editing, 'search_content').description).toContain(
      `"${title('search')}"`,
    )
    // The refusal of a call that the mode doesn't allow names this heading.
    expect(systemSection(editing, 'editor')).toContain('\n### Edit modes\n')
  })

  test('the system prompt says what each mode allows, not which one it is', () => {
    for (const transcript of [editing, translating, readonly]) {
      const modes = systemSection(transcript, 'editor')
      expect(modes).toContain('- `editing`: ')
      expect(modes).toContain('- `translating`: ')
      expect(modes).toContain('- `readonly`: ')

      const pageContext = systemSection(transcript, 'page-context')
      expect(pageContext).not.toContain('edit mode is')
      expect(pageContext).not.toContain('language code for content')
    }
  })

  test("the first message comes with the editor's state", () => {
    const opening = (transcript: Transcript) =>
      transcriptNotes(transcript.messages[0]!)

    expect(opening(editing)).toEqual([
      expect.stringMatching(
        /^Editor state: the edit mode is "editing", the content language is "en"\./,
      ),
      'Page title: "Empty"',
      // No routing found a language in the message: the interface's.
      "The user's language is English.",
    ])
    expect(opening(translating)[0]).toMatch(
      /^Editor state: the edit mode is "translating", the content language is "de"\./,
    )
    expect(opening(readonly)[0]).toMatch(
      /^Editor state: the edit mode is "readonly", the content language is "en"\./,
    )
    // The title is the page's text: it is marked as such, and so never sent
    // as a message of the system.
    expect(editing.messages[0]!.seen[1]).toEqual({
      type: 'note',
      text: 'Page title: "Empty"',
      data: true,
    })
    // An entry of its own, written by the server before the user's message.
    expect(editing.messages[0]!.harness).toBe(true)
    expect(editing.messages[1]!.seen).toEqual([{ type: 'text', text: 'hello' }])
  })

  // The content language comes with the message, the page's source language
  // is in the system prompt: together they say whether a translation is
  // open, also in a mode that doesn't (a user who can't edit).
  test("the system prompt names the page's source language, whatever language is open", () => {
    for (const transcript of [editing, translating, readonly]) {
      expect(systemSection(transcript, 'page-context')).toContain(
        ' Its source language is "en": ',
      )
    }
  })
})
