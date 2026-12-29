import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { Peer } from 'crossws'
import type {
  PageContext,
  ServerToolMetadata,
  ClientPlanState,
  ClientPlanStep,
  ConversationStateSnapshot,
  ImageRef,
  ImageUpload,
  MockScript,
  PageState,
  SelectedBlock,
  PageChanges,
  RestoreRefusal,
  ServerMessage,
  Transcript,
  ToolCall,
  TranscriptMessage,
  TranscriptRequest,
  TurnEnd,
} from '../../../shared/types'
import {
  MAX_CONVERSATION_IMAGE_DATA,
  MAX_CONVERSATION_IMAGES,
  MAX_CONVERSATION_LENGTH,
  MAX_KEPT_IMAGES,
} from '../../../shared/types'
import { getDefaultModel, takesImages } from '../../../shared/models'
import { coerceStringifiedParams } from '../../../shared/toolParams'
import { ToolResult } from '../../../shared/toolResult'
import {
  contextCeiling,
  createMockProvider,
  enableMock,
  provider as defaultProvider,
  models,
} from '#blokkli-build/agent-server'
import { RefusedReasoningError } from '../../providers/types'
import type {
  AIProvider,
  StreamEvent,
  StreamOptions,
} from '../../providers/types'
import { send as sendToPeer } from '../../helpers/socket'
import { ConversationLog } from '../ConversationLog'
import { ImageStore } from '../ImageStore'
import { Round } from '../Round'
import { classifyError } from '../../helpers/errors'
import { logRefusal } from '../../helpers/refusal'
import type { ServerPlan } from '../../helpers/plan'
import { packState, unpackState } from '../../helpers/storedState'
import { validateMessages } from '../../helpers/messages'
import { transformText } from '../../helpers/text'
import { selectionNote } from '../../helpers/selectionNote'
import { pageStateNotes } from '../../helpers/pageStateNote'
import { languageNote, settledLanguage } from '../../helpers/language'
import { PrefixGuard } from '../../helpers/prefixGuard'
import { buildHead, callableTools } from '../../helpers/requestHead'
import type { RequestHead } from '../../helpers/requestHead'
import { createUsageTurn, outputLimit } from '../../helpers/models'
import type {
  PlanAnswer,
  ServerSideTool,
  ServerToolContext,
  ServerToolAnswer,
} from '../../server-tools'
import {
  cutOffNote,
  FAILED_NOTE,
  STOPPED_NOTE,
  turnEndedNote,
} from '../../helpers/notes'
import {
  contextTokensOf,
  CONTINUE_AFTER_CUT,
  cutBlocks,
  withSummaryRequest,
} from '../../helpers/cut'
import {
  mergePageChanges,
  pageChangesNote,
} from '../../helpers/pageChangesNote'

import loadSkillTool from '../../server-tools/load_skills'
import loadToolsTool from '../../server-tools/load_tools'
import createPlanTool from '../../server-tools/create_plan'
import completePlanStepTool from '../../server-tools/complete_plan_step'
import retryToolCallTool from '../../server-tools/retry_tool_call'
import {
  isWorthRetrying,
  retryHint,
} from '../../server-tools/retry_tool_call/offer'

const serverTools: ServerSideTool[] = [
  loadSkillTool,
  loadToolsTool,
  createPlanTool,
  completePlanStepTool,
  retryToolCallTool,
]

function sum(numbers: number[]): number {
  return numbers.reduce((total, number) => total + number, 0)
}

/** All inputs of a `start` message, minus the peer. */
export type SessionStartOptions = {
  /** The user's text. Empty when the message is only images. */
  prompt: string
  /** Its images. Their bytes came before it ({@link Session.receiveImage}). */
  images?: ImageRef[]
  apiKey: string
  authSecret: string
  selectedBlocks?: SelectedBlock[]
  /** Live editor state at send time; merged into the session's page context. */
  pageState?: PageState
  autoLoadTools?: string[]
  autoLoadSkills?: string[]
  /** The language the message is written in, where the routing found one. */
  userLanguage?: string
  preSeededResults?: {
    toolName: string
    params: Record<string, unknown>
    result: unknown
  }[]
  autoExecuteTools?: {
    toolName: string
    params: Record<string, unknown>
  }[]
  /**
   * The message this one replaces (a retry or an edit), by the id it was
   * recorded under: it and everything after it are removed first.
   */
  replaces?: string
  /** What changed on the page since the editor's last report. */
  pageChanges?: PageChanges
}

/** What the editor returns for a tool call. */
type ClientToolResult = {
  result: unknown
  error?: string
  /** The error is a denial: the call is offered no retry. */
  denied?: boolean
  skipLlmResponse?: boolean
  /** What the user changed on the page up to this call. */
  pageChanges?: PageChanges
  /** The images that the tool returned beside its result. */
  images?: ImageRef[]
}

/** A call's result, with the bytes that came ahead of it. */
type ReceivedToolResult = ClientToolResult & { received: ImageStore }

/**
 * How long the editor has to return the results of its running tool calls
 * after the user stopped the response.
 */
const STOP_TIMEOUT_MS = 30_000

/**
 * How many responses in a row may reach the output limit inside a tool call
 * before the server ends the turn. The first is told what happened and gets
 * another try. A response at its limit costs the most a response can.
 */
const MAX_CUT_OFF_CALLS = 2

/**
 * How many responses in a row may be without a call that succeeded before
 * the server ends the turn: calls with a malformed input, calls that are
 * refused, one call again and again, tools that keep failing. Real work had
 * one such response in a row at most (the model test of 2026-12-21, 161
 * responses of Claude Sonnet 5.5). Such a response is cheap and ending a
 * turn interrupts the user's task, hence several.
 */
const MAX_FAILED_RESPONSES = 5

/** The volatile subset of a page context, in the per-message wire shape. */
function pageStateOfContext(ctx: PageContext): PageState {
  return {
    editMode: ctx.editMode,
    entityLanguage: ctx.entityLanguage,
    isPublished: ctx.isPublished,
    title: ctx.title,
  }
}

// ============================================================================
// Session class
// ============================================================================

/**
 * One conversation of a connection: its messages, its system prompt and
 * tools, its plan, and the loop that asks the model.
 *
 * A session holds the same conversation from its first message to its end.
 * Another conversation on the connection (a new one, a restored one) is
 * another session ({@link successor}), and the one before it is detached
 * ({@link detach}). So a response that still runs when its conversation ends
 * can only write to the session of that conversation, which nobody reads.
 */
export class Session {
  /** The conversation: every message, as it was sent or received. */
  private log = new ConversationLog()
  /** The bytes of the images that the log names. */
  private images = new ImageStore()

  /**
   * Those that came for the message, the tool's result or the restore that
   * follows them.
   */
  private receivedImages = new ImageStore()
  /**
   * An image of a tool's result found no room since the loop last looked:
   * a reason to start again from a summary, which makes room.
   */
  private imageFoundNoRoom = false
  pendingToolCalls = new Map<
    string,
    {
      resolve: (result: ReceivedToolResult) => void
      reject: (error: Error) => void
    }
  >()

  abortController: AbortController | null = null
  isProcessing = false
  /** The conversation has ended: the session sends nothing more. */
  private detached = false

  /** A part of every call's id that only this session has. */
  private readonly id = randomUUID().slice(0, 8)
  /** How many calls the session has sent to the editor. */
  private calls = 0

  /** The names of the editor's tools, as the client reported them. */
  toolNames: string[] = []
  /** Page context received from client on init, volatile fields updated per message */
  pageContext?: PageContext

  /**
   * The system prompt and the tools of the conversation. Built with its
   * first message and after a restore, then sent as they are.
   */
  private head: RequestHead | null = null
  /**
   * The hash of the head that the conversation's last request went out
   * with, null before its first. Stored with the conversation: a restored
   * one knows by it whether it goes on with the same system prompt and
   * tools.
   */
  private headHash: string | null = null

  /**
   * The editor's state as the model was last told. The next message of the
   * user says what differs from it. Its notes are entries of their own, so
   * they stay when a retry or an edit replaces the message they came with.
   */
  private lastAnnouncedPageState?: PageState
  /**
   * Set after a conversation restore: the restored conversation may have been
   * written under a different mode/language (the stored state has no page
   * context), so the next user message comes with the whole state.
   */
  private stateBaselineUnknown = false

  /**
   * The plan that runs, null when none does. What the plan's tools work on;
   * the log records it with the results of each response that changed it
   * ({@link record}), and it's read from there when entries are removed or
   * restored.
   */
  plan: ServerPlan | null = null
  /** Pending plan approval promise resolver */
  pendingPlanApproval: { resolve: (answer: PlanAnswer) => void } | null = null
  /** The user stopped the response: the loop records what it did and ends. */
  private stopRequested = false
  /**
   * What the editor reported with the results of the running response's
   * calls, until it's recorded after them.
   */
  private reportedChanges: PageChanges[] = []
  /** Ends the wait for the editor's results after a stop. */
  private stopTimer: ReturnType<typeof setTimeout> | null = null
  /** Last raw request payload for transcript (dev only) */
  private lastDebugPayload: unknown = null

  /**
   * How many tokens of the model's context a request may take before the
   * conversation starts again from a summary (`helpers/cut.ts`).
   */
  private contextCeiling = contextCeiling

  /** Compares every request to the model with the one before it. */
  private guard = new PrefixGuard()
  /** Every request of this connection's conversation, for the transcript. */
  private requestLog: TranscriptRequest[] = []
  /** The tool calls refused for the shape of their input, for the transcript. */
  private refusedForShape = 0

  /**
   * Active LLM provider for this session. Defaults to the build-configured
   * provider; `useMockProvider()` swaps in a deterministic mock for E2E tests
   * (gated upstream by the module's `enableMock` flag).
   */
  private provider: AIProvider = defaultProvider

  /** Bundled tool metadata map for server-side resolution */
  private bundledToolMap: Map<string, ServerToolMetadata>

  constructor(private toolDefinitions: ServerToolMetadata[]) {
    this.bundledToolMap = new Map(toolDefinitions.map((t) => [t.name, t]))
  }

  /**
   * Sends a message to the editor, unless the conversation has ended: what
   * the editor shows by then is another conversation.
   */
  private send(peer: Peer, message: ServerMessage): void {
    if (this.detached) return
    sendToPeer(peer, message)
  }

  /**
   * An id for a call that the editor runs. None repeats, in this session
   * or another: a result that arrives late finds no call to answer.
   */
  private nextCallId(): string {
    return `tc_${this.id}_${this.calls++}`
  }

  /**
   * Why a tool can't be called, or null when it can. The model only gets the
   * conversation's tools, but nothing keeps it from writing another name:
   * one it read somewhere, or one it made up.
   */
  private uncallable(name: string, head: RequestHead): string | null {
    // A tool that the page no longer has: it's only declared for the
    // earlier results that refer to it.
    if (head.gone.includes(name)) {
      return `The tool "${name}" is no longer available.`
    }
    if (callableTools(head).includes(name)) return null
    // One of the editor's tools that this page didn't name: its adapter
    // lacks a method, or the tool says that it isn't available.
    return this.bundledToolMap.has(name)
      ? `The tool "${name}" isn't available on this page.`
      : `There is no tool "${name}".`
  }

  /**
   * Whether a client tool may run in the current edit mode. Every tool is
   * declared whatever the mode, so this is checked when one is called. A
   * tool without declared modes is allowed in every mode.
   */
  private toolAllowedInMode(name: string): boolean {
    const modes = this.bundledToolMap.get(name)?.modes
    if (!modes?.length) return true
    const editMode = this.pageContext?.editMode
    return !editMode || modes.includes(editMode)
  }

  // --------------------------------------------------------------------------
  // Public methods
  // --------------------------------------------------------------------------

  /**
   * Replace the LLM provider with a deterministic mock that replays the given
   * script. Caller (the WS handler) is responsible for gating this on the
   * module's `enableMock` flag. Resetting to the default provider isn't
   * supported on purpose: in test scenarios, sessions are short-lived and a
   * fresh connection always re-creates the session.
   */
  useMockProvider(script: MockScript): void {
    if (!createMockProvider) return
    this.provider = createMockProvider(script)
    // Another provider can do other things with a model.
    this.head = null
    // A script reaches the ceiling with a few scripted tokens.
    const ceiling = script.find((entry) => entry.type === 'ceiling')
    if (ceiling) this.contextCeiling = ceiling.tokens
  }

  /**
   * Whether this session is currently driven by the mock provider. The WS
   * handler uses this to skip the real-LLM `apiKey` precondition on `start`.
   */
  get isMocked(): boolean {
    return this.provider.name === 'mock'
  }

  init(toolNames: string[], pageContext: PageContext): void {
    this.toolNames = toolNames
    this.pageContext = pageContext
    // Other tools or another page: the head is built anew.
    this.head = null
    this.lastAnnouncedPageState = undefined
    this.stateBaselineUnknown = false
  }

  start(peer: Peer, options: SessionStartOptions): void {
    const received = this.takeReceivedImages()
    if (this.isProcessing) {
      this.send(peer, {
        type: 'error',
        errorType: 'bad_request',
        message: 'Agent is already processing a request',
      })
      return
    }

    // Before anything is removed for it.
    if (!options.prompt.trim() && !options.images?.length) {
      this.send(peer, {
        type: 'error',
        errorType: 'bad_request',
        message: 'The message is empty',
      })
      return
    }
    // What the message replaces doesn't count: shortening it helps.
    const length = this.log.charactersBefore(options.replaces)
    if (length > MAX_CONVERSATION_LENGTH) {
      this.send(peer, {
        type: 'error',
        errorType: 'bad_request',
        message: 'The conversation is too long',
      })
      return
    }

    if (options.replaces !== undefined) {
      try {
        this.removeFrom(options.replaces)
      } catch (e) {
        this.send(peer, {
          type: 'error',
          errorType: 'bad_request',
          message: (e as Error).message,
        })
        return
      }
      // The plan is what it was before the message.
      this.sendPlan(peer)
    }

    // Claim the session synchronously, before the un-awaited runAgentLoop call.
    // runAgentLoop does async work (pre-seeded results, auto-executed tools that
    // await client round-trips) before it would otherwise set this flag, leaving
    // a window in which a second `start` could pass the guard above and run a
    // concurrent loop over the same `this.messages`.
    this.isProcessing = true
    this.stopRequested = false
    this.reportedChanges = []

    this.runAgentLoop(peer, options, received)
  }

  /**
   * Removes a message of the user and everything after it: a retry or an
   * edit replaces it. Throws, and changes nothing, if the conversation has
   * no such message of the user.
   */
  private removeFrom(entryId: string): void {
    if (!this.log.userPrompts.some((entry) => entry.id === entryId)) {
      throw new Error(
        `The conversation has no message of the user "${entryId}".`,
      )
    }
    this.guard.truncated(this.log.truncateFrom(entryId))
    // The plan as the entries that are left recorded it: the removed ones
    // may have begun it, or completed steps of it.
    this.plan = this.log.plan

    // What was kept of the removed requests is no longer valid.
    this.lastDebugPayload = null
  }

  /**
   * The editor's result of a tool call. Its images are those that came
   * before it ({@link receiveImage}): taken whether or not anybody waits for
   * the result, so that none is left for a message to come.
   */
  resolveToolResult(callId: string, result: ClientToolResult): void {
    const received = this.takeReceivedImages()
    const pending = this.pendingToolCalls.get(callId)
    if (pending) {
      if (result.pageChanges) this.reportedChanges.push(result.pageChanges)
      pending.resolve({ ...result, received })
    }
  }

  /**
   * The user stops the response. The request to the model ends, and the
   * loop records what the response did so far: its `done` follows then.
   *
   * The editor still returns a result for every tool call it got: a tool
   * that runs changes the page whether or not anyone waits for it. So the
   * calls stay pending, for a while.
   */
  cancel(peer: Peer): void {
    if (!this.isProcessing) {
      // Nothing runs: the client, which thought so, is told.
      this.send(peer, { type: 'done' })
      return
    }
    if (this.stopRequested) return
    this.stopRequested = true
    this.abortController?.abort()
    // A plan that waits for its answer gets none.
    if (this.pendingPlanApproval) {
      this.pendingPlanApproval.resolve({ kind: 'stopped' })
      this.pendingPlanApproval = null
    }
    this.stopTimer = setTimeout(() => {
      for (const pending of this.pendingToolCalls.values()) {
        pending.reject(new Error('The editor sent no result for this call.'))
      }
      this.pendingToolCalls.clear()
    }, STOP_TIMEOUT_MS)
  }

  approvePlan(): void {
    if (this.pendingPlanApproval) {
      this.pendingPlanApproval.resolve({ kind: 'approved' })
      this.pendingPlanApproval = null
    }
  }

  /**
   * The user rejects the plan that waits for its answer, with what should
   * change or without a word (`create_plan` says what follows from each).
   */
  rejectPlan(reason?: string): void {
    if (this.pendingPlanApproval) {
      this.pendingPlanApproval.resolve({
        kind: 'rejected',
        reason: reason?.trim() || null,
      })
      this.pendingPlanApproval = null
    }
  }

  getTranscript(peer: Peer): void {
    this.send(peer, {
      type: 'transcript',
      transcript: this.buildTranscript(),
    })
  }

  /**
   * A session for another conversation on this connection: with the same
   * provider, on the same page, with the editor's same tools.
   */
  successor(): Session {
    const next = new Session(this.toolDefinitions)
    next.provider = this.provider
    next.contextCeiling = this.contextCeiling
    next.toolNames = this.toolNames
    next.pageContext = this.pageContext && { ...this.pageContext }
    return next
  }

  /**
   * An image of the message, of the tool's result or of the stored
   * conversation that comes next. Over the limit it's not taken: the model
   * is then told that there was one.
   */
  receiveImage(image: ImageUpload): void {
    this.receivedImages.add(image)
  }

  /** The images that came since the last message, result or restore. */
  private takeReceivedImages(): ImageStore {
    const images = this.receivedImages
    this.receivedImages = new ImageStore()
    return images
  }

  /**
   * A session for the conversation that a client stored, on this
   * connection, or why there is none ({@link RestoreRefusal}). The stored
   * string is only read when its signature fits.
   *
   * Not while the agent works: the conversation that is open isn't left for
   * another one in the middle of a response.
   *
   * Its images are those that came before it ({@link receiveImage}).
   */
  successorFrom(
    snapshot: ConversationStateSnapshot,
    authSecret: string,
  ): Session | RestoreRefusal {
    const images = this.takeReceivedImages()
    if (this.isProcessing) return 'busy'

    const state = unpackState(snapshot, authSecret)
    if (typeof state === 'string') return state

    const log = new ConversationLog()
    try {
      log.restore(state)
      if (validateMessages(log.messages()).length > 0) return 'unreadable'
    } catch {
      return 'unreadable'
    }

    const next = this.successor()
    next.log = log
    next.images = images
    log.loseImages((id) => !takesImages(models) || !next.images.get(id))
    // The system prompt and the tools are built anew, with the next
    // message: what is loaded is in the log, as the results that loaded
    // it. The hash says then whether they are still the same.
    next.headHash = state.headHash
    // Its first request has nothing before it to compare with.
    next.guard.reset('restored')
    // The plan that ran when the conversation was stored.
    next.plan = log.plan
    // The conversation may have been written under another edit mode or
    // language: the state stores no page context. The next message of the
    // user comes with the whole state, so the model knows where the
    // conversation goes on.
    next.stateBaselineUnknown = true
    return next
  }

  /**
   * The conversation has ended: the user began another one, or the
   * connection closed. A response that runs is stopped. Whatever it still
   * does while it ends stays with this session, which sends nothing more.
   */
  detach(): void {
    this.detached = true
    this.abortController?.abort()
    for (const pending of this.pendingToolCalls.values()) {
      pending.reject(new Error('The conversation ended.'))
    }
    this.pendingToolCalls.clear()
    if (this.pendingPlanApproval) {
      this.pendingPlanApproval.resolve({ kind: 'stopped' })
      this.pendingPlanApproval = null
    }
    if (this.stopTimer) {
      clearTimeout(this.stopTimer)
      this.stopTimer = null
    }
  }

  /**
   * Build a persistence snapshot and send it to the client.
   */
  sendConversationState(peer: Peer, authSecret: string): void {
    // Nothing of a conversation that has ended is stored.
    if (this.detached) return
    const state = this.getConversationStateForPersistence(authSecret)
    const images = [...new Set(this.log.images.map((image) => image.id))]
    this.send(peer, { type: 'conversation_state', state, images })
  }

  /**
   * Tells the client the plan that runs, or that none does: after a restore
   * and when a message is replaced, the plan is the conversation's and not
   * what the client last showed.
   */
  sendPlan(peer: Peer): void {
    this.send(peer, { type: 'plan_update', plan: this.toClientPlan() })
  }

  /**
   * The conversation as the client stores it: every entry as it was sent to
   * the model or received from it, so that a restored conversation goes on
   * where it stopped. The entries have the plan too. One signed string,
   * which only this server reads.
   */
  getConversationStateForPersistence(
    authSecret: string,
  ): ConversationStateSnapshot {
    return packState(
      { ...this.log.snapshot(), headHash: this.headHash },
      authSecret,
    )
  }

  // --------------------------------------------------------------------------
  // Private methods
  // --------------------------------------------------------------------------

  /**
   * The plan as the user reads it: in the Swiss spelling, as the replies.
   */
  private toClientPlan(): ClientPlanState | null {
    if (!this.plan) return null
    return {
      title: transformText(this.plan.title),
      steps: this.plan.steps.map(
        (s): ClientPlanStep => ({
          label: transformText(s.label),
          description: transformText(s.description),
          status: s.status,
        }),
      ),
    }
  }

  /**
   * The turn is over: the reply's text as the user reads it, and how the
   * turn ended if not with a reply that the model finished.
   */
  private sendDone(peer: Peer, round: Round, ended?: TurnEnd): void {
    this.send(peer, {
      type: 'done',
      // The user reads the Swiss spelling here too.
      message: transformText(round.text) || undefined,
      ended,
    })
  }

  /**
   * Ends a turn whose last `responses` responses got nowhere. The model
   * reads why with the user's next message, the user in the panel.
   */
  private endTurn(
    peer: Peer,
    round: Round,
    reason: Extract<TurnEnd, 'calls_cut_off' | 'calls_failed'>,
    responses: number,
  ): void {
    this.appendNote(turnEndedNote(reason, responses))
    this.sendDone(peer, round, reason)
  }

  /**
   * Ends a turn whose request the provider's safeguards declined
   * (`helpers/refusal.ts`). Nothing of the response is used: the panel
   * removes the text it showed of it, and says that there is no reply.
   *
   * The turn leaves the log, from the user's message on: while a declined
   * turn is in the history, the provider declines what follows it too. The
   * panel still shows the turn, and the user's next message, or an edit of
   * the declined one, goes on from before it.
   *
   * What the turn did before stays done, and the log no longer has it: the
   * changes of its earlier responses, and of a call of the declined one,
   * which ran when its block was complete. As after a retry or an edit.
   */
  private declineTurn(
    peer: Peer,
    model: string,
    category: string | null,
  ): void {
    logRefusal('turn', model, category)
    this.send(peer, { type: 'response_discarded' })
    // The message the model worked on. It's the last of the user's also
    // after a summary in the middle of the turn, which keeps it.
    const prompt = this.log.userPrompts.at(-1)
    if (prompt) {
      this.removeFrom(prompt.id)
      // The plan is what it was before the message.
      this.sendPlan(peer)
    }
    this.send(peer, { type: 'done', ended: 'refused' })
  }

  /**
   * The text that sends the model back to a running plan's current step,
   * or null when no step is open. The plan's approval says how a plan runs,
   * not how far it is, so the text names the step.
   */
  private planContinuation(): string | null {
    const steps = this.plan?.steps ?? []
    const index = steps.findIndex((s) => s.status === 'in_progress')
    const step = steps[index]
    if (!this.plan || !step) return null
    return `[Continue with the plan "${this.plan.title}". The current step is ${index + 1} of ${steps.length}, "${step.label}": ${step.description} Do its work by calling tools, then call complete_plan_step.]`
  }

  /**
   * The system prompt and the tools for a conversation on this page, with
   * the editor's tools the client reported and what the provider can do with
   * the model.
   */
  private buildHead(pageContext: PageContext): RequestHead {
    const model = getDefaultModel(models)?.name ?? ''
    return buildHead({
      model,
      capabilities: this.provider.capabilities(model),
      pageContext,
      clientTools: this.toolNames.flatMap(
        (name) => this.bundledToolMap.get(name) ?? [],
      ),
      serverTools,
      // A restored conversation may name tools that the page no longer has.
      named: this.log.namedTools,
    })
  }

  /**
   * The conversation's system prompt and tools: built with its first
   * message, or its first after a restore, and the same for every request
   * after it.
   */
  private conversationHead(pageContext: PageContext): RequestHead {
    if (this.head) return this.head
    const head = this.buildHead(pageContext)
    // Not what the conversation was stored with (a deploy, another model,
    // other permissions): nothing of it is in the provider's cache, and
    // what the model reasoned so far was reasoned after another beginning.
    if (this.headHash !== null && this.headHash !== head.hash) {
      this.guard.rebuilt()
      this.log.forgetReasoning()
    }
    this.headHash = head.hash
    return (this.head = head)
  }

  /**
   * What the model may write in one response of this conversation, its
   * thinking included: a tool call with a long input (a composition's
   * source) has to fit in it.
   */
  private outputLimit(head: RequestHead): number {
    return outputLimit(getDefaultModel(models), head.capabilities)
  }

  /**
   * How a request asks the model to think: the same for every request of
   * the conversation. Where tests run, reasoning that is sent back after
   * another beginning than its own is an error on every model: a request
   * changed what an earlier one sent, which is to be fixed.
   */
  private thinkingFor(head: RequestHead): StreamOptions['thinking'] {
    return head.capabilities.thinking ? { strict: enableMock } : undefined
  }

  /**
   * The effort that the project set for the conversation's model, if any:
   * the same for every request of the conversation, as the thinking.
   */
  private get effort(): StreamOptions['effort'] {
    return getDefaultModel(models)?.effort
  }

  /**
   * The provider refused the reasoning that a request sent back: something
   * before it isn't what it was when the model produced it, or the reasoning
   * isn't what the provider returned. Either is an error of this server to
   * fix. The conversation goes on without the reasoning of its responses so
   * far.
   *
   * Returns whether the request is to be sent again without it. Where tests
   * run it isn't: the error is shown.
   */
  private dropReasoning(error: RefusedReasoningError): boolean {
    // None was sent: leaving it out wouldn't change the request.
    if (!this.log.sendsReasoning) return false
    this.log.forgetReasoning()
    this.guard.stripped()
    console.error(
      `[blokkli agent] The provider refused the reasoning of earlier responses: a request doesn't send what an earlier one sent, or what the provider returned. The conversation goes on without that reasoning. (${error.message})`,
    )
    return !enableMock
  }

  /**
   * Records a response of the model with its calls' results, and what they
   * changed: the plan, and the page as the editor reported it.
   */
  private record(round: Round): void {
    round.appendTo(this.log, this.plan)
    this.recordPageChanges()
  }

  /** A tool has done work for the plan's open step, if a plan runs. */
  private markPlanStepWork(): void {
    if (this.plan) this.plan.stepHasWork = true
  }

  /**
   * Wait for the user to approve or reject the plan.
   */
  private waitForPlanApproval(): Promise<PlanAnswer> {
    // The conversation has ended: no answer comes.
    if (this.detached) return Promise.resolve({ kind: 'stopped' })
    return new Promise((resolve) => {
      this.pendingPlanApproval = { resolve }
    })
  }

  private async runAgentLoop(
    peer: Peer,
    options: SessionStartOptions,
    received: ImageStore,
  ): Promise<void> {
    const {
      prompt,
      images = [],
      apiKey,
      authSecret,
      selectedBlocks,
      pageState,
      autoLoadTools,
      autoLoadSkills,
      preSeededResults,
      autoExecuteTools,
    } = options

    if (this.toolNames.length === 0) {
      this.isProcessing = false
      this.send(peer, {
        type: 'error',
        errorType: 'bad_request',
        message:
          'No tools available. Client must send init message with tools first.',
      })
      return
    }

    if (!this.pageContext) {
      this.isProcessing = false
      this.send(peer, {
        type: 'error',
        errorType: 'bad_request',
        message:
          'No page context available. Client must send init message with pageContext first.',
      })
      return
    }

    // The editor's state as this message carries it. The mode decides which
    // calls are refused from here on.
    const state = pageState ?? pageStateOfContext(this.pageContext)
    Object.assign(this.pageContext, state)

    // The system prompt and the tools: built with the conversation's first
    // message, and the same for every request after it.
    const head = this.conversationHead(this.pageContext)

    // A stop ends the request to the model, and whatever waits for it.
    const { signal } = (this.abortController = new AbortController())
    let planRetryCount = 0
    let streamRetryCount = 0
    const MAX_STREAM_RETRIES = 1

    // The responses in a row that got nowhere: cut off inside a call, and
    // without a call that succeeded.
    let cutOffCalls = 0
    let failedResponses = 0

    // Track consecutive identical tool calls to detect loops
    let lastToolCallKey = ''
    let consecutiveIdenticalCalls = 0
    const MAX_IDENTICAL_CALLS = 2

    // Track consecutive client-tool calls rejected by server-side schema
    // validation. These are hidden from the UI and retried silently; after this
    // many in a row we let the next one through so the failure surfaces.
    let consecutiveValidationFailures = 0
    const MAX_HIDDEN_VALIDATION_FAILURES = 2

    try {
      // A need for room is the turn's that had it: one that ended before
      // its next request (a stop) may have been replaced since.
      this.imageFoundNoRoom = false
      // A conversation over its ceiling starts again from a summary, before
      // this message joins it. A summary that fails leaves the conversation
      // as it was: the message is still recorded, so that its retry can
      // name it, and the failure is reported after that.
      let summarised = false
      let summaryFailure: unknown = null
      // One that was sent before may come without its bytes.
      const bytesOf = ({ id }: ImageRef) =>
        received.get(id) ?? this.images.get(id)
      const incoming = images.map((image) => bytesOf(image)?.length ?? 0)
      if (this.overCeiling(incoming)) {
        try {
          summarised = await this.summarise({
            peer,
            head,
            apiKey,
            signal,
            state,
            midTurn: false,
          })
        } catch (error) {
          summaryFailure = error
        }
        // The conversation has ended: nobody reads the message.
        if (this.detached) return
      }

      // The model is told the editor's state: all of it with a
      // conversation's first message and after a restore (the system prompt
      // has none of it), what changed of it afterwards. A summary has it.
      const stateNotes = summarised
        ? []
        : pageStateNotes(
            this.lastAnnouncedPageState,
            state,
            this.log.length === 0
              ? 'full'
              : this.stateBaselineUnknown
                ? 'resumed'
                : 'changes',
          )
      this.lastAnnouncedPageState = state
      this.stateBaselineUnknown = false

      // The language to talk to the user in: the one the routing found
      // this message written in (a conversation's first message), or the
      // one that is settled, or else the interface's. Told like the state:
      // once, and again when a message brings another one.
      const told = this.log.language
      const language = settledLanguage(
        options.userLanguage,
        told,
        this.pageContext.interfaceLanguage,
      )
      const languageNotes =
        language === told
          ? []
          : [
              {
                type: 'note' as const,
                text: languageNote(language, told !== undefined),
              },
            ]

      // Entries of their own before the user's message: they stay when that
      // is replaced, and the model was told only once.
      if (stateNotes.length || languageNotes.length) {
        this.log.append({
          kind: 'prompt',
          harness: true,
          ...(languageNotes.length ? { language } : {}),
          blocks: [...stateNotes, ...languageNotes],
        })
      }

      // What changed on the page since the model's last response.
      if (options.pageChanges) {
        this.appendNote(pageChangesNote(options.pageChanges, 'between'))
      }

      // The selection belongs to the message: a retry sends its own.
      const selection = selectionNote(selectedBlocks)
      // Usually there is room for all of them: a summary makes it. One that
      // failed doesn't.
      const room = this.imageRoom()
      const lostImages = images.flatMap((image) => {
        const data = bytesOf(image)
        if (
          !takesImages(models) ||
          !data ||
          !room.images ||
          data.length > room.data
        ) {
          return [image.id]
        }
        room.images--
        room.data -= data.length
        this.images.keep(image.id, data)
        return []
      })
      const userPrompt = this.log.append({
        kind: 'prompt',
        ...(lostImages.length ? { lostImages } : {}),
        blocks: [
          ...(selection ? [{ type: 'note' as const, text: selection }] : []),
          // Before the text: the model reads a question about an image
          // better after it.
          ...images.map(({ id, width, height }) => ({
            type: 'image' as const,
            id,
            width,
            height,
          })),
          // The API takes no empty text.
          ...(prompt.trim() ? [{ type: 'text' as const, text: prompt }] : []),
        ],
      })
      // Those of a replaced message and from before a summary are gone.
      this.images.retain(new Set(this.log.images.map((image) => image.id)))
      // The client names it to replace the message later (a retry, an edit).
      this.send(peer, { type: 'prompt_recorded', entryId: userPrompt.id })

      if (summaryFailure) throw summaryFailure
      // The user stopped the summary.
      if (signal.aborted) return

      // What the prompt or the routing loads for the model.
      await this.loadForModel(head, autoLoadSkills ?? [], autoLoadTools ?? [])

      // Pre-seeded results: calls the server writes itself, with the results
      // the client sent along. The LLM sees the analysis without needing to
      // call the tools.
      for (const preSeeded of preSeededResults ?? []) {
        this.log.appendHarnessCall(
          preSeeded.toolName,
          preSeeded.params,
          ToolResult.of(preSeeded.result),
        )
      }

      // The tools a prompt asks for run before the model is asked.
      const skipResponse = await this.runAutoTools(
        peer,
        autoExecuteTools ?? [],
        signal,
      )
      if (signal.aborted) return
      // All of them said that the model has nothing to add.
      if (skipResponse) {
        this.send(peer, { type: 'done' })
        return
      }

      while (true) {
        if (signal.aborted) break

        // Over the ceiling in the middle of the work: the conversation
        // starts again from a summary, and the model goes on from it. The
        // response before is recorded with its results, so no call is cut
        // from its result. The same when an image of a result found no
        // room: nothing else makes room before the turn ends.
        const needsRoom = this.needsImageRoom()
        const overCeiling = this.overCeiling()
        if (overCeiling || needsRoom) {
          let summarised = true
          try {
            summarised = await this.summarise({
              peer,
              head,
              apiKey,
              signal,
              state,
              midTurn: true,
            })
          } catch (error) {
            if (overCeiling) throw error
            // It was for the images to come: the one without room is
            // recorded as lost, and the turn goes on as it is.
            console.warn(
              '[blokkli agent] No summary to make room for images:',
              error,
            )
          }
          if (!summarised) break
        }

        // Send thinking indicator
        this.send(peer, { type: 'thinking' })

        // This response of the model, with its calls and their results.
        const round = new Round()
        // The calls of this round whose input didn't parse.
        const malformedCalls: { id: string; name: string }[] = []
        // The call whose input the model is writing.
        let openCall: string | null = null
        // Where the response reached its output limit, if it did: in the
        // input of a call to this tool, or in its text.
        let cutOff: { tool: string | null } | null = null
        // The provider's safeguards declined the request: the policy area
        // it named, if any.
        let refused: { category: string | null } | null = null
        // A server tool's result said that the response's later calls
        // aren't made (their error), or that the turn ends with it.
        let cancelledCalls: string | null = null
        let endsTurn = false
        let failure: unknown = null

        // Every message as it was recorded: nothing of an earlier request
        // is shortened or replaced. The system prompt and the tools are
        // the conversation's.
        const messages = this.log.messages()

        const request: TranscriptRequest = {
          at: Date.now(),
          messages: messages.length,
          verdict: this.guard.check({
            model: head.model,
            systemPrompt: head.systemPrompt,
            tools: head.tools,
            messages,
          }),
        }
        this.requestLog.push(request)
        this.reportRewrite(request.verdict)

        // Create stream using the provider
        const stream = this.provider.createStream(
          { apiKey, model: head.model },
          {
            systemPrompt: head.systemPrompt,
            messages,
            images: (id) => this.images.get(id),
            tools: head.tools,
            maxTokens: this.outputLimit(head),
            signal,
            turn: this.log.turnCount,
            thinking: this.thinkingFor(head),
            effort: this.effort,
          },
        )

        // Process stream events — wrapped in try/catch for transient retry
        try {
          for await (const event of stream) {
            if (signal.aborted) break

            switch (event.type) {
              case 'debug_request':
                this.lastDebugPayload = event.payload
                break

              case 'text_delta':
                // The user reads the Swiss spelling; the conversation keeps
                // the text as the model wrote it.
                round.streamed(event.text)
                this.send(peer, {
                  type: 'text_delta',
                  content: transformText(event.text),
                })
                break

              case 'tool_use_start':
                // The editor shows the tool while the model writes its input,
                // which can take a while (a composition's source).
                openCall = event.name
                this.send(peer, { type: 'tool_start', tool: event.name })
                break

              case 'block': {
                round.received(event.block)
                if (event.block.type !== 'tool_use') break
                openCall = null
                const { id: toolUseId, name: toolName, input } = event.block

                if (event.malformed) {
                  // Malformed JSON from the model: the call is recorded, so
                  // that the response stays what the model wrote, and its
                  // error lets the LLM retry. message_end says whether it
                  // was cut off instead.
                  round.result(
                    toolUseId,
                    ToolResult.error(
                      'Your tool call produced malformed JSON input. Please try again.',
                    ),
                  )
                  malformedCalls.push({ id: toolUseId, name: toolName })
                  console.warn(
                    `[blokkli agent] The input of a "${toolName}" call wasn't a JSON object: the call is recorded with an empty input.`,
                  )
                  break
                }

                // A call after an answer of the user that made it
                // pointless (a plan they rejected): it isn't made.
                if (cancelledCalls) {
                  round.result(toolUseId, ToolResult.error(cancelledCalls))
                  break
                }

                const callId = this.nextCallId()

                // Detect repeated identical tool calls (same name + input).
                const toolCallKey = toolName + ':' + JSON.stringify(input)
                if (toolCallKey === lastToolCallKey) {
                  consecutiveIdenticalCalls++
                } else {
                  lastToolCallKey = toolCallKey
                  consecutiveIdenticalCalls = 1
                }

                if (consecutiveIdenticalCalls > MAX_IDENTICAL_CALLS) {
                  round.result(
                    toolUseId,
                    ToolResult.error(
                      `You have called "${toolName}" ${consecutiveIdenticalCalls} times in a row with identical parameters and received the same result each time. Stop repeating this call. Use the information you already have or try a different approach.`,
                    ),
                  )
                  break
                }

                // A call that the editor never gets: its tool can't be
                // called.
                const uncallable = this.uncallable(toolName, head)
                if (uncallable) {
                  round.result(toolUseId, ToolResult.error(uncallable))
                  break
                }

                // The call of the page's tool that runs: the model's own,
                // or the refused one that its retry makes again.
                let made: ToolCall = { name: toolName, input }
                let isRetry = false

                // Server-side tool: dispatch in-process.
                const matchedServerTool = serverTools.find(
                  (t) => t.name === toolName,
                )
                if (matchedServerTool) {
                  const answer = await this.dispatchServerTool(
                    matchedServerTool,
                    { input, head, peer, round },
                  )
                  if ('result' in answer) {
                    round.result(toolUseId, answer.result)
                    if (answer.extraBlocks) {
                      round.attach(...answer.extraBlocks)
                    }
                    cancelledCalls = answer.cancelsLaterCalls ?? cancelledCalls
                    endsTurn ||= answer.endsTurn === true
                    break
                  }
                  // The tool answers with a call of one of the page's
                  // tools: it runs as if the model had made it, with every
                  // check below, and its result is this call's.
                  made = answer.call
                  isRetry = true
                }

                // Client-side tool: refuse calls not allowed in the current
                // edit mode. Every tool is declared whatever the mode, so
                // this is where the mode decides. Unconditional — no
                // hidden-failure escape hatch. This gates LLM behavior
                // only, NOT authorization: the backend enforces permissions
                // on every mutation regardless of what the agent believes.
                if (!this.toolAllowedInMode(made.name)) {
                  round.result(
                    toolUseId,
                    ToolResult.error(
                      `The tool "${made.name}" is not available in the current edit mode ("${this.pageContext?.editMode}"). The section "Edit modes" of the system prompt says what each mode allows.`,
                    ),
                  )
                  break
                }

                // A refused call with a long input can be made again with
                // only what changes: its error then names a handle for
                // `retry_tool_call`. What a retry made of an input is kept
                // beside its result, since the conversation only has the
                // retry's changes. A call that the user stopped has
                // nothing to fix, and neither has one that the tool denied
                // (`ToolResult.denied`): `refusedAs` leaves that as it is.
                const refusable = (result: ToolResult): ToolResult => {
                  if (signal.aborted || !result.isErrorResult()) return result
                  if (!isWorthRetrying(made.input)) return result
                  const handle = `r${this.log.refusedCount + round.refusals + 1}`
                  return result.refusedAs(
                    { handle, ...(isRetry ? { call: made } : {}) },
                    retryHint(handle),
                  )
                }

                // Validate the arguments server-side first.
                // A malformed call is rejected silently — the error goes to
                // the LLM (and the transcript) for a retry, but no `tool_call`
                // is sent to the peer, so the UI shows nothing. If the model
                // keeps failing, fall through after a couple tries so the
                // error surfaces instead of spinning invisibly.
                const validation = this.validateClientToolInput(
                  made.name,
                  made.input,
                  head,
                )
                if (!validation.ok) {
                  this.refusedForShape++
                }
                if (
                  !validation.ok &&
                  consecutiveValidationFailures < MAX_HIDDEN_VALIDATION_FAILURES
                ) {
                  consecutiveValidationFailures++
                  round.result(
                    toolUseId,
                    refusable(ToolResult.error(validation.error)),
                  )
                  break
                }
                consecutiveValidationFailures = 0

                round.result(
                  toolUseId,
                  refusable(
                    await this.dispatchClientTool({
                      toolName: made.name,
                      callId,
                      input: made.input,
                      peer,
                      round,
                    }),
                  ),
                )
                break
              }

              case 'message_start': {
                const tokens = this.requestBegan(peer, request, event)
                // Known from here on: a stop while a tool waits ends the
                // request before its end is read.
                if (tokens) round.took(contextTokensOf(tokens))
                break
              }

              case 'message_end': {
                // The response ended at its output limit. A call it was
                // writing has half an input: it can't be sent back as it
                // was written, so it's left out, and a note says so.
                if (event.stop_reason === 'max_tokens') {
                  const last = round.last
                  const unfinished =
                    last?.type === 'tool_use'
                      ? malformedCalls.find((c) => c.id === last.id)
                      : undefined
                  if (unfinished) round.drop(unfinished.id)
                  cutOff = { tool: unfinished?.name ?? openCall }
                }
                if (event.stop_reason === 'refusal') {
                  refused = { category: event.refusalCategory ?? null }
                }
                const tokens = this.requestEnded(peer, request, event)
                // The size of the conversation, as the provider counted it.
                if (tokens) round.took(contextTokensOf(tokens))
                break
              }

              case 'error':
                throw event.error
            }
          }
        } catch (streamError) {
          // A stop ends the request with an error of its own.
          if (!signal.aborted) {
            // The request is sent again without the reasoning that the
            // provider refused.
            if (
              streamError instanceof RefusedReasoningError &&
              this.dropReasoning(streamError)
            ) {
              this.send(peer, { type: 'response_discarded' })
              continue
            }
            // An error of the API has an HTTP `status`: the same request
            // would fail again. Without one, the request failed in transit
            // (the connection, a broken event): it's sent once more, unless
            // a tool has run, which would then run twice.
            const inTransit =
              typeof (streamError as { status?: unknown }).status !== 'number'
            if (
              inTransit &&
              !round.hasResults &&
              streamRetryCount < MAX_STREAM_RETRIES
            ) {
              streamRetryCount++
              console.warn(
                `[blokkli agent] Transient stream error, retrying (attempt ${streamRetryCount}/${MAX_STREAM_RETRIES}):`,
                streamError,
              )
              this.send(peer, { type: 'response_discarded' })
              continue
            }
            failure = streamError
          }
        }

        if (signal.aborted) {
          // The user stopped the response: what it did is recorded, with
          // the text that was shown.
          if (this.stopRequested) {
            round.stop()
            this.record(round)
          }
          break
        }

        if (failure) {
          // What the response did before it failed is recorded too: its
          // tools ran, and the user saw its text.
          if (!round.isEmpty) {
            round.stop()
            this.record(round)
            this.appendNote(FAILED_NOTE)
          }
          throw failure
        }

        // Declined: no reply, no record of the response, and no request
        // after it, not for a plan's open step either.
        if (refused) {
          this.declineTurn(peer, head.model, refused.category)
          break
        }

        // The response, its calls and their results: recorded in one step.
        this.record(round)
        if (cutOff) {
          this.appendNote(cutOffNote(this.outputLimit(head), cutOff.tool))
        }

        // A server tool's result ended the turn (a plan that the user
        // rejected without a reason): no request follows. The end comes
        // without the response's text, which the panel has shown: it would
        // show it once more, after what it says about the result.
        if (endsTurn) {
          this.send(peer, { type: 'done' })
          break
        }

        // A turn whose responses get nowhere is ended, since nothing else
        // would end it but the user. Only a call that succeeded is
        // progress: a text between two failed calls isn't.
        cutOffCalls = cutOff?.tool ? cutOffCalls + 1 : 0
        if (round.hasSuccess) {
          failedResponses = 0
        } else if (round.hasResults || cutOff?.tool) {
          failedResponses++
        }
        if (cutOffCalls >= MAX_CUT_OFF_CALLS) {
          this.endTurn(peer, round, 'calls_cut_off', cutOffCalls)
          break
        }
        if (failedResponses >= MAX_FAILED_RESPONSES) {
          this.endTurn(peer, round, 'calls_failed', failedResponses)
          break
        }

        // The model goes on after its tools' results, and after a call that
        // was cut off: the note tells it what happened.
        if (round.hasResults || cutOff?.tool) {
          // Reset retry counters — the LLM is making progress
          planRetryCount = 0
          streamRetryCount = 0
          continue
        }

        // No tool calls were made. While a plan's step is open, the model
        // is sent back to it. Limit retries to prevent infinite loops.
        const continuation = this.planContinuation()
        if (continuation && planRetryCount < 2) {
          planRetryCount++
          // Text in the user's place, so that the model's turn follows.
          this.appendHarnessPrompt(continuation)
          continue
        }

        // A reply that the output limit cut off isn't complete, and the
        // user is told so.
        this.sendDone(peer, round, cutOff ? 'reply_cut_off' : undefined)
        break
      }
    } catch (error) {
      // Don't send errors if the session was aborted (cleanup/cancel).
      if (
        (error as Error).name !== 'AbortError' &&
        !this.abortController?.signal.aborted
      ) {
        console.error('Agent loop error:', error)
        const classified = classifyError(error)
        this.send(peer, { type: 'error', ...classified })
      }
    } finally {
      if (this.stopRequested) {
        this.stopRequested = false
        // The model reads it with the user's next message.
        this.appendNote(STOPPED_NOTE)
        // The answer to the stop: the response's record is complete.
        this.send(peer, { type: 'done' })
      }
      if (this.stopTimer) {
        clearTimeout(this.stopTimer)
        this.stopTimer = null
      }
      this.isProcessing = false
      this.abortController = null

      // Send conversation state for client-side persistence.
      this.sendConversationState(peer, authSecret)
    }
  }

  /**
   * Whether the conversation is over its ceiling: its last request took
   * more of the model's context. What the provider counted, read from the
   * log, so it holds after a restore and for what a retry left.
   *
   * And it has at least doubled since its first request, or its first after
   * the last summary: a conversation that begins near or over the ceiling
   * (a long system prompt, a pasted document, a ceiling set too low) would
   * otherwise ask for a summary with every request, and gain nothing.
   *
   * Or it has more images than a request may have, or larger ones, with the
   * `incoming` ones of the user's next message (the length of each).
   */
  private overCeiling(incoming: number[] = []): boolean {
    const { contextTokens, floorTokens, images } = this.log
    return (
      images.length + incoming.length > MAX_CONVERSATION_IMAGES ||
      sum(incoming) > this.imageRoom().data ||
      contextTokens > Math.max(this.contextCeiling, 2 * floorTokens)
    )
  }

  /**
   * How many more images the conversation can have, and how long their bytes
   * can be. Counted as a request sends them: an image that two messages have
   * is sent twice. `more` are those that the log doesn't have yet: the
   * images of a response's results so far.
   */
  private imageRoom(more: ImageRef[] = []): { images: number; data: number } {
    const lengths = [...this.log.images, ...more].map(
      ({ id }) => this.images.get(id)?.length ?? 0,
    )
    return {
      images: Math.max(0, MAX_KEPT_IMAGES - lengths.length),
      data: MAX_CONVERSATION_IMAGE_DATA - sum(lengths),
    }
  }

  /**
   * A tool's result with the images that the editor returned beside it:
   * each is kept, or lost for good. As with a message's images, one is lost
   * when the model takes none, when its bytes didn't come, and when the
   * conversation has no room for it. `round` is the response whose call it
   * is: its results so far aren't in the log yet, and take room too.
   */
  private withImages(
    result: ToolResult,
    { images = [], received }: ReceivedToolResult,
    round?: Round,
  ): ToolResult {
    // An error has none: their bytes aren't kept.
    if (!images.length || result.isErrorResult()) return result
    const room = this.imageRoom(round?.keptImages)
    const lost = images.flatMap((image) => {
      // The editor names one that the conversation already has without
      // sending it again.
      const data = received.get(image.id) ?? this.images.get(image.id)
      if (!takesImages(models) || !data) return [image.id]
      if (!room.images || data.length > room.data) {
        this.imageFoundNoRoom = true
        return [image.id]
      }
      room.images--
      room.data -= data.length
      this.images.keep(image.id, data)
      return []
    })
    return result.withImages(images, lost)
  }

  /**
   * Whether an image of a tool's result found no room since this was last
   * asked, and a summary would make room: the conversation has images
   * outside the message that the model works on, which a summary keeps.
   * Without that, every summary would be followed by the next one.
   */
  private needsImageRoom(): boolean {
    const foundNoRoom = this.imageFoundNoRoom
    this.imageFoundNoRoom = false
    if (!foundNoRoom) return false
    const open = this.log.userPrompts.at(-1)
    const kept = open
      ? this.log.sentBlocks(open).filter((block) => block.type === 'image')
      : []
    return this.log.images.length > kept.length
  }

  /**
   * Logs what a request took of the model's context, where the provider
   * reports it when the response begins, and tells the client. A response
   * that the user stops doesn't reach its end, where all of its usage is:
   * what it took is then what is known of it. Returns the tokens.
   */
  private requestBegan(
    peer: Peer,
    request: TranscriptRequest,
    event: StreamEvent & { type: 'message_start' },
  ): TranscriptRequest['usage'] {
    const usage = createUsageTurn(
      { ...event, outputTokens: 0 },
      getDefaultModel(models),
    )
    if (!usage) return undefined
    const { pricing: _pricing, ...tokens } = usage
    request.usage = tokens
    this.send(peer, { type: 'usage', usage, partial: true })
    return tokens
  }

  /**
   * Logs what a request reports at its end, and tells the client its
   * tokens: they replace what `requestBegan` told. Returns them, if the
   * provider reported any.
   */
  private requestEnded(
    peer: Peer,
    request: TranscriptRequest,
    event: StreamEvent & { type: 'message_end' },
  ): TranscriptRequest['usage'] {
    request.stopReason = event.stop_reason
    if (event.stop_reason === 'refusal') {
      request.refusalCategory = event.refusalCategory ?? null
    }
    const usage = createUsageTurn(event, getDefaultModel(models))
    if (!usage) return undefined
    const { pricing: _pricing, ...tokens } = usage
    request.usage = tokens
    this.send(peer, { type: 'usage', usage })
    return tokens
  }

  /**
   * Starts the conversation again from a summary of it: the cut
   * (`helpers/cut.ts`).
   *
   * One request asks the model for the summary: the conversation as it is,
   * with the same system prompt and tools, and the question at its end. So
   * it reads the cache of the request before it. The log then begins again
   * with the summary, and what the conversation had loaded is loaded again.
   *
   * Returns false when the request was stopped, and throws when it failed
   * or the provider's safeguards declined it: the conversation is then as
   * it was.
   */
  private async summarise(args: {
    peer: Peer
    head: RequestHead
    apiKey: string
    signal: AbortSignal
    /** The editor's state, as the turn's message carried it. */
    state: PageState
    /** The model is in the middle of its work on the user's message. */
    midTurn: boolean
  }): Promise<boolean> {
    const { peer, head, apiKey, signal, state, midTurn } = args
    // It takes a while, and the user sees none of its text.
    this.send(peer, { type: 'summarising' })

    const messages = withSummaryRequest(this.log.messages())
    const request: TranscriptRequest = {
      at: Date.now(),
      messages: messages.length,
      purpose: 'summary',
      // Compared, but not the one before the next request: its question
      // is never recorded.
      verdict: this.guard.compare({
        model: head.model,
        systemPrompt: head.systemPrompt,
        tools: head.tools,
        messages,
      }),
    }
    this.requestLog.push(request)
    this.reportRewrite(request.verdict)

    const texts: string[] = []
    // The provider's safeguards declined the request for the summary.
    let refused: { category: string | null } | null = null
    try {
      const stream = this.provider.createStream(
        { apiKey, model: head.model },
        {
          systemPrompt: head.systemPrompt,
          messages,
          images: (id) => this.images.get(id),
          tools: head.tools,
          maxTokens: this.outputLimit(head),
          signal,
          turn: this.log.turnCount,
          purpose: 'summary',
          // As every request: another setting would miss the cache.
          thinking: this.thinkingFor(head),
          effort: this.effort,
        },
      )
      for await (const event of stream) {
        if (signal.aborted) break
        switch (event.type) {
          case 'block':
            // A tool call isn't run: the request asks for text. A summary
            // that reached the output limit is used as far as it got.
            if (event.block.type === 'text') texts.push(event.block.text)
            break
          case 'message_start':
            this.requestBegan(peer, request, event)
            break
          case 'message_end':
            if (event.stop_reason === 'refusal') {
              refused = { category: event.refusalCategory ?? null }
            }
            this.requestEnded(peer, request, event)
            break
          case 'error':
            throw event.error
        }
      }
    } catch (error) {
      // A stop ends the request with an error of its own.
      if (!signal.aborted) {
        // The same request, without the reasoning that the provider
        // refused.
        if (
          error instanceof RefusedReasoningError &&
          this.dropReasoning(error)
        ) {
          return this.summarise(args)
        }
        throw error
      }
    }
    if (signal.aborted) return false

    // What a declined response wrote is a part of a summary at most: the
    // conversation stays as it is.
    if (refused) {
      logRefusal('summary', head.model, refused.category)
      throw new Error('The provider declined to summarise the conversation.')
    }

    const summary = texts.join('\n\n').trim()
    if (!summary) {
      throw new Error('The model wrote no summary of the conversation.')
    }

    // What the conversation has loaded: read before the log is cut.
    const skills = [...this.log.loadedSkills]
    const tools = [...this.log.referencedTools]
    const language = this.log.language
    // The message the model works on stays, as the user's own entry: so it's
    // also the one that an earlier cut of this turn kept.
    const open = midTurn ? this.log.userPrompts.at(-1) : undefined

    this.log.cut(
      cutBlocks({
        summary,
        plan: this.plan,
        open: !!open,
        stateNotes: [
          ...pageStateNotes(undefined, state, 'full'),
          // Settled with the first message, which is gone now.
          ...(language
            ? [{ type: 'note' as const, text: languageNote(language) }]
            : []),
        ],
      }),
      open,
    )
    this.guard.cut()
    // The bytes of what the summary replaced: no message follows that
    // would drop them, and the tools' results of the turn bring more.
    if (midTurn) {
      this.images.retain(new Set(this.log.images.map((image) => image.id)))
    }
    await this.loadForModel(head, skills, tools)
    if (midTurn) {
      // Text in the user's place, so that the model's turn follows.
      this.appendHarnessPrompt(this.planContinuation() ?? CONTINUE_AFTER_CUT)
    }

    this.send(peer, { type: 'conversation_summarised', keepsPrompt: !midTurn })
    return true
  }

  private waitForToolResult(callId: string): Promise<ReceivedToolResult> {
    // The conversation has ended: the editor's result isn't waited for.
    if (this.detached) {
      return Promise.reject(new Error('The conversation ended.'))
    }
    return new Promise((resolve, reject) => {
      // No timeout - user may take time to approve/reject mutations.
      // Cleanup is handled by the WebSocket close handler if client disconnects.
      this.pendingToolCalls.set(callId, {
        resolve: (result) => {
          this.pendingToolCalls.delete(callId)
          resolve(result)
        },
        reject: (error) => {
          this.pendingToolCalls.delete(callId)
          reject(error)
        },
      })
    })
  }

  /**
   * Build the context object passed to a server-side tool handler. `sendTo`
   * is the peer that is told what the tool did; none for a call the server
   * makes itself. `round` is the response the call is part of.
   */
  private buildServerToolContext(
    head: RequestHead,
    sendTo: Peer | null,
    round?: Round,
  ): ServerToolContext {
    return {
      ...head.toolContext,
      send: (msg) => {
        if (sendTo) this.send(sendTo, msg)
      },
      toolNames: callableTools(head),
      // What is loaded is read from the conversation, not kept beside it:
      // the log, and the response that isn't recorded yet.
      loadedSkills: new Set([
        ...this.log.loadedSkills,
        ...(round?.skills ?? []),
      ]),
      loadedTools: new Set([
        ...this.log.referencedTools,
        ...(round?.tools ?? []),
      ]),
      plan: this.plan,
      setPlan: (p) => {
        this.plan = p
      },
      toClientPlan: () => this.toClientPlan(),
      waitForPlanApproval: () => this.waitForPlanApproval(),
      markPlanStepWork: () => this.markPlanStepWork(),
      callFailed: round?.hasFailure ?? false,
      // From the log: a call is refused in an earlier response than the
      // one that makes it again.
      refusedCall: (handle) => this.log.refusedCall(handle),
    }
  }

  /**
   * Loads skills and tools for the model, as a prompt or the routing asks:
   * calls of `load_skills` and `load_tools` that the server writes itself
   * after the user's message, with the results the model's own calls get.
   * What the conversation has loaded already is left out.
   */
  private async loadForModel(
    head: RequestHead,
    skillNames: string[],
    toolNames: string[],
  ): Promise<void> {
    /**
     * Makes a call for the model, and records it with its result. Each
     * call gets what the conversation has loaded by then: a skill before
     * it may have loaded a tool.
     */
    const load = async (
      tool: ServerSideTool,
      input: Record<string, unknown>,
    ) => {
      const answer = await tool.handle(
        this.buildServerToolContext(head, null),
        input,
      )
      if (!('result' in answer)) return
      this.log.appendHarnessCall(
        tool.name,
        input,
        answer.result,
        answer.extraBlocks,
      )
    }

    const loadedSkills = this.log.loadedSkills
    const skills = [...new Set(skillNames)].filter(
      (name) =>
        head.skills.some((skill) => skill.name === name) &&
        !loadedSkills.has(name),
    )
    // `load_skills` takes three names a call.
    for (let i = 0; i < skills.length; i += 3) {
      await load(loadSkillTool, { names: skills.slice(i, i + 3) })
    }

    // After the skills: they load the tools they need.
    const referenced = this.log.referencedTools
    const tools = [...new Set(toolNames)].filter(
      (name) =>
        head.toolContext.deferredTools.some((tool) => tool.name === name) &&
        !referenced.has(name),
    )
    if (tools.length) await load(loadToolsTool, { tools })
  }

  /**
   * A request that doesn't begin with the one before it reads nothing from
   * the provider's cache, and the model's past isn't what it was. Where
   * tests run (the dev server, the E2E build), that is an error to fix;
   * elsewhere the request is sent all the same, and logged.
   */
  private reportRewrite(verdict: TranscriptRequest['verdict']): void {
    if (verdict.unchanged) return
    const changes = verdict.changes
      .map((change) => `${change.part}: ${change.detail}`)
      .join('; ')
    const message = `A request to the model doesn't begin with the one before it (${changes}).`
    if (enableMock) throw new Error(message)
    console.error(`[blokkli agent] ${message}`)
  }

  /**
   * Dispatch a server-side tool: reject if it isn't declared, coerce +
   * validate input, run the handler. Returns the call's result.
   */
  private async dispatchServerTool(
    tool: ServerSideTool,
    args: {
      input: Record<string, unknown>
      head: RequestHead
      peer: Peer
      round: Round
    },
  ): Promise<ServerToolAnswer> {
    const { input, head, peer, round } = args

    // Reject a tool that isn't declared for this conversation (the LLM
    // made up a call to it).
    if (!head.tools.some((declared) => declared.name === tool.name)) {
      return {
        result: ToolResult.error('This tool is not available.'),
      }
    }

    const handlerCtx = this.buildServerToolContext(head, peer, round)

    let parsed: unknown
    try {
      // Coerce stringified arrays/objects before validation. LLMs sometimes
      // double-serialize parameters.
      parsed = tool.inputSchema().parse(coerceStringifiedParams(input))
    } catch (e) {
      this.refusedForShape++
      return {
        result: ToolResult.error(`Invalid input: ${(e as Error).message}`),
      }
    }
    try {
      return await tool.handle(handlerCtx, parsed)
    } catch (e) {
      return { result: ToolResult.error((e as Error).message) }
    }
  }

  /**
   * Validate an LLM-generated client tool call against its Zod `paramsSchema`
   * (the same schema the client parses with), server-side, before dispatching
   * to the peer. Returns an error string on a schema failure so the caller can
   * reject it silently. Unknown tools pass through (handled by normal dispatch).
   *
   * The model can call a tool that it never loaded: it knows the name from
   * the system prompt, and guesses the input. A wrong guess is told to load
   * the tool, which gives it the parameters.
   */
  private validateClientToolInput(
    toolName: string,
    input: Record<string, unknown>,
    head: RequestHead,
  ): { ok: true } | { ok: false; error: string } {
    const bundled = this.bundledToolMap.get(toolName)
    if (!bundled) return { ok: true }
    const parsed = bundled.paramsSchema.safeParse(
      coerceStringifiedParams(input),
    )
    if (parsed.success) return { ok: true }
    const neverLoaded =
      head.tools.some((tool) => tool.name === toolName && tool.deferred) &&
      !this.log.referencedTools.has(toolName)
    return {
      ok: false,
      error:
        `Invalid input: ${z.prettifyError(parsed.error)}` +
        (neverLoaded
          ? `\n\nThe tool "${toolName}" isn't loaded yet: load it with load_tools first, which gives you its parameters.`
          : ''),
    }
  }

  /**
   * Dispatch a client-side tool: send the call to the peer and await its result.
   * An `agentMessage` on the result replaces the `label` in the payload fed back
   * to the LLM (the label is UI-only). Returns the call's result.
   */
  private async dispatchClientTool(args: {
    toolName: string
    callId: string
    input: Record<string, unknown>
    peer: Peer
    /** The response that the call is part of. */
    round: Round
  }): Promise<ToolResult> {
    const { toolName, callId, input, peer, round } = args

    this.send(peer, {
      type: 'tool_call',
      callId,
      tool: toolName,
      params: input,
    })

    try {
      const clientResult = await this.waitForToolResult(callId)

      if (clientResult.error) {
        return clientResult.denied
          ? ToolResult.denied(clientResult.error)
          : ToolResult.error(clientResult.error)
      }

      // Client-side tool completed successfully — counts as real work.
      this.markPlanStepWork()

      return this.withImages(
        ToolResult.fromClientResult(clientResult.result),
        clientResult,
        round,
      )
    } catch (error) {
      return ToolResult.error((error as Error).message)
    }
  }

  /**
   * Appends text the server writes where the user's would stand, so that the
   * model's turn follows. It doesn't count as a message of the user.
   */
  private appendHarnessPrompt(text: string): void {
    this.log.append({
      kind: 'prompt',
      harness: true,
      blocks: [{ type: 'text', text }],
    })
  }

  /**
   * Records a fact for the model where it was observed. It's sent with the
   * message that follows it.
   */
  private appendNote(text: string): void {
    this.log.append({
      kind: 'prompt',
      harness: true,
      blocks: [{ type: 'note', text }],
    })
  }

  /**
   * Records what the editor reported with the results of the calls that
   * were just recorded: what the user changed while the model worked.
   */
  private recordPageChanges(): void {
    const changes = mergePageChanges(this.reportedChanges)
    this.reportedChanges = []
    if (changes) this.appendNote(pageChangesNote(changes, 'during'))
  }

  /**
   * Runs the tools a prompt asks for, before the model is asked: each is a
   * call the server writes itself, sent to the editor like one of the
   * model's. Returns whether all of them ran and said that the model has
   * nothing to add (`skipLlmResponse`).
   */
  private async runAutoTools(
    peer: Peer,
    autoTools: NonNullable<SessionStartOptions['autoExecuteTools']>,
    signal: AbortSignal,
  ): Promise<boolean> {
    if (!autoTools.length) return false
    let allSkip = true

    for (const autoTool of autoTools) {
      // The user stopped: the tools that are left don't run.
      if (signal.aborted) return false

      // Same mode gate as LLM-initiated tool calls: prompt templates are
      // client-trusted, but the template may predate a mode change. The
      // state merge of the message precedes this, so the check sees the
      // fresh mode.
      if (!this.toolAllowedInMode(autoTool.toolName)) {
        allSkip = false
        this.log.appendHarnessCall(
          autoTool.toolName,
          autoTool.params,
          ToolResult.error(
            `The tool "${autoTool.toolName}" is not available in the current edit mode ("${this.pageContext?.editMode}").`,
          ),
        )
        continue
      }

      const callId = this.nextCallId()
      this.send(peer, {
        type: 'tool_call',
        callId,
        tool: autoTool.toolName,
        params: autoTool.params,
      })

      let result: ToolResult
      try {
        const clientResult = await this.waitForToolResult(callId)
        if (clientResult.error) {
          allSkip = false
          result = ToolResult.error(clientResult.error)
        } else {
          if (!clientResult.skipLlmResponse) allSkip = false
          // Each call is recorded by itself: the log has the ones before.
          result = this.withImages(
            ToolResult.fromClientResult(clientResult.result),
            clientResult,
          )
        }
      } catch (error) {
        // The conversation has ended: nobody reads the call.
        if (this.detached) return false
        allSkip = false
        result = ToolResult.error((error as Error).message)
      }
      this.log.appendHarnessCall(autoTool.toolName, autoTool.params, result)
      this.recordPageChanges()
    }

    return allSkip
  }

  private buildTranscript(): Transcript {
    // The conversation's system prompt and tools. Before its first message:
    // what they would be now.
    const head =
      this.head ?? (this.pageContext ? this.buildHead(this.pageContext) : null)

    // Every entry as the model gets it. Two user entries in a row are sent
    // as one message.
    const messages = this.log.entries.map(
      (entry): TranscriptMessage => ({
        type: entry.kind === 'response' ? 'agent' : 'user',
        seen: this.log.sentBlocks(entry),
        ...(entry.harness ? { harness: true } : {}),
      }),
    )

    const tools = (head?.tools ?? []).map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.input_schema,
      ...(t.deferred ? { deferred: true as const } : {}),
    }))

    return {
      system: head?.sections ?? [],
      messages,
      tools,
      requests: this.requestLog,
      refusedForShape: this.refusedForShape,
      ...(this.lastDebugPayload ? { lastRequest: this.lastDebugPayload } : {}),
    }
  }
}
