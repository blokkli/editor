import type {
  FieldStreamRecord,
  RoutingResponse,
  Transcript,
} from '#blokkli/agent/shared/types'

/** A page the model test runs on. */
export type ModelTestPage = {
  title: string
  /** Its path in the language the case needs. */
  path: string
  /**
   * The node's UUID, which the editor's link needs. The seed derives it from
   * the node's key (sandbox/drupal/content/README.md), so it's the same after
   * every bake.
   */
  uuid: string
}

export type ModelTestPageKey =
  | 'strandbad'
  | 'strandbadFr'
  | 'zuzug'
  | 'news'
  | 'newsFr'
  | 'numbers'
  | 'sorting'
  | 'publicGround'
  | 'jubilee'

/**
 * What the tester does next: send a prompt as it is written, or do something
 * by hand in the editor.
 */
export type ModelTestStep =
  | { type: 'prompt'; text: string }
  | { type: 'do'; text: string }

export type ModelTestCase = {
  /** The number the case is known by. It never changes. */
  id: number
  title: string
  /** Part of the short run. */
  short?: true
  /** What the page has for the case, or what the case is not about. */
  about?: string
  /**
   * The types of the paragraphs that are selected when its first prompt is
   * sent, as a step says to select them: the routing's check tells them to
   * the routing, as the editor does. Nothing is selected without it.
   */
  selection?: string[]
  steps: ModelTestStep[]
  expected: string
  finding: string
  /** What is neither: noted with the result. */
  remark?: string
}

/**
 * One conversation with the agent: its cases follow each other in it, in this
 * order. A run compares with another only if both made the same conversations.
 */
export type ModelTestConversation = {
  id: string
  title: string
  page: ModelTestPageKey
  /** The page as it was baked: its changes are discarded first. */
  discard?: true
  /** Another user than the editor (Anna Keller), with the command to log in. */
  user?: { name: string; login: string }
  /** What else has to be done before it. */
  before?: string
  cases: ModelTestCase[]
}

/** What the panel sends to be stored: one conversation of a run. */
export type ModelTestRecord = {
  run: string
  /** The time of the conversation's first request: what tells it from others. */
  startedAt: number
  /** The cases whose prompts the conversation has. */
  cases: number[]
  /** The page it was saved on. */
  path: string
  /** What the tester saw that a transcript doesn't have. */
  remarks: string
  /** The page as the agent reads it, when the conversation was saved. */
  page: unknown
  /** The editor's history: one entry per change that was saved. */
  history: string[]
  transcript: Transcript
  /** The requests of the conversation's field edit streams, in their order. */
  streams: FieldStreamRecord[]
  /**
   * The conversation's pictures, in the order the panel shows them: stored
   * beside this file, each as `<time>-<its place, from 001>-<size>.jpg`.
   */
  pictures: ModelTestPicture[]
}

/** A picture of a conversation: a tool's screenshot, an image of the user. */
export type ModelTestPicture = {
  width: number
  height: number
  /** What the panel calls it. */
  name: string
}

/** What the panel sends to be stored: one picture of a conversation. */
export type ModelTestPictureRecord = {
  run: string
  startedAt: number
  /** Its place among the conversation's pictures, from 1. */
  index: number
  width: number
  height: number
  /** A JPEG, base64. */
  data: string
}

/**
 * A prompt that only the routing is asked, as a conversation's first message
 * with paragraphs of these types selected. For a start that no case has: a
 * case is a conversation to run, and the routing's pick shows without one.
 */
export type ModelTestRoutingProbe = {
  /** What the probe is known by. It never changes. */
  id: string
  text: string
  /** The types of the selected paragraphs. Empty: nothing is selected. */
  selection: string[]
  /** What the routing should pick, to judge its answers by. */
  expected: string
}

/**
 * What the routing's check asks, as a conversation's first message: a case's
 * first prompt, or a probe.
 */
export type ModelTestRoutedPrompt = {
  text: string
  /** The types of the paragraphs that are selected, as the routing is told. */
  selection: string[]
} & (
  | {
      case: number
      /** The conversation the case is part of in a run. */
      conversation: string
      /** The case is that conversation's first: the run routes its prompt too. */
      opens: boolean
    }
  | {
      /** No case: only the routing is asked. */
      case: null
      probe: string
    }
)

/** A prompt, and what the routing picked for it each time it was asked. */
export type ModelTestRoutedMessage = ModelTestRoutedPrompt & {
  picks: ModelTestRoutedPick[]
}

/** One answer of the routing. Without `usage`, it isn't the model's. */
export type ModelTestRoutedPick = RoutingResponse & {
  /**
   * How long it took, in milliseconds, with the token it's asked with: what
   * a conversation's first reply waits for.
   */
  ms: number
}

/** What the panel sends to be stored: the routing's picks for every case. */
export type ModelTestRoutingRecord = {
  run: string
  startedAt: number
  /** The page it was asked on, and the edit mode: both decide what it's offered. */
  path: string
  editMode: string
  /** How often each prompt was asked. */
  times: number
  messages: ModelTestRoutedMessage[]
}

export type ModelTestStored = {
  /** The stored file, from the repository's root. */
  file: string
}
