import { expect } from 'vitest'
import type { Page } from 'playwright-core'
import type { AgentToolMap, AgentToolName } from '#blokkli-build/agent-client'
import type {
  FieldStreamRecord,
  Transcript,
  TranscriptMessage,
} from '#blokkli/agent/shared/types'
// Side-effect import pulls in the `__BLOKKLI_AGENT_TEST_GET_TRANSCRIPT__`
// global augmentation declared on `Window`. Type-only.
import type {} from '../../../src/modules/agent/runtime/app/helpers/testSeam'
import { openSidebar } from './sidebar'

/**
 * Invoke an agent client tool directly (no LLM, no WebSocket) and return its
 * result — what the LLM would see in the tool_result `content`, unwrapped from
 * the `{ label, result, affectedUuids }` query envelope.
 *
 * The `test-cases` feature registers this once its sidebar pane mounts, so the
 * test must `openSidebar(page, 'test-cases')` first.
 */
export async function runAgentTool<T extends AgentToolName>(
  page: Page,
  name: T,
  params: AgentToolMap[T]['params'],
): Promise<AgentToolMap[T]['result']> {
  await page.waitForFunction(
    () => typeof window.__BLOKKLI__?.test?.runAgentTool === 'function',
  )
  return page.evaluate(
    ({ name, params }) =>
      window.__BLOKKLI__!.test!.runAgentTool(
        name as AgentToolName,
        params as AgentToolMap[AgentToolName]['params'],
      ),
    { name, params: params as Record<string, unknown> },
  ) as Promise<AgentToolMap[T]['result']>
}

/**
 * The images that the last `runAgentTool` of the page returned beside its
 * result: their sizes, and each as 8 × 8 cells of brightness.
 */
export function agentToolImages(page: Page) {
  return page.evaluate(() => window.__BLOKKLI__!.test!.agentToolImages())
}

/**
 * Open the agent sidebar and clear the conversation it still shows: one from
 * an earlier test on the same page. The mock provider's turn is the number of
 * responses in the conversation, so an earlier one would move the script on.
 *
 * The button is part of the panel from when the agent is ready, hidden while
 * there is no conversation: nothing to wait for when there is none. (Not
 * while a plan waits for its answer: a test answers it before the next.) The
 * panel appears with the conversation that a script's `restore` entry
 * brings, so that one is cleared too: a test of the restore opens the
 * sidebar itself (`openSidebar(page, 'agent')`).
 */
export async function openAgentPanel(page: Page): Promise<void> {
  await openSidebar(page, 'agent')

  const newConversation = page.locator('[data-test="agent-new-conversation"]')
  await newConversation.waitFor({ state: 'attached' })
  if (await newConversation.isVisible()) {
    await newConversation.click()
  }
}

/**
 * From now on, a stored conversation that the editor loads by its id has
 * another signature than the server gave it: the server refuses to restore
 * it, as it does when the secret changed.
 */
export async function breakStoredSignatures(page: Page): Promise<void> {
  await page.route(
    (url) =>
      url.pathname === '/api/graphql_middleware/query/pbAgentConversation',
    async (route) => {
      const response = await route.fetch()
      const body = (await response.json()) as {
        data: { conversation: { hash: string } | null }
      }
      if (body.data.conversation) {
        body.data.conversation.hash = 'a'.repeat(64)
      }
      await route.fulfill({ response, json: body })
    },
  )
}

/** Pastes a text that is long enough to become an attachment. */
export async function attachText(page: Page, content: string): Promise<void> {
  await page
    .locator('[data-test="agent-input-text"]')
    .evaluate((element, content) => {
      const data = new DataTransfer()
      data.setData('text/plain', content)
      element.dispatchEvent(
        new ClipboardEvent('paste', {
          clipboardData: data,
          bubbles: true,
          cancelable: true,
        }),
      )
    }, content)
  await page
    .locator('[data-test="agent-input"] [data-test="agent-attachment"]')
    .waitFor()
}

/** A picture that a test pastes or drops. */
export type TestImage = {
  /** Pictures of another colour have other bytes, and so another id. */
  color: string
  width?: number
  height?: number
  name?: string
  /** Its bytes are no image, as those of a format the browser can't read. */
  broken?: boolean
  /** Every pixel has a colour of its own: nothing makes it a small file. */
  noise?: boolean
}

/**
 * Pastes images into the agent's input, or drops them onto its panel. `html`
 * is what the clipboard has beside them. Waits for nothing: an image is
 * attached when its chip is there.
 */
export function provideImages(
  page: Page,
  images: TestImage[],
  options: { as?: 'paste' | 'drop'; html?: string } = {},
): Promise<void> {
  return page.locator('[data-test="agent-input-text"]').evaluate(
    async (element, { images, as, html }) => {
      const data = new DataTransfer()
      if (html) data.setData('text/html', html)
      for (const image of images) {
        const { color, width = 40, height = 30, broken, noise } = image
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const context = canvas.getContext('2d')!
        context.fillStyle = color
        context.fillRect(0, 0, width, height)
        if (noise) {
          const pixels = context.getImageData(0, 0, width, height)
          for (let i = 0; i < pixels.data.length; i++) {
            if (i % 4 !== 3) pixels.data[i] = Math.random() * 256
          }
          context.putImageData(pixels, 0, 0)
        }
        const blob = broken
          ? new Blob([new Uint8Array(64)])
          : await new Promise<Blob>((resolve) =>
              canvas.toBlob((value) => resolve(value!), 'image/png'),
            )
        const name = image.name ?? 'image.png'
        data.items.add(new File([blob], name, { type: 'image/png' }))
      }
      element.dispatchEvent(
        as === 'drop'
          ? new DragEvent('drop', { dataTransfer: data, bubbles: true })
          : new ClipboardEvent('paste', {
              clipboardData: data,
              bubbles: true,
              cancelable: true,
            }),
      )
    },
    { images, ...options },
  )
}

/** Type a prompt into the agent input and click submit. */
export async function submitAgentPrompt(
  page: Page,
  prompt: string,
): Promise<void> {
  await page.locator('[data-test="agent-input-text"]').fill(prompt)
  await page.locator('[data-test="agent-submit"]').click()
}

/**
 * Pick an option in the `ask_question` tool UI and confirm. Waits for the
 * question card to render, clicks the radio of the option at `position` (0 is
 * the first), then clicks Confirm. For a call with several questions, give a
 * position per question: each is answered and followed by "Next". Use with
 * mock-script tests where a scripted `ask_question` tool call is followed by
 * a subsequent agent turn that depends on a user choice (the mock provider
 * replays linearly, so the script's next agent turn fires regardless of which
 * option was picked — the test asserts the post-pick behaviour).
 */
export async function answerAgentQuestion(
  page: Page,
  position: number | number[],
): Promise<void> {
  const card = page.locator('[data-test="agent-ask-question"]')
  await card.waitFor({ state: 'visible', timeout: 10_000 })
  const positions = [position].flat()
  for (const [index, picked] of positions.entries()) {
    await card.locator('[data-test="form-radio-input"]').nth(picked).click()
    if (index < positions.length - 1) {
      await card.locator('[data-test="agent-ask-question-next"]').click()
    }
  }
  await page.locator('[data-test="agent-ask-question-confirm"]').click()
}

/**
 * Round-trip a `get_transcript` request to the server and return the response.
 * Uses the test seam the agent Container installs in mock mode, so the
 * sidebar must already be open (`openAgentPanel`). The transcript has the
 * conversation's system prompt and tools, which are the same for each of its
 * requests, and every entry of the conversation as it was recorded.
 */
export async function getAgentTranscript(page: Page): Promise<Transcript> {
  await page.waitForFunction(
    () => typeof window.__BLOKKLI_AGENT_TEST_GET_TRANSCRIPT__ === 'function',
  )
  return page.evaluate(() =>
    window.__BLOKKLI_AGENT_TEST_GET_TRANSCRIPT__!(),
  ) as Promise<Transcript>
}

/**
 * The records of the conversation's field edit streams: each request as the
 * model got it, and what the model wrote. From the agent's test seam, as the
 * transcript.
 */
export async function getAgentStreams(
  page: Page,
): Promise<FieldStreamRecord[]> {
  await page.waitForFunction(
    () => typeof window.__BLOKKLI_AGENT_TEST_GET_STREAMS__ === 'function',
  )
  return page.evaluate(() => window.__BLOKKLI_AGENT_TEST_GET_STREAMS__!())
}

/**
 * The text of a transcript's row: the user's words, or what the agent wrote.
 * Empty for a row of tool results, and for one that has only notes.
 */
export function transcriptText(message: TranscriptMessage): string {
  return message.seen
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('\n')
}

/**
 * What the editor told the model in a row: the notes it wrote, which the
 * user didn't (the editor's state, the selection, the user's changes).
 */
export function transcriptNotes(message: TranscriptMessage): string[] {
  return message.seen.flatMap((block) =>
    block.type === 'note' ? [block.text] : [],
  )
}

/**
 * The rows after a conversation's opening: the editor's state, which the
 * server records before the user's first message.
 */
export function afterOpening(transcript: Transcript): TranscriptMessage[] {
  const [first, ...rest] = transcript.messages
  return first && transcriptNotes(first)[0]?.startsWith('Editor state: ')
    ? rest
    : transcript.messages
}

/**
 * The rows of a conversation without those that hold only notes of the
 * editor: what the user, the model and the tools said.
 */
export function withoutNoteRows(transcript: Transcript): TranscriptMessage[] {
  return transcript.messages.filter(
    (row) => !row.seen.every((block) => block.type === 'note'),
  )
}

/**
 * The panel's messages and notices, in their order: `user`, `assistant`, or
 * a notice's name (`data-test-notice`).
 */
export function shownConversation(page: Page): Promise<string[]> {
  return page
    .locator(
      '[data-test="agent-user-message"], [data-test="agent-assistant-message"], [data-test="agent-notice"]',
    )
    .evaluateAll((elements) =>
      elements.map(
        (el) =>
          el.getAttribute('data-test-notice') ??
          (el.getAttribute('data-test') === 'agent-user-message'
            ? 'user'
            : 'assistant'),
      ),
    )
}

/**
 * The conversation's token counts, in the agent's menu "Show more" (which it
 * leaves open).
 */
export async function expectAgentTokenUsage(
  page: Page,
  expected: { inputTokens: number; outputTokens: number },
): Promise<void> {
  await page.locator('[data-test="agent-more"]').click()
  const usage = page.locator('[data-test="agent-token-usage"]')
  await usage.waitFor({ state: 'visible' })
  await expect
    .poll(async () => ({
      inputTokens: Number(await usage.getAttribute('data-test-input-tokens')),
      outputTokens: Number(await usage.getAttribute('data-test-output-tokens')),
    }))
    .toEqual(expected)
}

/**
 * Poll the most recent assistant bubble until its text contains `contains`,
 * then assert. Use this in mock-script tests to wait for the next scripted
 * turn to land in the DOM.
 */
export async function waitForAgentReply(
  page: Page,
  contains: string,
  opts: { timeout?: number } = {},
): Promise<void> {
  await expect
    .poll(
      () =>
        page
          .locator('[data-test="agent-assistant-message"]')
          .last()
          .textContent(),
      { timeout: opts.timeout ?? 10_000 },
    )
    .toContain(contains)
}

/**
 * Invoke a component tool (one that renders its own approval UI, e.g.
 * `update_text_fields`) and resolve with the raw `ComponentToolResult` it
 * emits on `done`, including `agentMessage` and `_`-prefixed meta.
 *
 * The promise stays pending while the approval UI is open — fire it, hold the
 * promise, drive the UI (accept/reject/edit), then await.
 */
export async function runComponentTool<T = Record<string, unknown>>(
  page: Page,
  name: AgentToolName,
  params: Record<string, unknown>,
): Promise<T> {
  await page.waitForFunction(
    () => typeof window.__BLOKKLI__?.test?.runComponentTool === 'function',
  )
  return page.evaluate(
    ({ name, params }) =>
      window.__BLOKKLI__!.test!.runComponentTool(name as AgentToolName, params),
    { name, params },
  ) as Promise<T>
}

/** An image in the browser's database, decoded. */
export type KeptImage = {
  conversation: string
  type: string
  width: number
  height: number
}

/**
 * Runs in the page: what the database has of images. `change` empties it, or
 * makes everything in it 31 days older.
 */
function database(change?: 'clear' | 'age'): Promise<KeptImage[]> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('blokkli-agent')
    // The editor makes it: here it's there, or the test reads nothing.
    request.onupgradeneeded = () => request.transaction!.abort()
    request.onerror = () => resolve([])
    request.onsuccess = () => {
      const db = request.result
      const transaction = db.transaction('images', 'readwrite')
      const store = transaction.objectStore('images')
      const all = store.getAll()
      all.onsuccess = () => {
        if (change === 'clear') store.clear()
        if (change === 'age') {
          for (const image of all.result) {
            image.storedAt -= 31 * 24 * 60 * 60 * 1000
            store.put(image)
          }
        }
      }
      transaction.onerror = () => reject(transaction.error)
      transaction.oncomplete = async () => {
        db.close()
        resolve(
          await Promise.all(
            all.result.map(async ({ conversation, blob }) => {
              const { width, height } = await createImageBitmap(blob)
              return { conversation, type: blob.type, width, height }
            }),
          ),
        )
      }
    }
  })
}

/**
 * What the browser's database has of the conversations' images. `change`
 * empties it, or makes everything in it 31 days older, after reading it.
 */
export function keptImages(
  page: Page,
  change?: 'clear' | 'age',
): Promise<KeptImage[]> {
  return page.evaluate(database, change)
}
