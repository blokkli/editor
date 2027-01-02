import { nextTick } from '#imports'
import type {
  FieldStreamRecord,
  RoutingResponse,
  Transcript,
} from '#blokkli/agent/shared/types'
import type {
  ModelTestCase,
  ModelTestConversation,
  ModelTestPicture,
} from './types'

// The model test's panel is a feature beside the agent's, so it reaches the
// agent's panel the way the E2E tests do: through its `data-test` hooks and
// the function that returns the transcript (the agent's `testSeam.ts`).

const INPUT = '[data-test="agent-input-text"]'
// Where the user says why they reject a plan that waits for its answer.
const PLAN_REASON = '[data-test="agent-plan-reason"]'
const NEW_CONVERSATION = '[data-test="agent-new-conversation"]'
// An image that the conversation shows, and where the unsent ones are.
const PICTURE = '[data-test="agent-image"] img'
const INPUT_AREA = '[data-test="agent-input"]'

/**
 * Puts a text into the input of the agent's panel, for the tester to send.
 * While a plan waits for its answer, into the field for the reason of its
 * rejection: the tester then rejects the plan. False if the panel has
 * neither now: it's closed, or a plan runs.
 */
export async function writePrompt(text: string): Promise<boolean> {
  const input =
    document.querySelector<HTMLTextAreaElement>(INPUT) ??
    document.querySelector<HTMLTextAreaElement>(PLAN_REASON)
  if (!input) return false
  input.value = text
  // What Vue's v-model listens to.
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await nextTick()
  input.focus()
  return true
}

/**
 * Whether the agent's panel has its input. The panel loads when it's first
 * opened, so this waits for it a moment.
 */
export async function waitForInput(): Promise<boolean> {
  for (let attempt = 0; attempt < 30; attempt++) {
    if (document.querySelector(INPUT)) return true
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  return false
}

/**
 * Starts a new conversation in the agent's panel. False if the panel is
 * closed or not ready, or shows a plan that waits for its answer (the panel
 * has no such button then: the plan is rejected first). A panel without a
 * conversation stays as it is.
 */
export function startConversation(): boolean {
  const button = document.querySelector<HTMLButtonElement>(NEW_CONVERSATION)
  if (!button || button.disabled) return false
  button.click()
  return true
}

/**
 * The transcript of the conversation in the agent's panel. Null if the agent
 * doesn't answer: its panel was never opened, or it has no connection.
 */
export function readTranscript(): Promise<Transcript | null> {
  const read = window.__BLOKKLI_AGENT_TEST_GET_TRANSCRIPT__
  if (!read) return Promise.resolve(null)
  return Promise.race([
    read(),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 10_000)),
  ])
}

/**
 * The conversation's field edit streams (`delegate_text_rewrite`): each
 * request as the small model got it, and what it wrote. They are requests of
 * their own, so the transcript doesn't have them.
 */
export function readStreams(): FieldStreamRecord[] {
  return window.__BLOKKLI_AGENT_TEST_GET_STREAMS__?.() ?? []
}

/** A picture of the conversation, drawn anew as a JPEG. */
export type PanelPicture = ModelTestPicture & {
  /** Base64. */
  data: string
}

/**
 * The pictures that the conversation in the agent's panel shows: the
 * screenshots in a tool's row and the images of the user's messages, each
 * once, in their order. Not those of the input, which aren't sent yet.
 *
 * Drawn from what the panel shows and encoded again: the page may not fetch
 * the image's own bytes (the Content-Security-Policy's `connect-src`). So a
 * file is the picture that the model got, not byte for byte its file.
 */
export function readPictures(): PanelPicture[] {
  const seen = new Set<string>()
  return [...document.querySelectorAll<HTMLImageElement>(PICTURE)].flatMap(
    (image) => {
      if (image.closest(INPUT_AREA) || !image.naturalWidth) return []
      if (seen.has(image.src)) return []
      seen.add(image.src)
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      canvas.getContext('2d')!.drawImage(image, 0, 0)
      return [
        {
          width: canvas.width,
          height: canvas.height,
          name: image.alt,
          data: canvas.toDataURL('image/jpeg', 0.92).split(',')[1] ?? '',
        },
      ]
    },
  )
}

/**
 * What the routing would load for a message that began a conversation now,
 * with paragraphs of these types selected (none: nothing is selected): the
 * agent's own request, which sends and loads nothing. Null if the agent
 * doesn't answer: its panel was never opened, or it hasn't got the page. The
 * panel loads when it's first opened, so this waits for it a moment.
 */
export async function routePrompt(
  text: string,
  selection: string[],
): Promise<RoutingResponse | null> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const picked = await window.__BLOKKLI_AGENT_TEST_ROUTE__?.(text, selection)
    if (picked) return picked
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  return null
}

/**
 * The cases a conversation has: those whose prompts were all sent. A prompt
 * is looked for in everything the user's side of the conversation has, since
 * the reason for rejecting a plan arrives as a tool's result.
 */
export function casesOf(
  transcript: Transcript,
  conversations: ModelTestConversation[],
): ModelTestCase[] {
  const sent = transcript.messages
    .filter((message) => message.type === 'user' && !message.harness)
    .map((message) => JSON.stringify(message.seen))
    .join('\n')
  const has = (text: string) => sent.includes(JSON.stringify(text).slice(1, -1))
  return conversations
    .flatMap((conversation) => conversation.cases)
    .filter((testCase) =>
      testCase.steps.every((step) => step.type !== 'prompt' || has(step.text)),
    )
}
