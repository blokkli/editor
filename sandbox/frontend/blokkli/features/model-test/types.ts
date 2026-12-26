import type { RoutingResponse, Transcript } from '#blokkli/agent/shared/types'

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
}

/**
 * A case's first prompt, and what the routing picked for it as a
 * conversation's first message, each time it was asked.
 */
export type ModelTestRoutedMessage = {
  case: number
  /** The conversation the case is part of in a run. */
  conversation: string
  /** The case is that conversation's first: the run routes its prompt too. */
  opens: boolean
  text: string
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
