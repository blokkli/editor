import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import type { MockScript } from '#blokkli/agent/shared/types'
import { pageStructure } from '../../support/blocks'
import {
  answerAgentQuestion,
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

const PROMPT =
  'Create columns with a title and 3 texts about the new blökkli AI feature.'

const SCRIPT: MockScript = [
  {
    type: 'user',
    content: PROMPT,
  },
  {
    type: 'agent',
    content: [
      { type: 'text', text: 'Sure! Which title fits best?' },
      {
        type: 'tool_use',
        id: 'tu_ask',
        name: 'ask_question',
        input: {
          questions: [
            {
              header: 'Title',
              question: 'Which title fits best?',
              options: [
                {
                  label: 'Meet your new blökkli AI agent',
                  description: 'It says what is new.',
                },
                { label: 'Your AI editing partner' },
                { label: 'AI magic, built into blökkli' },
              ],
              multiSelect: false,
            },
            {
              header: 'Texts',
              question: 'The page has no texts yet. How many should I write?',
              options: [{ label: 'Two' }, { label: 'Three' }],
              multiSelect: false,
            },
          ],
        },
      },
    ],
  },
  {
    type: 'agent',
    content: [
      { type: 'text', text: 'Adding the columns now.' },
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
              bundle: 'columns',
              children: {
                field_left: [
                  {
                    bundle: 'title',
                    contentFields: {
                      field_title: 'Meet your new blökkli AI agent',
                    },
                  },
                ],
                field_right: [
                  {
                    bundle: 'text',
                    contentFields: {
                      field_text:
                        'Ask in natural language and let the agent rearrange your page.',
                    },
                  },
                  {
                    bundle: 'text',
                    contentFields: {
                      field_text:
                        'The agent understands page structure and calls real tools.',
                    },
                  },
                  {
                    bundle: 'text',
                    contentFields: {
                      field_text:
                        'Every mutation is auditable and reversible from the editor toolbar.',
                    },
                  },
                ],
              },
            },
          ],
        },
      },
    ],
  },
  {
    type: 'agent',
    content: [{ type: 'text', text: 'Done! Your columns have been added.' }],
  },
]

/**
 * End-to-end test of an `ask_question` → `add_paragraphs` flow against an
 * empty page ("Empty", content/nodes/empty.yml). The mock provider replays
 * three agent turns:
 *
 *   1. Ask the user which title to use and how many texts to write (one
 *      `ask_question` with two questions).
 *   2. Add columns with the chosen title on the left and 3 texts on the right
 *      (`add_paragraphs`).
 *   3. Confirm the operation is done.
 *
 * The mock provider ignores user input at replay time — turn 2 plays
 * regardless of which option the user picks. The test simulates picking the
 * first option, then asserts the columns + nested children landed in the
 * node's `field_paragraphs` with the correct host/field linkage.
 */
describe('agent: ask_question, then add_paragraphs', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/empty', 'empty'),
      { mockScript: SCRIPT },
    )
  })

  afterAll(async () => {
    await page.close()
  })

  test('asks for a title, then adds columns with a title and 3 texts', async () => {
    await openAgentPanel(page)
    await submitAgentPrompt(page, PROMPT)

    // The title's first option, then the second of the texts'.
    await answerAgentQuestion(page, [0, 1])

    // The reply comes after the tool's mutation, so Drupal has stored it.
    await waitForAgentReply(page, 'Done!')

    // The agent got an answer per question: the label it had written.
    const blocks = (await getAgentTranscript(page)).messages.flatMap(
      (row) => row.seen,
    )
    const call = blocks.find(
      (block) => block.type === 'tool_use' && block.name === 'ask_question',
    )
    const answer = blocks.find(
      (block) =>
        block.type === 'tool_result' &&
        call?.type === 'tool_use' &&
        block.tool_use_id === call.id,
    )
    expect(
      answer?.type === 'tool_result' && JSON.parse(String(answer.content)),
    ).toEqual({
      answers: [
        { header: 'Title', selected: 'Meet your new blökkli AI agent' },
        { header: 'Texts', selected: 'Three' },
      ],
      label: 'Title -> Meet your new blökkli AI agent\nTexts -> Three',
    })

    // The conversation keeps a line per question: its header and the answer.
    expect(
      await page
        .locator('[data-test="agent-tool"][data-test-tool="ask_question"]')
        .locator('[data-test="agent-row-text"]')
        .innerText(),
    ).toBe('Title -> Meet your new blökkli AI agent\nTexts -> Three')

    expect(await pageStructure(page, { rootField: 'field_paragraphs' }))
      .toMatchInlineSnapshot(`
      [
        {
          "bundle": "columns",
          "fields": {
            "field_left": [
              {
                "bundle": "title",
                "props": {
                  "title": "Meet your new blökkli AI agent",
                },
              },
            ],
            "field_right": [
              {
                "bundle": "text",
                "props": {
                  "text": "Ask in natural language and let the agent rearrange your page.",
                },
              },
              {
                "bundle": "text",
                "props": {
                  "text": "The agent understands page structure and calls real tools.",
                },
              },
              {
                "bundle": "text",
                "props": {
                  "text": "Every mutation is auditable and reversible from the editor toolbar.",
                },
              },
            ],
          },
        },
      ]
    `)
  })
})
