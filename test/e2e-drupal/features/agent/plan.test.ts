import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { MockScript } from '#blokkli/agent/shared/types'
import {
  getAgentTranscript,
  openAgentPanel,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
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

const plan: MockScript[number] = {
  type: 'agent',
  content: [
    {
      type: 'tool_use',
      id: 'tu_plan',
      name: 'create_plan',
      input: {
        title: 'Rework the page',
        steps: [
          { label: 'Prices', description: 'Move the prices to the top.' },
          { label: 'Title', description: 'A new title.' },
        ],
      },
    },
  ],
}

const planWithoutPrices: MockScript[number] = {
  type: 'agent',
  content: [
    {
      type: 'tool_use',
      id: 'tu_plan_2',
      name: 'create_plan',
      input: {
        title: 'Rework the page, without the prices',
        steps: [{ label: 'Title', description: 'A new title.' }],
      },
    },
  ],
}

/** The rows of buttons below the input: none while a plan waits. */
const inputButtons = (page: Page) =>
  page
    .locator(
      '[data-test="agent-more"], [data-test="agent-new-conversation"], [data-test="agent-cancel"], [data-test="agent-submit"]',
    )
    .count()

/** What the model was told about a plan: its call's result. */
async function planResult(page: Page, id = 'tu_plan'): Promise<unknown> {
  const transcript = await getAgentTranscript(page)
  const result = transcript.messages
    .flatMap((message) => message.seen)
    .find((block) => block.type === 'tool_result' && block.tool_use_id === id)
  return result?.type === 'tool_result' ? JSON.parse(result.content) : null
}

/**
 * "Reject" is one of the plan's two answers, with what should change in the
 * field above it. With a reason the agent is told to make a new plan from it;
 * without one its turn ends, and it asks nothing.
 */
describe('agent: a plan that the user rejects', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  const pages: Page[] = []

  beforeAll(() => {
    resetSandbox(sandbox)
  })

  afterAll(async () => {
    await Promise.all(pages.map((page) => page.close()))
  })

  const rejected = (page: Page) =>
    page.locator('[data-test="agent-notice"][data-test-notice="plan_rejected"]')

  async function waiting(script: MockScript): Promise<Page> {
    const page = await openEditor(sandbox, 'Anna Keller', PATH, {
      mockScript: script,
    })
    pages.push(page)
    await openAgentPanel(page)
    await submitAgentPrompt(page, 'Rework the page.')
    await page.locator('[data-test="agent-plan-approve"]').waitFor()
    return page
  }

  it('tells the agent why, which answers with a new plan', async () => {
    const page = await waiting([plan, planWithoutPrices])

    // The plan's card is the only way to go on.
    expect(await inputButtons(page)).toBe(0)

    // Enter is a new line in the reason's field, not the answer.
    const reason = page.locator('[data-test="agent-plan-reason"]')
    await reason.fill('Leave the prices.')
    await reason.press('Enter')
    await reason.pressSequentially('Keep the history.')
    expect(await page.locator('[data-test="agent-plan-approve"]').count()).toBe(
      1,
    )
    expect(await rejected(page).count()).toBe(0)

    await page.locator('[data-test="agent-plan-reject"]').click()

    // The new plan has one step, and waits with an empty field: the card of
    // the plan before may not have left yet.
    const steps = page.locator('[data-test="agent-plan-step"]')
    await expect.poll(() => steps.count()).toBe(1)
    await expect.poll(() => reason.inputValue()).toBe('')
    expect(await inputButtons(page)).toBe(0)

    expect(await rejected(page).count()).toBe(1)
    expect(
      await rejected(page)
        .locator('[data-test="agent-row-detail"]')
        .textContent(),
    ).toContain('Leave the prices.\nKeep the history.')
    expect(await planResult(page, 'tu_plan')).toMatchObject({
      approved: false,
      reason: 'Leave the prices.\nKeep the history.',
    })

    // The second rejection, without a word, ends the turn.
    await page.locator('[data-test="agent-plan-reject"]').click()
    await page
      .locator('[data-test="agent-plan"]')
      .waitFor({ state: 'detached' })
    await page.locator('[data-test="agent-submit"]').waitFor()
    expect(await rejected(page).count()).toBe(2)
    expect(await planResult(page, 'tu_plan_2')).toMatchObject({
      approved: false,
    })
  })

  it('ends the turn without a reason, and asks nothing', async () => {
    const page = await waiting([plan, text('Only the title, then.')])

    await page.locator('[data-test="agent-plan-reject"]').click()
    await page
      .locator('[data-test="agent-plan"]')
      .waitFor({ state: 'detached' })

    // The agent is done: the input is back, with nothing said or asked.
    await page.locator('[data-test="agent-submit"]').waitFor()
    expect(await rejected(page).count()).toBe(1)
    expect(
      await rejected(page).locator('[data-test="agent-row-detail"]').count(),
    ).toBe(0)
    expect(
      await page.locator('[data-test="agent-assistant-message"]').count(),
    ).toBe(0)
    expect(await page.locator('[data-test="agent-ask-question"]').count()).toBe(
      0,
    )
    const transcript = await getAgentTranscript(page)
    expect(transcript.requests).toHaveLength(1)
    expect(await planResult(page)).toMatchObject({ approved: false })
    expect(await planResult(page)).not.toHaveProperty('reason')

    // The user says what they want with their next message.
    await submitAgentPrompt(page, 'Only the title.')
    await waitForAgentReply(page, 'Only the title, then.')
  })
})
