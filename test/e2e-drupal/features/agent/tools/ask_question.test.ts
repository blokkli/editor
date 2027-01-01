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
import { editorPath, openEditor, withApp } from '../../../support/session'
import { addBlock } from '../../../support/blocks'

const HEADER = 'Table from the library'

const QUESTION =
  'The table comes from the library, so a change of it shows on every page that uses it.\n\nWhere should the entry change?'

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

const question = (multiSelect: boolean) => ({
  header: HEADER,
  question: QUESTION,
  options: OPTIONS,
  multiSelect,
})

/** A second and a third question, about a paragraph each. */
const MORE = [
  {
    header: 'Intro',
    question: 'Should I shorten the intro?',
    options: [{ label: 'Yes' }, { label: 'No' }],
    multiSelect: false,
  },
  {
    header: 'Headings',
    question: 'Which headings should I rewrite?',
    options: [{ label: 'The first' }, { label: 'The second' }],
    multiSelect: true,
  },
]

type Definition = {
  properties: {
    questions: {
      minItems: number
      maxItems: number
      items: {
        properties: {
          options: {
            items: { properties: Record<string, unknown>; required: string[] }
          }
        } & Record<string, unknown>
        required: string[]
      }
    }
  }
}

/**
 * The `ask_question` tool through its card (the `runComponentTool` test seam:
 * no model, no WebSocket): what a question and an option are, what the card
 * shows of them, how several questions are answered, and what the agent gets
 * as the answer.
 *
 * Page lifecycle: one editor page with the `test-cases` sidebar open. A
 * question changes nothing on the page, and every test answers its own. The
 * last test adds two paragraphs for its questions to be about.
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
  const title = () => card().locator('[data-test="tool-card-title"]')
  const position = () =>
    card().locator('[data-test="agent-ask-question-position"]')
  const back = () => card().locator('[data-test="agent-ask-question-back"]')
  const next = () => card().locator('[data-test="agent-ask-question-next"]')
  const confirm = () =>
    card().locator('[data-test="agent-ask-question-confirm"]')
  const radios = () => card().locator('[data-test="form-radio-input"]')
  const boxes = () => card().locator('[data-test="form-checkbox-input"]')

  function ask(
    questions: Record<string, unknown>[],
  ): Promise<AskQuestionResult> {
    return runComponentTool<AskQuestionResult>(page, 'ask_question', {
      questions,
    })
  }

  test('a call has 1 to 4 questions, each with a header; an option is a label, and a description where it needs one', async () => {
    const definition = await page.evaluate(() =>
      window.__BLOKKLI__!.test!.getAgentToolDefinition('ask_question'),
    )
    const questions = (definition.input_schema as Definition).properties
      .questions
    expect([questions.minItems, questions.maxItems]).toEqual([1, 4])
    expect(Object.keys(questions.items.properties)).toEqual([
      'header',
      'question',
      'options',
      'multiSelect',
      'paragraphUuids',
    ])
    expect(questions.items.required).toEqual([
      'header',
      'question',
      'options',
      'multiSelect',
    ])
    const option = questions.items.properties.options.items
    expect(Object.keys(option.properties)).toEqual(['label', 'description'])
    expect(option.required).toEqual(['label'])
  })

  test('the header is the card’s title and the question its text; the answer is the picked label', async () => {
    const done = ask([question(false)])
    await card().waitFor()

    expect(await title().innerText()).toBe(HEADER)
    // Text with its paragraphs, as the agent wrote it.
    expect(
      await card().locator('[data-test="agent-ask-question-text"]').innerText(),
    ).toBe(QUESTION)
    // One question: nothing to step through.
    expect(await position().count()).toBe(0)
    expect(await back().count()).toBe(0)
    expect(await next().count()).toBe(0)

    expect(
      await card()
        .locator('[data-test="form-option-description"]')
        .allTextContents(),
    ).toEqual([OPTIONS[0]!.description, OPTIONS[1]!.description])
    // The three options and "None of the above".
    expect(await radios().count()).toBe(4)
    expect(await confirm().isDisabled()).toBe(true)

    await radios().nth(1).click()
    await confirm().click()
    expect(await done).toEqual({
      answers: [{ header: HEADER, selected: 'On this page only' }],
      label: `${HEADER} -> On this page only`,
    })
  })

  test('an answer of the user’s own is none of the options', async () => {
    const done = ask([question(false)])
    await card().waitFor()

    await radios().last().click()
    // It needs words.
    expect(await confirm().isDisabled()).toBe(true)
    await card()
      .locator('[data-test="agent-ask-question-own-answer"]')
      .fill('Ask the depot first')
    await confirm().click()
    expect(await done).toEqual({
      answers: [
        { header: HEADER, selected: null, ownAnswer: 'Ask the depot first' },
      ],
      label: `${HEADER} -> Ask the depot first`,
    })
  })

  test('several answers are their labels, in the order of the options', async () => {
    const done = ask([question(true)])
    await card().waitFor()

    // No "None of the above" where several can be picked.
    expect(await boxes().count()).toBe(3)
    await boxes().nth(2).click()
    await boxes().nth(0).click()
    await confirm().click()
    expect(await done).toEqual({
      answers: [{ header: HEADER, selected: ['In the library', 'Not at all'] }],
      label: `${HEADER} -> In the library, Not at all`,
    })
  })

  test('several questions are answered one at a time, and confirmed once', async () => {
    const done = ask([question(false), ...MORE])
    await card().waitFor()

    // The first: no way back, and none on before it has its answer.
    expect(await position().innerText()).toBe('1 / 3')
    expect(await title().innerText()).toBe(HEADER)
    expect(await back().isDisabled()).toBe(true)
    expect(await next().isDisabled()).toBe(true)
    expect(await confirm().count()).toBe(0)
    await radios().nth(0).click()
    await next().click()

    // The second, with its own header and options.
    await expect.poll(() => position().innerText()).toBe('2 / 3')
    expect(await title().innerText()).toBe('Intro')
    expect(await radios().count()).toBe(3)
    expect(await next().isDisabled()).toBe(true)

    // Back: the first question has the answer it was given.
    await back().click()
    await expect.poll(() => position().innerText()).toBe('1 / 3')
    expect(await radios().nth(0).isChecked()).toBe(true)
    await radios().nth(2).click()
    await next().click()

    await expect.poll(() => position().innerText()).toBe('2 / 3')
    await radios().nth(1).click()
    await next().click()

    // The last: "Confirm" in place of "Next".
    await expect.poll(() => position().innerText()).toBe('3 / 3')
    expect(await next().count()).toBe(0)
    expect(await confirm().isDisabled()).toBe(true)
    await boxes().nth(0).click()
    await boxes().nth(1).click()
    await confirm().click()

    expect(await done).toEqual({
      answers: [
        { header: HEADER, selected: 'Not at all' },
        { header: 'Intro', selected: 'No' },
        { header: 'Headings', selected: ['The first', 'The second'] },
      ],
      label: `${HEADER} -> Not at all\nIntro -> No\nHeadings -> The first, The second`,
    })
  })

  test('a rejected call has no answers', async () => {
    const done = ask([question(false), ...MORE])
    await card().waitFor()
    await radios().nth(0).click()

    await card().locator('[data-test="tool-card-cancel"]').click()
    expect((await done).answers).toBeNull()
    await card().waitFor({ state: 'detached' })
  })

  test('refuses two options with the same label, and says in which question', async () => {
    await expect(
      ask([
        question(false),
        {
          ...MORE[0],
          options: [{ label: 'Yes' }, { label: 'No' }, { label: 'Yes' }],
        },
      ]),
    ).rejects.toThrow(/"Intro".*same label/)
    expect(await card().count()).toBe(0)
  })

  test('refuses more than four questions', async () => {
    await expect(
      ask([question(false), ...MORE, ...MORE, ...MORE]),
    ).rejects.toThrow()
    expect(await card().count()).toBe(0)
  })

  // Last: it adds paragraphs to the page.
  test('the page shows the paragraphs that the question in view is about', async () => {
    const first = await addBlock(page, {
      bundle: 'text',
      fieldName: 'field_paragraphs',
    })
    const second = await addBlock(page, {
      bundle: 'text',
      fieldName: 'field_paragraphs',
    })
    const selected = () =>
      withApp(page, (app) => [...app.selection.uuids.value])

    const done = ask([
      { ...MORE[0], paragraphUuids: [first] },
      { ...MORE[1], paragraphUuids: [second] },
    ])
    await card().waitFor()
    await expect.poll(selected).toEqual([first])

    await radios().nth(0).click()
    await next().click()
    await expect.poll(selected).toEqual([second])

    await back().click()
    await expect.poll(selected).toEqual([first])

    await next().click()
    await boxes().nth(0).click()
    await confirm().click()
    expect((await done).answers).toHaveLength(2)
  })
})
