import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type {
  ClientMessage,
  GenericToolResultBlock,
  MockScript,
} from '#blokkli/agent/shared/types'
import {
  getAgentTranscript,
  keptImages,
  openAgentPanel,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
import { interceptAgentSocket } from '../../support/agentSocket'
import { nextMutation } from '../../support/mutations'
import { resetSandbox, sandboxHost, workerSandbox } from '../../support/sandbox'
import {
  BLOCKS_EDITOR_PATH,
  openEditor,
  waitForEditorReady,
} from '../../support/session'
import { openSidebar } from '../../support/sidebar'

const reply = (text: string): MockScript[number] => ({
  type: 'agent',
  content: [{ type: 'text', text }],
})

/** Restored after a reload, as a page without a script does it. */
const script: MockScript = [
  { type: 'restore' },
  {
    type: 'agent',
    content: [
      { type: 'text', text: 'Let me look at it.' },
      {
        type: 'tool_use',
        id: 'tu_look',
        name: 'take_screenshot',
        input: { devices: ['desktop', 'phone'] },
      },
    ],
  },
  reply('It looks fine.'),
  reply('Still fine.'),
  reply('Nothing to see.'),
]

const DESKTOP = { width: 1280, height: 900 }
const PHONE = { width: 390, height: 844 }

/**
 * A screenshot in the conversation: the pictures that a tool returns beside
 * its result. The user sees them in the tool's row; the model gets them with
 * the result. As for the images of a message, the conversation only names
 * them: the bytes are in the browser, and go to the server ahead of the
 * result and with a restore. The mock model refuses a request that names an
 * image whose bytes the server doesn't have, so a reply after the result says
 * that they arrived.
 *
 * One conversation, which the tests continue in their order.
 */
describe('agent: the pictures of a screenshot', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page
  /** What the editor sent the server, since it was emptied. */
  let sent: ClientMessage[] = []

  const row = () =>
    page.locator('[data-test="agent-tool"][data-test-tool="take_screenshot"]')
  const pictures = () => row().locator('[data-test="agent-image"]')

  /** The sizes of the pictures that the browser shows in the tool's row. */
  const drawn = () =>
    pictures()
      .locator('img')
      .evaluateAll((images: HTMLImageElement[]) =>
        images.map(({ naturalWidth, naturalHeight }) => ({
          width: naturalWidth,
          height: naturalHeight,
        })),
      )

  /** The tool's result, as the model has it. */
  async function result(): Promise<GenericToolResultBlock> {
    const transcript = await getAgentTranscript(page)
    const block = transcript.messages
      .flatMap((message) => message.seen)
      .find((block) => block.type === 'tool_result')
    if (block?.type !== 'tool_result') throw new Error('No result yet.')
    return block
  }

  /** Sends a message, and waits until the turn is stored. */
  async function send(text: string, answer: string): Promise<void> {
    const stored = nextMutation(
      page,
      'pbAgentConversationUpsert',
      (variables) => variables.dataUser.includes(answer),
    )
    await submitAgentPrompt(page, text)
    await waitForAgentReply(page, answer)
    await stored
  }

  /** The page anew, with the conversation that it had. */
  async function reload(): Promise<void> {
    sent = []
    await page.reload()
    await waitForEditorReady(page)
    await openSidebar(page, 'agent')
    await row().waitFor()
  }

  const types = () =>
    sent.map(({ type }) => type).filter((type) => type !== 'ping')

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(sandbox, 'Anna Keller', BLOCKS_EDITOR_PATH, {
      mockScript: script,
    })
    await interceptAgentSocket(page, {
      fromEditor: (message) => sent.push(message),
    })
    await openAgentPanel(page)
  })

  afterAll(async () => {
    await page.close()
  })

  it('are shown in the row of the tool that took them', async () => {
    sent = []
    await send('How does the page look?', 'It looks fine.')

    expect(await row().getAttribute('data-test-status')).toBe('success')
    await expect.poll(drawn).toEqual([DESKTOP, PHONE])
  })

  it('go to the server ahead of the result that names them', async () => {
    // The bytes first, each in a message of its own.
    expect(types()).toEqual(['start', 'image', 'image', 'tool_result'])
    const ids = sent.flatMap((message) =>
      message.type === 'image' ? message.image.id : [],
    )
    const answer = sent.find((message) => message.type === 'tool_result')
    expect(answer?.type === 'tool_result' && answer.images).toEqual([
      { id: ids[0], ...DESKTOP },
      { id: ids[1], ...PHONE },
    ])
    // The result has no bytes: it's what is stored and shown.
    expect(JSON.stringify(answer).length).toBeLessThan(5000)
  })

  it("are named by the result's text, in the order the model gets them", async () => {
    const block = await result()

    expect(block.images).toEqual([
      { id: expect.any(String), ...DESKTOP },
      { id: expect.any(String), ...PHONE },
    ])
    const { screenshots } = JSON.parse(block.content as string)
    expect(screenshots).toContain('Picture 1: desktop, a window of 1280 × 900')
    expect(screenshots).toContain('Picture 2: phone, a window of 390 × 844')
  })

  it('open large with a click', async () => {
    await pictures().first().click()

    const large = page.locator('[data-test^="dialog-attachment-modal-"]')
    await large.waitFor()
    await expect
      .poll(() =>
        large
          .locator('img')
          .evaluate((image: HTMLImageElement) => image.naturalWidth),
      )
      .toBe(DESKTOP.width)

    await large.locator('[data-test="dialog-cancel"]').click()
    await large.waitFor({ state: 'detached' })
  })

  it('are still there after a reload, for the user and the model', async () => {
    await reload()

    await expect.poll(drawn).toEqual([DESKTOP, PHONE])
    // The server has no earlier session: it gets the bytes before the
    // restore.
    expect(types()).toEqual(['init', 'image', 'image', 'restore_conversation'])
    await send('And now?', 'Still fine.')
    expect((await result()).images).toHaveLength(2)
  })

  it('are told as gone when the browser no longer has them', async () => {
    expect(await keptImages(page, 'clear')).toHaveLength(2)
    await reload()

    expect(await pictures().count()).toBe(0)
    expect(
      await row().locator('[data-test="agent-image-missing"]').count(),
    ).toBe(2)
    expect(types()).toEqual(['init', 'restore_conversation'])
    // The model is told in their place, and the conversation goes on.
    await send('And without them?', 'Nothing to see.')
    expect((await result()).images).toEqual([
      { id: expect.any(String), ...DESKTOP, lost: true },
      { id: expect.any(String), ...PHONE, lost: true },
    ])
  })
})
