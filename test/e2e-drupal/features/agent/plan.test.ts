import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { MockScript } from '#blokkli/agent/shared/types'
import { openAgentPanel, submitAgentPrompt } from '../../support/agent'
import { resetSandbox, sandboxHost, workerSandbox } from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'

const PATH = editorPath('/en/empty', 'empty')

const text = (content: string): MockScript[number] => ({
  type: 'agent',
  content: [{ type: 'text', text: content }],
})

const script: MockScript = [
  {
    type: 'agent',
    content: [
      {
        type: 'tool_use',
        id: 'tu_plan',
        name: 'create_plan',
        input: {
          title: 'Rework the page',
          steps: [
            { label: 'Look', description: 'Search for “tram”.' },
            { label: 'Title', description: 'A new title: **“Trams”**.' },
            { label: 'Links', description: 'Check all links.' },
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
        id: 'tu_search',
        name: 'search_text',
        input: { query: 'tram', limit: 5 },
      },
      {
        type: 'tool_use',
        id: 'tu_done',
        name: 'complete_plan_step',
        input: {},
      },
    ],
  },
  // The turn ends with the plan's second step open.
  text('Paused.'),
  text('Paused.'),
  text('Paused.'),
]

/** Each step: its status, its description if it's shown, and its toggle. */
function steps(page: Page) {
  return page.locator('[data-test="agent-plan-step"]').evaluateAll((elements) =>
    elements.map((step) => ({
      status: step.getAttribute('data-test-status'),
      description:
        step
          .querySelector('[data-test="agent-plan-step-description"]')
          ?.textContent?.trim() ?? null,
      expanded:
        step
          .querySelector('[data-test="agent-plan-step-toggle"]')
          ?.getAttribute('aria-expanded') ?? null,
    })),
  )
}

/**
 * The user approves a plan by what its steps will do, so all of it is in view
 * then. While the plan runs, a step's description is one click away.
 */
describe('agent: what a plan shows of its steps', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(sandbox, 'Anna Keller', PATH, {
      mockScript: script,
    })
    await openAgentPanel(page)
  })

  afterAll(async () => {
    await page.close()
  })

  it('shows every description while it waits for the approval', async () => {
    await submitAgentPrompt(page, 'Rework the page.')
    await page.locator('[data-test="agent-plan-approve"]').waitFor()

    // Nothing to open or close.
    expect(await steps(page)).toEqual([
      {
        status: 'pending',
        description: 'Search for “tram”.',
        expanded: null,
      },
      {
        status: 'pending',
        description: 'A new title: “Trams”.',
        expanded: null,
      },
      { status: 'pending', description: 'Check all links.', expanded: null },
    ])
  })

  it('closes them when the plan runs', async () => {
    await page.locator('[data-test="agent-plan-approve"]').click()

    await expect
      .poll(() => steps(page))
      .toEqual([
        { status: 'completed', description: null, expanded: 'false' },
        { status: 'in_progress', description: null, expanded: 'false' },
        { status: 'pending', description: null, expanded: 'false' },
      ])
  })

  it('opens and closes a single step', async () => {
    const toggle = page
      .locator('[data-test="agent-plan-step-toggle"]')
      .filter({ hasText: 'Title' })
    await toggle.click()
    await expect
      .poll(() => steps(page))
      .toMatchObject([
        { description: null, expanded: 'false' },
        { description: 'A new title: “Trams”.', expanded: 'true' },
        { description: null, expanded: 'false' },
      ])

    await toggle.click()
    await expect
      .poll(async () => (await steps(page)).map((step) => step.description))
      .toEqual([null, null, null])
  })
})
