import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import { openSidebar } from '../../../support/sidebar'
import { runComponentTool } from '../../../support/agent'
import type { AskQuestionResult } from '../../../../../src/modules/agent/runtime/app/tools/ask_question/index'
import {
  resetSandbox,
  sandboxHost,
  workerSandbox,
} from '../../../support/sandbox'
import { editorPath, openEditor } from '../../../support/session'

const QUESTION = 'Where should the entry change?'

const OPTIONS = [
  {
    label: 'In the library',
    description: 'The change shows on every page that uses the table.',
  },
  {
    label: 'On this page only',
    description: 'The table is detached from the library.',
  },
  { label: 'Not at all' },
]

/**
 * The `ask_question` tool through its card (the `runComponentTool` test seam:
 * no model, no WebSocket): what an option is, what the card shows of it, and
 * what the agent gets as the answer.
 *
 * Page lifecycle: one editor page with the `test-cases` sidebar open. A
 * question changes nothing on the page, and every test answers its own.
 */
describe('agent: ask_question', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/empty', 'empty'),
    )
    await openSidebar(page, 'test-cases')
  })

  afterAll(async () => {
    await page.close()
  })

  const card = () => page.locator('[data-test="agent-ask-question"]')
  const confirm = () =>
    page.locator('[data-test="agent-ask-question-confirm"]').click()

  function ask(multiSelect: boolean): Promise<AskQuestionResult> {
    return runComponentTool<AskQuestionResult>(page, 'ask_question', {
      question: QUESTION,
      options: OPTIONS,
      multiSelect,
    })
  }

  test('an option is a label, and a description where it needs one', async () => {
    const definition = await page.evaluate(() =>
      window.__BLOKKLI__!.test!.getAgentToolDefinition('ask_question'),
    )
    const option = (
      definition.input_schema as {
        properties: {
          options: {
            items: { properties: Record<string, unknown>; required: string[] }
          }
        }
      }
    ).properties.options.items
    expect(Object.keys(option.properties)).toEqual(['label', 'description'])
    expect(option.required).toEqual(['label'])
  })

  test('shows an option’s description, and answers with the picked label', async () => {
    const done = ask(false)
    await card().waitFor()

    expect(
      await card()
        .locator('[data-test="form-option-description"]')
        .allTextContents(),
    ).toEqual([OPTIONS[0]!.description, OPTIONS[1]!.description])
    // The three options and "None of the above".
    const radios = card().locator('[data-test="form-radio-input"]')
    expect(await radios.count()).toBe(4)

    await radios.nth(1).click()
    await confirm()
    expect(await done).toEqual({
      selected: 'On this page only',
      label: `${QUESTION} -> On this page only`,
    })
  })

  test('an answer of the user’s own is none of the options', async () => {
    const done = ask(false)
    await card().waitFor()

    await card().locator('[data-test="form-radio-input"]').last().click()
    await card()
      .locator('[data-test="agent-ask-question-own-answer"]')
      .fill('Ask the depot first')
    await confirm()
    expect(await done).toEqual({
      selected: null,
      ownAnswer: 'Ask the depot first',
      label: `${QUESTION} -> Ask the depot first`,
    })
  })

  test('several answers are their labels, in the order of the options', async () => {
    const done = ask(true)
    await card().waitFor()

    const boxes = card().locator('[data-test="form-checkbox-input"]')
    // No "None of the above" where several can be picked.
    expect(await boxes.count()).toBe(3)
    await boxes.nth(2).click()
    await boxes.nth(0).click()
    await confirm()
    expect(await done).toEqual({
      selected: ['In the library', 'Not at all'],
      label: `${QUESTION} -> In the library, Not at all`,
    })
  })

  test('refuses two options with the same label', async () => {
    await expect(
      runComponentTool(page, 'ask_question', {
        question: QUESTION,
        options: [{ label: 'Yes' }, { label: 'No' }, { label: 'Yes' }],
        multiSelect: false,
      }),
    ).rejects.toThrow(/same label/)
    expect(await card().count()).toBe(0)
  })
})
