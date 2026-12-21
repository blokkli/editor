import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { MockScript } from '#blokkli/agent/shared/types'
import {
  getAgentTranscript,
  openAgentPanel,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
import { openSidebar } from '../../support/sidebar'
import { nextMutation } from '../../support/mutations'
import { resetSandbox, sandboxHost, workerSandbox } from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'

// The page "Library" (content/nodes/translated.yml), in English and German.
const PATH_EN = editorPath('/en/library', 'translated')
const PATH_DE = editorPath('/de/bibliothek', 'translated')
const PROMPT = 'Remember this conversation.'
const REPLY = 'Restored scripted reply.'

// The page "Empty": the plan's conversation is this node's latest.
const PATH_PLAN = editorPath('/en/empty', 'empty')

const text = (value: string): MockScript[number] => ({
  type: 'agent',
  content: [{ type: 'text', text: value }],
})

/**
 * A plan of two steps. The model works on the first and then stops: it's
 * sent back to the step twice before the turn ends, the plan still running.
 * After the restore it completes the step, and stops again.
 */
const planScript: MockScript = [
  {
    type: 'agent',
    content: [
      {
        type: 'tool_use',
        id: 'p1',
        name: 'create_plan',
        input: {
          title: 'Two searches',
          steps: [
            { label: 'First', description: 'Search for the first word.' },
            { label: 'Second', description: 'Search for the second word.' },
          ],
        },
      },
    ],
  },
  {
    type: 'agent',
    content: [
      {
        type: 'tool_use',
        id: 't1',
        name: 'search_text',
        input: { query: 'first', limit: 5 },
      },
    ],
  },
  text('Paused.'),
  text('Paused.'),
  text('Paused.'),
  {
    type: 'agent',
    content: [
      { type: 'tool_use', id: 't2', name: 'complete_plan_step', input: {} },
    ],
  },
  text('Paused again.'),
  text('Paused again.'),
  text('Paused again.'),
]

/** The status of each step of the plan that the panel shows. */
function planSteps(page: Page): Promise<(string | null)[]> {
  return page
    .locator('[data-test="agent-plan"] [data-test="agent-plan-step"]')
    .evaluateAll((steps) =>
      steps.map((step) => step.getAttribute('data-test-status')),
    )
}

/**
 * Drupal saves the conversation after every turn, and the agent restores the
 * latest one when the editor opens again: the client's items, and the server's
 * snapshot (whose hash it verifies; a rejected snapshot would show nothing).
 *
 * Conversations belong to the node, not to a language: the German translation
 * restores the conversation started in English, so that the agent keeps its
 * context while the page is translated.
 *
 * The conversation is written before the tests, on a page of its own. The
 * reading pages have a script with a `restore` entry (scripted sessions
 * otherwise start empty) and send no prompt. They open the panel with
 * `openSidebar`: `openAgentPanel` starts a new conversation.
 */
describe('Agent conversations', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  const restore: MockScript = [{ type: 'restore' }]
  const pages: Page[] = []

  beforeAll(async () => {
    resetSandbox(sandbox)

    const writer = await openEditor(sandbox, 'Anna Keller', PATH_EN, {
      mockScript: [
        { type: 'user', content: PROMPT },
        { type: 'agent', content: [{ type: 'text', text: REPLY }] },
      ],
    })
    // Saved after the turn: the save with the reply.
    const saved = nextMutation(
      writer,
      'pbAgentConversationUpsert',
      (variables) => variables.dataUser.includes(REPLY),
    )
    await openAgentPanel(writer)
    await submitAgentPrompt(writer, PROMPT)
    await saved
    await writer.close()
  })

  afterEach(async () => {
    await Promise.all(pages.splice(0).map((page) => page.close()))
  })

  /** A page that restores the node's conversation, with its panel open. */
  async function openReader(path: string): Promise<Page> {
    const page = await openEditor(sandbox, 'Anna Keller', path, {
      mockScript: restore,
    })
    pages.push(page)
    await openSidebar(page, 'agent')
    return page
  }

  it('are restored when the editor opens again', async () => {
    const reader = await openReader(PATH_EN)
    await waitForAgentReply(reader, REPLY)
  })

  it('are there when the panel appears', async () => {
    // A message typed into a panel that came before its conversation would
    // reach a server that gets the conversation a moment later.
    const page = await openEditor(sandbox, 'Anna Keller', PATH_EN, {
      mockScript: restore,
    })
    pages.push(page)
    // How many replies the panel shows in the moment its input appears.
    const replies = page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          const check = () => {
            if (!document.querySelector('[data-test="agent-input"]')) {
              return false
            }
            resolve(
              document.querySelectorAll('[data-test="agent-assistant-message"]')
                .length,
            )
            return true
          }
          if (check()) return
          const observer = new MutationObserver(() => {
            if (check()) observer.disconnect()
          })
          observer.observe(document.body, { childList: true, subtree: true })
        }),
    )
    await openSidebar(page, 'agent')
    expect(await replies).toBe(1)
  })

  it('are restored in the translation', async () => {
    const reader = await openReader(PATH_DE)
    await waitForAgentReply(reader, REPLY)
  })

  it('go on with the plan that ran', async () => {
    const writer = await openEditor(sandbox, 'Anna Keller', PATH_PLAN, {
      mockScript: planScript,
    })
    pages.push(writer)
    const saved = nextMutation(
      writer,
      'pbAgentConversationUpsert',
      (variables) => variables.dataUser.includes('Paused.'),
    )
    await openAgentPanel(writer)
    await submitAgentPrompt(writer, 'Search twice.')
    await writer.locator('[data-test="agent-plan-approve"]').click()
    await saved
    expect(await planSteps(writer)).toEqual(['in_progress', 'pending'])
    await writer.close()

    // The plan is the server's: the editor shows what it restored.
    const reader = await openEditor(sandbox, 'Anna Keller', PATH_PLAN, {
      mockScript: [{ type: 'restore' }, ...planScript],
    })
    pages.push(reader)
    await openSidebar(reader, 'agent')
    await expect
      .poll(() => planSteps(reader))
      .toEqual(['in_progress', 'pending'])

    // The first step's work was done before the reload, so it's completed.
    await submitAgentPrompt(reader, 'Go on.')
    await waitForAgentReply(reader, 'Paused again.')
    expect(await planSteps(reader)).toEqual(['completed', 'in_progress'])
    const results = (await getAgentTranscript(reader)).messages
      .flatMap((message) => message.seen)
      .flatMap((block) =>
        block.type === 'tool_result'
          ? [[block.tool_use_id, JSON.parse(block.content)]]
          : [],
      )
    expect(Object.fromEntries(results).t2).toEqual({
      completed: 'First',
      next_step: {
        label: 'Second',
        description: 'Search for the second word.',
      },
    })
  })
})
