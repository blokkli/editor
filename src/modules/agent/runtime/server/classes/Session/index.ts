import { z } from 'zod'
import type { Peer } from 'crossws'
import type {
  PageContext,
  ClientToolDefinition,
  ServerToolMetadata,
  ClientPlanState,
  ClientPlanStep,
  ConversationStateSnapshot,
  GenericSkillBlock,
  MockScript,
  PageState,
  SelectedBlock,
  PageChanges,
  Transcript,
  TranscriptMessage,
  TranscriptRequest,
} from '../../../shared/types'
import { coerceStringifiedParams } from '../../../shared/toolParams'
import { ToolResult } from '../../../shared/toolResult'
import {
  buildSystemPrompt,
  buildSystemPromptEntries,
} from '../../helpers/agentPrompt'
import type { ActivePlanContext } from '../../system-prompts/types'
import {
  createMockProvider,
  provider as defaultProvider,
  models,
} from '#blokkli-build/agent-server'
import type { AIProvider } from '../../providers/types'
import { send } from '../../helpers/socket'
import { ConversationLog } from '../ConversationLog'
import { Round } from '../Round'
import { resolveSkills } from '../../helpers/skills'
import { classifyError } from '../../helpers/errors'
import { packState, unpackState } from '../../helpers/storedState'
import { validateMessages } from '../../helpers/messages'
import { transformText } from '../../helpers/text'
import { formatSelectionMarker } from '../../helpers/selectionMarker'
import { formatPageStateNote } from '../../helpers/pageStateNote'
import { PrefixGuard } from '../../helpers/prefixGuard'
import { getDefaultModel, createUsageTurn } from '../../helpers/models'
import type {
  PlanAnswer,
  ServerPlan,
  ServerSideTool,
  ServerToolContext,
  ServerToolResult,
  ToolDefinitionContext,
} from '../../server-tools'
import { cutOffNote, FAILED_NOTE, STOPPED_NOTE } from '../../helpers/notes'
import {
  mergePageChanges,
  pageChangesNote,
} from '../../helpers/pageChangesNote'
import type { ResolvedSkill } from '../../skills/types'
import { buildDefinition, stripSchemaOverhead } from '../../server-tools'

import loadSkillTool from '../../server-tools/load_skills'
import loadToolsTool from '../../server-tools/load_tools'
import createPlanTool from '../../server-tools/create_plan'
import completePlanStepTool from '../../server-tools/complete_plan_step'

const serverTools: ServerSideTool[] = [
  loadSkillTool,
  loadToolsTool,
  createPlanTool,
  completePlanStepTool,
]

/** All inputs of a `start` message, minus the peer. */
export type SessionStartOptions = {
  prompt: string
  apiKey: string
  authSecret: string
  selectedBlocks?: SelectedBlock[]
  /** Live editor state at send time; merged into the session's page context. */
  pageState?: PageState
  autoLoadTools?: string[]
  autoLoadSkills?: string[]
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
  skipLlmResponse?: boolean
  /** What the user changed on the page up to this call. */
  pageChanges?: PageChanges
}

/**
 * How long the editor has to return the results of its running tool calls
 * after the user stopped the response.
 */
const STOP_TIMEOUT_MS = 30_000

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

export class Session {
  /** The conversation: every message, as it was sent or received. */
  private log = new ConversationLog()
  pendingToolCalls = new Map<
    string,
    {
      resolve: (result: ClientToolResult) => void
      reject: (error: Error) => void
    }
  >()

  abortController: AbortController | null = null
  isProcessing = false

  /** Names of eager tools sent to the LLM on every turn */
  toolNames: string[] = []
  /** Names of lazy tools held back until activated via load_tools */
  lazyToolNames: string[] = []
  /** Names of lazy tools that have been activated via load_tools */
  activatedLazyTools = new Set<string>()
  /** Names of skills that have been loaded via load_skills */
  loadedSkills = new Set<string>()
  /** Page context received from client on init, volatile fields updated per message */
  pageContext?: PageContext

  /**
   * The volatile page state as last announced to the LLM (via init's system
   * prompt or a previous `[Editor context …]` note). Diffing against it
   * decides whether the next user message needs a note. NOT rolled back with
   * the conversation on a retry — a flip-and-back could emit a note about a
   * change the truncated transcript never saw, which is harmless.
   */
  private lastAnnouncedPageState?: PageState
  /**
   * Set after a conversation restore: the restored conversation may have been
   * written under a different mode/language (the persistence snapshot stores
   * no page context), so the next user message carries a full context note
   * instead of a diff.
   */
  private stateBaselineUnknown = false

  /** Current plan (null when no plan is active) */
  plan: ServerPlan | null = null
  /** Whether any real work (non-server tool calls) happened since the last plan step started */
  planStepHasWork = false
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
  /** Last generic tool definitions for transcript */
  private lastTools: ClientToolDefinition[] = []
  /** Last raw request payload for transcript (dev only) */
  private lastDebugPayload: unknown = null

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
  /** Cache for resolved JSON Schemas (Zod→JSON Schema is deterministic) */
  private jsonSchemaCache = new Map<string, Record<string, unknown>>()

  constructor(toolDefinitions: ServerToolMetadata[]) {
    this.bundledToolMap = new Map(toolDefinitions.map((t) => [t.name, t]))
  }

  /**
   * Resolve a single tool name into a ClientToolDefinition.
   * Resolves from bundled metadata. Caches the JSON Schema conversion.
   */
  resolveToolDefinition(name: string): ClientToolDefinition | undefined {
    const bundled = this.bundledToolMap.get(name)
    if (!bundled) return undefined

    let inputSchema = this.jsonSchemaCache.get(name)
    if (!inputSchema) {
      inputSchema = stripSchemaOverhead(
        z.toJSONSchema(bundled.paramsSchema),
      ) as Record<string, unknown>
      this.jsonSchemaCache.set(name, inputSchema)
    }
    return {
      name: bundled.name,
      description: bundled.description,
      input_schema: inputSchema,
      ...(bundled.lazy ? { lazy: true as const } : {}),
      category: bundled.category,
    }
  }

  /**
   * Resolve multiple tool names into ClientToolDefinition objects.
   * Skips names that cannot be resolved.
   */
  resolveToolDefinitions(names: string[]): ClientToolDefinition[] {
    const result: ClientToolDefinition[] = []
    for (const name of names) {
      const def = this.resolveToolDefinition(name)
      if (def) {
        result.push(def)
      }
    }
    return result
  }

  /**
   * Look up name + description for a tool.
   */
  private getToolSummary(
    name: string,
  ): { name: string; description: string } | undefined {
    const bundled = this.bundledToolMap.get(name)
    if (!bundled) return undefined
    return { name: bundled.name, description: bundled.description }
  }

  /**
   * Whether a client tool may be offered/executed in the current edit mode.
   * Tools without bundled metadata (or without declared modes) are allowed —
   * robustness over strictness for project tools the build didn't annotate.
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
  }

  /**
   * Whether this session is currently driven by the mock provider. The WS
   * handler uses this to skip the real-LLM `apiKey` precondition on `start`.
   */
  get isMocked(): boolean {
    return this.provider.name === 'mock'
  }

  init(toolNames: string[], pageContext: PageContext): void {
    // Partition into eager/lazy using bundled metadata
    this.toolNames = []
    this.lazyToolNames = []
    for (const name of toolNames) {
      const bundled = this.bundledToolMap.get(name)
      const isLazy = bundled?.lazy ?? false
      if (isLazy) {
        this.lazyToolNames.push(name)
      } else {
        this.toolNames.push(name)
      }
    }

    this.activatedLazyTools = new Set()
    this.loadedSkills = new Set()
    this.pageContext = pageContext
    // The init context IS what the LLM gets told (via the system prompt), so
    // it is the baseline future per-message states diff against.
    this.lastAnnouncedPageState = pageStateOfContext(pageContext)
    this.stateBaselineUnknown = false
  }

  start(peer: Peer, options: SessionStartOptions): void {
    if (this.isProcessing) {
      send(peer, {
        type: 'error',
        errorType: 'bad_request',
        message: 'Agent is already processing a request',
      })
      return
    }

    if (options.replaces !== undefined) {
      try {
        this.removeFrom(options.replaces)
      } catch (e) {
        send(peer, {
          type: 'error',
          errorType: 'bad_request',
          message: (e as Error).message,
        })
        return
      }
    }

    // Claim the session synchronously, before the un-awaited runAgentLoop call.
    // runAgentLoop does async work (pre-seeded results, auto-executed tools that
    // await client round-trips) before it would otherwise set this flag, leaving
    // a window in which a second `start` could pass the guard above and run a
    // concurrent loop over the same `this.messages`.
    this.isProcessing = true
    this.stopRequested = false
    this.reportedChanges = []

    this.runAgentLoop(peer, options)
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

    // What was kept of the removed requests is no longer valid.
    this.lastTools = []
    this.lastDebugPayload = null
  }

  resolveToolResult(callId: string, result: ClientToolResult): void {
    const pending = this.pendingToolCalls.get(callId)
    if (pending) {
      if (result.pageChanges) this.reportedChanges.push(result.pageChanges)
      pending.resolve(result)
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
      send(peer, { type: 'done' })
      return
    }
    if (this.stopRequested) return
    this.stopRequested = true
    this.abortController?.abort()
    // A plan that waits for its answer gets none.
    if (this.pendingPlanApproval) {
      this.pendingPlanApproval.resolve('stopped')
      this.pendingPlanApproval = null
    }
    this.stopTimer = setTimeout(() => {
      for (const pending of this.pendingToolCalls.values()) {
        pending.reject(new Error('The editor sent no result for this call.'))
      }
      this.pendingToolCalls.clear()
    }, STOP_TIMEOUT_MS)
  }

  acceptChanges(peer: Peer, authSecret: string): void {
    this.appendHarnessPrompt(`[System: Changes accepted and applied.]`)
    send(peer, { type: 'done', message: 'Changes accepted' })
    this.sendConversationState(peer, authSecret)
  }

  rejectChanges(peer: Peer, authSecret: string): void {
    this.appendHarnessPrompt(
      `[System: Changes rejected. All pending changes have been reverted. The page is back to its previous state.]`,
    )
    send(peer, { type: 'done', message: 'Changes rejected' })
    this.sendConversationState(peer, authSecret)
  }

  approvePlan(): void {
    if (this.pendingPlanApproval) {
      this.pendingPlanApproval.resolve('approved')
      this.pendingPlanApproval = null
    }
  }

  rejectPlan(): void {
    if (this.pendingPlanApproval) {
      this.pendingPlanApproval.resolve('rejected')
      this.pendingPlanApproval = null
    }
  }

  getTranscript(peer: Peer): void {
    send(peer, {
      type: 'transcript',
      transcript: this.buildTranscript(),
    })
  }

  newConversation(peer: Peer, authSecret: string): void {
    this.abortController?.abort()
    // Reject any in-flight tool calls so the agent loop doesn't hang and any
    // late tool_result the client sends for them is a no-op against the fresh
    // session (resolveToolResult silently ignores unknown callIds).
    for (const pending of this.pendingToolCalls.values()) {
      pending.reject(new Error('Cancelled'))
    }
    this.pendingToolCalls.clear()
    this.log.clear()
    this.lastTools = []
    this.lastDebugPayload = null
    this.startRequestLog('new')
    this.activatedLazyTools.clear()
    this.loadedSkills.clear()
    this.plan = null
    if (this.pendingPlanApproval) {
      this.pendingPlanApproval.resolve('stopped')
      this.pendingPlanApproval = null
    }
    // A fresh conversation has nothing to contrast a "changed" note against —
    // re-baseline on the current context so no stale note leaks into turn 1.
    if (this.pageContext) {
      this.lastAnnouncedPageState = pageStateOfContext(this.pageContext)
    }
    this.stateBaselineUnknown = false
    send(peer, { type: 'done' })
    // Send empty state so adapter clears persisted data
    this.sendConversationState(peer, authSecret)
  }

  cleanup(): void {
    this.abortController?.abort()
    for (const pending of this.pendingToolCalls.values()) {
      pending.reject(new Error('Session closed'))
    }
    this.pendingToolCalls.clear()
    if (this.pendingPlanApproval) {
      this.pendingPlanApproval.resolve('stopped')
      this.pendingPlanApproval = null
    }
    this.plan = null
    this.log.clear()
    this.toolNames = []
    this.lazyToolNames = []
    this.activatedLazyTools.clear()
    this.loadedSkills.clear()
    this.pageContext = undefined
  }

  /**
   * Build a persistence snapshot and send it to the client.
   */
  sendConversationState(peer: Peer, authSecret: string): void {
    const state = this.getConversationStateForPersistence(authSecret)
    send(peer, { type: 'conversation_state', state })
  }

  /**
   * The conversation as the client stores it: every entry as it was sent to
   * the model or received from it, so that a restored conversation goes on
   * where it stopped. One signed string, which only this server reads.
   */
  getConversationStateForPersistence(
    authSecret: string,
  ): ConversationStateSnapshot {
    return packState(
      {
        ...this.log.snapshot(),
        activatedLazyTools: Array.from(this.activatedLazyTools),
      },
      authSecret,
    )
  }

  /**
   * Restore a conversation from the string a client stored. It's only read
   * when its signature fits.
   */
  restoreConversation(
    snapshot: ConversationStateSnapshot,
    authSecret: string,
  ): {
    success: boolean
    reason?: string
  } {
    const state = unpackState(snapshot, authSecret)
    if (!state) {
      return { success: false, reason: 'Invalid state' }
    }

    const log = new ConversationLog()
    log.restore(state)
    if (validateMessages(log.messages()).length > 0) {
      return { success: false, reason: 'Invalid message structure' }
    }

    this.log = log
    this.lastTools = []
    this.startRequestLog('restored')

    // Only restore lazy tools that still exist in the current tool set
    const validLazyToolNames = new Set(this.lazyToolNames)
    this.activatedLazyTools = new Set(
      state.activatedLazyTools.filter((name) => validLazyToolNames.has(name)),
    )

    this.plan = null

    // The restored conversation may have been written under a different edit
    // mode or language: the state stores no page context. The next user
    // message must carry a full `[Editor context …]` note instead of a diff
    // so the LLM knows where the conversation resumed.
    this.stateBaselineUnknown = true

    return { success: true }
  }

  // --------------------------------------------------------------------------
  // Private methods
  // --------------------------------------------------------------------------

  /**
   * Convert the server plan to a client-facing plan (strips descriptions).
   */
  private toClientPlan(): ClientPlanState | null {
    if (!this.plan) return null
    return {
      title: this.plan.title,
      steps: this.plan.steps.map(
        (s): ClientPlanStep => ({
          label: s.label,
          status: s.status,
        }),
      ),
    }
  }

  /**
   * Build an ActivePlanContext from the current plan state,
   * or undefined if no plan step is in progress.
   */
  private getActivePlanContext(): ActivePlanContext | undefined {
    const currentStep = this.plan?.steps.find((s) => s.status === 'in_progress')
    if (!this.plan || !currentStep) return undefined
    return {
      title: this.plan.title,
      totalSteps: this.plan.steps.length,
      completedSteps: this.plan.steps.filter((s) => s.status === 'completed')
        .length,
      currentStep: {
        label: currentStep.label,
        description: currentStep.description,
      },
      remainingSteps: this.plan.steps
        .filter((s) => s.status === 'pending')
        .map((s) => s.label),
    }
  }

  /**
   * Wait for the user to approve or reject the plan.
   */
  private waitForPlanApproval(): Promise<PlanAnswer> {
    return new Promise((resolve) => {
      this.pendingPlanApproval = { resolve }
    })
  }

  private async runAgentLoop(
    peer: Peer,
    options: SessionStartOptions,
  ): Promise<void> {
    const {
      prompt,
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
      send(peer, {
        type: 'error',
        errorType: 'bad_request',
        message:
          'No tools available. Client must send init message with tools first.',
      })
      return
    }

    if (!this.pageContext) {
      this.isProcessing = false
      send(peer, {
        type: 'error',
        errorType: 'bad_request',
        message:
          'No page context available. Client must send init message with pageContext first.',
      })
      return
    }

    // Apply the volatile editor state carried by this message BEFORE anything
    // reads this.pageContext: resolveSkills below hands the full context to
    // every skill, and the per-turn system prompt (rebuilt from this.pageContext
    // each round) must reflect e.g. a readonly→editing flip from taking
    // ownership. The note announcing the change to the LLM is prepended to the
    // user message further down.
    let pageStateNote: string | null = null
    if (pageState) {
      // On the first message of a fresh conversation there is nothing to
      // contrast a "changed" note against — the system prompt (built from the
      // merged context below) is simply correct from the start.
      if (this.log.length > 0) {
        pageStateNote = formatPageStateNote(
          this.lastAnnouncedPageState,
          pageState,
          { baselineUnknown: this.stateBaselineUnknown },
        )
      }
      Object.assign(this.pageContext, {
        editMode: pageState.editMode,
        entityLanguage: pageState.entityLanguage,
        isPublished: pageState.isPublished,
        title: pageState.title,
      })
      this.lastAnnouncedPageState = pageState
      this.stateBaselineUnknown = false
    }

    // Resolve skills for this page context
    const resolvedSkills = resolveSkills(this.pageContext)

    // Auto-activate lazy tools requested by the prompt
    if (autoLoadTools?.length) {
      for (const name of autoLoadTools) {
        if (
          this.lazyToolNames.includes(name) &&
          !this.activatedLazyTools.has(name)
        ) {
          this.activatedLazyTools.add(name)
        }
      }
    }

    // Auto-load skills requested by the prompt
    const autoLoadedSkillBlocks: GenericSkillBlock[] = []
    if (autoLoadSkills?.length) {
      for (const skillName of autoLoadSkills) {
        const skill = resolvedSkills.find((s) => s.name === skillName)
        if (!skill || this.loadedSkills.has(skill.name)) continue
        this.loadedSkills.add(skill.name)
        // Auto-activate tools declared by the skill
        for (const toolName of skill.tools) {
          if (
            this.lazyToolNames.includes(toolName) &&
            !this.activatedLazyTools.has(toolName)
          ) {
            this.activatedLazyTools.add(toolName)
          }
        }
        autoLoadedSkillBlocks.push({
          type: 'skill',
          name: skill.name,
          text: `# Skill: ${skill.name}\n\n${skill.content}`,
        })
      }
    }

    // Build initial user message with context. Order: state note, selection
    // marker, prompt — both ride on user-written messages only.
    const userParts: string[] = []

    if (pageStateNote) {
      userParts.push(pageStateNote)
    }

    const selectionMarker = formatSelectionMarker(selectedBlocks)
    if (selectionMarker) {
      userParts.push(selectionMarker)
    }

    userParts.push(prompt)

    // What changed on the page since the model's last response. An entry of
    // its own before the user's message: it stays when that is replaced.
    if (options.pageChanges) {
      this.appendNote(pageChangesNote(options.pageChanges, 'between'))
    }

    const userPrompt = this.log.append({
      kind: 'prompt',
      blocks: [
        ...autoLoadedSkillBlocks,
        { type: 'text', text: userParts.join('\n\n') },
      ],
    })
    // The client names it to replace the message later (a retry, an edit).
    send(peer, { type: 'prompt_recorded', entryId: userPrompt.id })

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

    // A stop ends the request to the model, and whatever waits for it.
    const { signal } = (this.abortController = new AbortController())
    let toolCallCounter = 0
    let planRetryCount = 0
    let streamRetryCount = 0
    const MAX_STREAM_RETRIES = 1
    // What the model may write in one response: a tool call with a long input
    // (a composition's source) has to fit in it.
    const MAX_OUTPUT_TOKENS = 16384

    // Track consecutive identical tool calls to detect loops
    let lastToolCallKey = ''
    let consecutiveIdenticalCalls = 0
    const MAX_IDENTICAL_CALLS = 2

    // Track consecutive client-tool calls rejected by server-side schema
    // validation. These are hidden from the UI and retried silently; after this
    // many in a row we let the next one through so the failure surfaces.
    let consecutiveValidationFailures = 0
    const MAX_HIDDEN_VALIDATION_FAILURES = 2

    // Whether the request failed in transit: the same request may succeed.
    let failedInTransit = false

    try {
      // The tools a prompt asks for run before the model is asked.
      const skipResponse = await this.runAutoTools(
        peer,
        autoExecuteTools ?? [],
        signal,
      )
      if (signal.aborted) return
      // All of them said that the model has nothing to add.
      if (skipResponse) {
        send(peer, { type: 'done' })
        return
      }

      while (true) {
        if (signal.aborted) break

        // Send thinking indicator
        send(peer, { type: 'thinking' })

        // This response of the model, with its calls and their results.
        const round = new Round()
        // The calls of this round whose input didn't parse.
        const malformedCalls: { id: string; name: string }[] = []
        // The call whose input the model is writing.
        let openCall: string | null = null
        // Where the response reached its output limit, if it did: in the
        // input of a call to this tool, or in its text.
        let cutOff: { tool: string | null } | null = null
        let failure: unknown = null

        // Everything the LLM gets to see this turn is filtered by the CURRENT
        // edit mode — init sends the client's full capability set, and the
        // mode can change between messages (taking ownership, moving to a
        // translation). The activated set itself is never mutated by the
        // filter: a tool loaded in one mode comes back when the mode returns.
        const eligibleLazyToolNames = this.lazyToolNames.filter((name) =>
          this.toolAllowedInMode(name),
        )

        // Resolve eager tools from names
        const eagerTools = this.resolveToolDefinitions(
          this.toolNames.filter((name) => this.toolAllowedInMode(name)),
        )

        // Resolve activated lazy tools
        const activatedToolNames = eligibleLazyToolNames.filter((name) =>
          this.activatedLazyTools.has(name),
        )
        const activatedTools = this.resolveToolDefinitions(activatedToolNames)

        // Build server-side tool definitions for this turn
        const unloadedLazyToolNames = eligibleLazyToolNames.filter(
          (name) => !this.activatedLazyTools.has(name),
        )
        const unloadedLazyTools = unloadedLazyToolNames
          .map((name) => this.getToolSummary(name))
          .filter(
            (s): s is { name: string; description: string } => s !== undefined,
          )
        const defCtx: ToolDefinitionContext = {
          resolvedSkills,
          plan: this.plan,
          unloadedLazyTools,
          // Mode-filtered so load_tools' description only advertises tools
          // that are actually loadable right now. The runtime activation
          // whitelist (ServerToolContext.lazyToolNames) deliberately stays the
          // full session list.
          lazyToolNames: eligibleLazyToolNames,
        }
        const serverToolDefs = serverTools
          .map((t) => buildDefinition(t, defCtx))
          .filter((d): d is ClientToolDefinition => d !== null)

        // Combine server tools with resolved client tools
        const allTools = [...serverToolDefs, ...eagerTools, ...activatedTools]
        this.lastTools = allTools

        // Compute lazy tool summaries each turn, filtering out activated tools
        const lazyToolSummaries = unloadedLazyTools

        // Build system prompt each turn so it reflects current plan state
        const systemPrompt = buildSystemPrompt(
          this.pageContext!,
          resolvedSkills,
          lazyToolSummaries,
          this.getActivePlanContext(),
          this.loadedSkills,
        )

        const model = getDefaultModel(models)?.name ?? ''
        // Every message as it was recorded: nothing of an earlier request
        // is shortened or replaced.
        const messages = this.log.messages()

        // What this request changes of the one before it is only reported.
        const request: TranscriptRequest = {
          at: Date.now(),
          messages: messages.length,
          verdict: this.guard.check({
            model,
            systemPrompt,
            tools: allTools,
            messages,
          }),
        }
        this.requestLog.push(request)

        // Create stream using the provider
        const stream = this.provider.createStream(
          { apiKey, model },
          {
            systemPrompt,
            messages,
            tools: allTools,
            maxTokens: MAX_OUTPUT_TOKENS,
            signal,
            turn: this.log.turnCount,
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
                send(peer, {
                  type: 'text_delta',
                  content: transformText(event.text),
                })
                break

              case 'tool_use_start':
                // The editor shows the tool while the model writes its input,
                // which can take a while (a composition's source).
                openCall = event.name
                send(peer, { type: 'tool_start', tool: event.name })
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

                const callId = `tc_${toolCallCounter++}`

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

                // Server-side tool: dispatch in-process.
                const matchedServerTool = serverTools.find(
                  (t) => t.name === toolName,
                )
                if (matchedServerTool) {
                  const dispatch = await this.dispatchServerTool(
                    matchedServerTool,
                    { input, defCtx, resolvedSkills, peer },
                  )
                  round.result(toolUseId, dispatch.result)
                  if (dispatch.extraBlocks) {
                    round.attach(...dispatch.extraBlocks)
                  }
                  break
                }

                // Client-side tool: refuse calls not allowed in the current
                // edit mode. Per-turn listing keeps out-of-mode tools away
                // from the LLM, but a stale tool_use replayed from history
                // (or a hallucinated name) can still arrive. Unconditional —
                // no hidden-failure escape hatch. This gates LLM behavior
                // only, NOT authorization: the backend enforces permissions
                // on every mutation regardless of what the agent believes.
                if (!this.toolAllowedInMode(toolName)) {
                  round.result(
                    toolUseId,
                    ToolResult.error(
                      `The tool "${toolName}" is not available in the current edit mode ("${this.pageContext?.editMode}"). The Edit Mode section of the system prompt describes what is currently allowed.`,
                    ),
                  )
                  break
                }

                // Validate the arguments server-side first.
                // A malformed call is rejected silently — the error goes to
                // the LLM (and the transcript) for a retry, but no `tool_call`
                // is sent to the peer, so the UI shows nothing. If the model
                // keeps failing, fall through after a couple tries so the
                // error surfaces instead of spinning invisibly.
                const validation = this.validateClientToolInput(toolName, input)
                if (!validation.ok) {
                  this.refusedForShape++
                }
                if (
                  !validation.ok &&
                  consecutiveValidationFailures < MAX_HIDDEN_VALIDATION_FAILURES
                ) {
                  consecutiveValidationFailures++
                  round.result(toolUseId, ToolResult.error(validation.error))
                  break
                }
                consecutiveValidationFailures = 0

                round.result(
                  toolUseId,
                  await this.dispatchClientTool({
                    toolName,
                    callId,
                    input,
                    peer,
                  }),
                )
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
                const usage = createUsageTurn(event, getDefaultModel(models))
                request.stopReason = event.stop_reason
                if (usage) {
                  const { pricing: _pricing, ...tokens } = usage
                  request.usage = tokens
                  send(peer, { type: 'usage', usage })
                }
                break
              }

              case 'error':
                throw event.error
            }
          }
        } catch (streamError) {
          // A stop ends the request with an error of its own.
          if (!signal.aborted) {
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
              continue
            }
            failedInTransit = inTransit
            failure = streamError
          }
        }

        if (signal.aborted) {
          // The user stopped the response: what it did is recorded, with
          // the text that was shown. A new conversation or a closed socket
          // has no log to record it in.
          if (this.stopRequested) {
            round.stop()
            round.appendTo(this.log)
            this.recordPageChanges()
          }
          break
        }

        if (failure) {
          // What the response did before it failed is recorded too: its
          // tools ran, and the user saw its text.
          if (!round.isEmpty) {
            round.stop()
            round.appendTo(this.log)
            this.recordPageChanges()
            this.appendNote(FAILED_NOTE)
          }
          throw failure
        }

        // The response, its calls and their results: recorded in one step.
        round.appendTo(this.log)
        this.recordPageChanges()
        if (cutOff) {
          this.appendNote(cutOffNote(MAX_OUTPUT_TOKENS, cutOff.tool))
        }

        // The model goes on after its tools' results, and after a call that
        // was cut off: the note tells it what happened.
        if (round.hasResults || cutOff?.tool) {
          // Reset retry counters — the LLM is making progress
          planRetryCount = 0
          streamRetryCount = 0
          continue
        }

        // No tool calls were made. With an active plan, retry the loop — the
        // system prompt (rebuilt each iteration) includes the active plan
        // step instructions. Limit retries to prevent infinite loops.
        const hasActivePlan =
          this.plan && this.plan.steps.some((s) => s.status === 'in_progress')
        if (hasActivePlan && planRetryCount < 2) {
          planRetryCount++
          // Text in the user's place, so that the model's turn follows. The
          // system prompt (rebuilt each iteration) carries the authoritative
          // plan continuation instruction.
          this.appendHarnessPrompt('[Continue with the plan.]')
          continue
        }

        // The user reads the Swiss spelling here too.
        send(peer, {
          type: 'done',
          message: transformText(round.text) || undefined,
        })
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
        send(peer, {
          type: 'error',
          ...classified,
          ...(failedInTransit ? { retryable: true } : {}),
        })
      }
    } finally {
      if (this.stopRequested) {
        this.stopRequested = false
        // The model reads it with the user's next message.
        this.appendNote(STOPPED_NOTE)
        // The answer to the stop: the response's record is complete.
        send(peer, { type: 'done' })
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

  private waitForToolResult(callId: string): Promise<ClientToolResult> {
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

  /** Build the context object passed to a server-side tool handler. */
  private buildServerToolContext(args: {
    peer: Peer
    resolvedSkills: ResolvedSkill[]
  }): ServerToolContext {
    const { peer, resolvedSkills } = args
    return {
      send: (msg) => send(peer, msg),
      resolvedSkills,
      lazyToolNames: this.lazyToolNames,
      activatedLazyTools: this.activatedLazyTools,
      loadedSkills: this.loadedSkills,
      plan: this.plan,
      setPlan: (p) => {
        this.plan = p
      },
      toClientPlan: () => this.toClientPlan(),
      waitForPlanApproval: () => this.waitForPlanApproval(),
      planStepHasWork: this.planStepHasWork,
      markPlanStepWork: () => {
        this.planStepHasWork = true
      },
      resetPlanStepWork: () => {
        this.planStepHasWork = false
      },
    }
  }

  /**
   * Dispatch a server-side tool: reject if unavailable, coerce + validate input,
   * run the handler. Returns the call's result.
   */
  private async dispatchServerTool(
    tool: ServerSideTool,
    args: {
      input: Record<string, unknown>
      defCtx: ToolDefinitionContext
      resolvedSkills: ResolvedSkill[]
      peer: Peer
    },
  ): Promise<ServerToolResult> {
    const { input, defCtx, resolvedSkills, peer } = args

    // Reject if the tool is not available in this context (e.g. the LLM
    // hallucinated a tool that was not offered).
    if (tool.isAvailable && !tool.isAvailable(defCtx)) {
      return {
        result: ToolResult.error('This tool is not available right now.'),
      }
    }

    const handlerCtx = this.buildServerToolContext({ peer, resolvedSkills })

    let parsed: unknown
    try {
      // Coerce stringified arrays/objects before validation. LLMs sometimes
      // double-serialize parameters.
      parsed = tool.inputSchema(defCtx).parse(coerceStringifiedParams(input))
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
   */
  private validateClientToolInput(
    toolName: string,
    input: Record<string, unknown>,
  ): { ok: true } | { ok: false; error: string } {
    const bundled = this.bundledToolMap.get(toolName)
    if (!bundled) return { ok: true }
    const parsed = bundled.paramsSchema.safeParse(
      coerceStringifiedParams(input),
    )
    if (parsed.success) return { ok: true }
    return {
      ok: false,
      error: `Invalid input: ${z.prettifyError(parsed.error)}`,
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
  }): Promise<ToolResult> {
    const { toolName, callId, input, peer } = args

    send(peer, {
      type: 'tool_call',
      callId,
      tool: toolName,
      params: input,
    })

    try {
      const clientResult = await this.waitForToolResult(callId)

      if (clientResult.error) {
        return ToolResult.error(clientResult.error)
      }

      // Client-side tool completed successfully — counts as real work.
      this.planStepHasWork = true

      return ToolResult.fromClientResult(clientResult.result)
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

    for (const [i, autoTool] of autoTools.entries()) {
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

      const callId = `auto_${i}`
      send(peer, {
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
          result = ToolResult.fromClientResult(clientResult.result)
        }
      } catch (error) {
        // A new conversation or a closed socket: there's no log to record
        // the call in.
        if (signal.aborted && !this.stopRequested) return false
        allSkip = false
        result = ToolResult.error((error as Error).message)
      }
      this.log.appendHarnessCall(autoTool.toolName, autoTool.params, result)
      this.recordPageChanges()
    }

    return allSkip
  }

  /**
   * A new or a restored conversation: its first request has nothing before
   * it, and the log of the requests starts again.
   */
  private startRequestLog(reason: 'new' | 'restored'): void {
    this.guard.reset(reason)
    this.requestLog = []
    this.refusedForShape = 0
  }

  private buildTranscript(): Transcript {
    // Build system prompt entries
    const system = this.pageContext
      ? buildSystemPromptEntries(
          this.pageContext,
          resolveSkills(this.pageContext),
          // Same mode filter as the live prompt build, so the transcript
          // preview shows what the LLM would actually be offered.
          this.lazyToolNames
            .filter((name) => this.toolAllowedInMode(name))
            .map((name) => this.getToolSummary(name))
            .filter(
              (s): s is { name: string; description: string } =>
                s !== undefined,
            ),
          this.getActivePlanContext(),
          this.loadedSkills,
        )
      : []

    // Every entry as the model gets it. Two user entries in a row are sent
    // as one message.
    const messages = this.log.entries.map(
      (entry): TranscriptMessage => ({
        type: entry.kind === 'response' ? 'agent' : 'user',
        seen: entry.blocks,
        ...(entry.harness ? { harness: true } : {}),
      }),
    )

    // Map last tools to transcript format
    const tools = this.lastTools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.input_schema,
    }))

    return {
      system,
      messages,
      tools,
      requests: this.requestLog,
      refusedForShape: this.refusedForShape,
      ...(this.lastDebugPayload ? { lastRequest: this.lastDebugPayload } : {}),
    }
  }
}
