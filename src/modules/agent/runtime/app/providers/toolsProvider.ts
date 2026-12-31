import { ref, shallowRef, readonly, type Ref } from '#imports'
import type {
  AppliedMutation,
  ImageAttachment,
  McpToolContext,
  McpToolDefinition,
  MutationAction,
  ToolError,
  ToolImage,
  ToolOutcome,
} from '#blokkli/agent/app/types'
import { MAX_RESULT_IMAGES } from '#blokkli/agent/shared/types'
import type { ImageUpload, PageContext } from '#blokkli/agent/shared/types'
import type { BlokkliApp } from '#blokkli/editor/types/app'
import type { FullBlokkliAdapter } from '#blokkli/editor/adapter'
import {
  createToolMap,
  executeTool,
  getToolCategory,
  getToolDefinition,
  getToolInfoForServer,
  isMutationAction,
  isQueryResult,
  isToolError,
  asRecord,
  splitMeta,
} from '#blokkli/agent/app/helpers'
import {
  buildMutationResult,
  formatMutationFailure,
} from '#blokkli/agent/app/helpers/mutationResult'
import { mcpTools } from '#blokkli-build/agent-client'
import type { AgentToolName, AgentToolMap } from '#blokkli-build/agent-client'
import { itemEntityType } from '#blokkli-build/config'
import { generateId } from '#blokkli/agent/app/helpers/id'
import type { PageChangesTracker } from '#blokkli/agent/app/helpers/pageChanges'
import type { SocketProvider } from './socketProvider'
import type { ConversationProvider } from './conversationProvider'
import type { ImagesProvider } from './imagesProvider'

export type PendingMutationState = {
  action: MutationAction
  /** The user's answer, or that they stopped the response before giving one. */
  resolve: (answer: 'approved' | 'rejected' | 'stopped') => void
}

/**
 * What the agent gets as the result of a call that the user's stop ended
 * before it ran or before the user answered it.
 */
const STOPPED_BEFORE_RUN =
  "The user stopped your response before this call ran. It wasn't made."
const STOPPED_BEFORE_ANSWER =
  'The user stopped your response before they answered.'
/**
 * What the agent gets when an image of a result can't be made: the result's
 * text refers to its images, so it isn't sent without them.
 */
const IMAGES_NOT_MADE =
  "The tool's images couldn't be made, so its result isn't shown. Go on without them."

export type PendingToolCall = {
  toolName: string
  params: Record<string, unknown>
}

export type ToolsProvider = {
  pendingMutation: Ref<PendingMutationState | null>
  pendingToolCall: Ref<PendingToolCall | null>
  autoApprove: Ref<boolean>
  pageContext: Readonly<Ref<PageContext | null>>

  init: () => Promise<{ toolNames: string[] }>
  setPageContext: (ctx: PageContext) => void
  /** The context that tools and their components get. */
  createToolContext: () => McpToolContext
  dispatch: (
    callId: string,
    tool: string,
    params: Record<string, unknown>,
  ) => Promise<void>
  /** A client tool's label while it runs; null for the server's tools. */
  getToolLabel: (tool: string) => string | null
  runForPrompt: <T extends AgentToolName>(
    toolName: T,
    params: AgentToolMap[T]['params'],
  ) => Promise<{
    toolName: T
    params: AgentToolMap[T]['params']
    result: AgentToolMap[T]['result']
    label: string
  }>
  approve: () => void
  reject: () => void
  setAutoApprove: (value: boolean) => void
  onComponentDone: (result: unknown) => void
  /**
   * Ends what waits for the user (an approval, a tool's component). The
   * call it belongs to then returns its result, like every call: that the
   * user stopped the response.
   */
  cancelPending: () => void
  /**
   * The user stops the response: `cancelPending`, but a change that is being
   * saved can't be taken back. Its call returns what came of it.
   */
  stop: () => Promise<void>
  /**
   * Answers a call that arrives after the user stopped the response: it
   * doesn't run, and the agent is told so.
   */
  refuse: (callId: string) => void
}

export default function toolsProvider({
  app,
  adapter,
  socket,
  conversation,
  images,
  pageChanges,
}: {
  app: BlokkliApp
  adapter: FullBlokkliAdapter<any>
  socket: SocketProvider
  conversation: ConversationProvider
  images: ImagesProvider
  pageChanges: PageChangesTracker
}): ToolsProvider {
  const { $t, state } = app

  const pendingMutation = ref<PendingMutationState | null>(null)
  const pendingToolCall = ref<PendingToolCall | null>(null)
  const autoApprove = ref(false)
  const pageContext = shallowRef<PageContext | null>(null)

  let toolMap: Record<string, McpToolDefinition> = {}
  let pendingToolCallResolve: ((result: unknown) => void) | null = null
  /** The change of a tool that is being saved. Never rejects. */
  let saving: Promise<unknown> | null = null

  /** Saves a change of a tool. A request that fails is a result, too. */
  async function save(
    callback: Parameters<McpToolContext['applyMutation']>[0],
    isOwn: boolean,
  ): Promise<AppliedMutation | undefined> {
    const apply = () => state.applyMutationSilently(callback)
    try {
      return await (isOwn ? pageChanges.own(apply) : apply())
    } catch (error) {
      console.error(error)
      return {
        success: false,
        state: null,
        requestFailed: error instanceof Error ? error.message : String(error),
      }
    }
  }

  /**
   * @param isGone - Whether the conversation that made the call is gone. A
   *   change that is saved then isn't the current conversation's own.
   */
  function createToolContext(isGone?: () => boolean): McpToolContext {
    return {
      app,
      itemEntityType,
      adapter,
      pageContext: pageContext.value,
      reportUsage: conversation.pushUsage,
      recordStream: conversation.pushStream,
      applyMutation: async (callback) => {
        const saved = save(callback, !isGone?.())
        saving = saved
        const response = await saved
        if (saving === saved) saving = null
        return response
      },
    }
  }

  async function init(): Promise<{ toolNames: string[] }> {
    toolMap = createToolMap(mcpTools)
    const toolNames = await getToolInfoForServer(mcpTools, app, adapter)
    return { toolNames }
  }

  function setPageContext(ctx: PageContext): void {
    pageContext.value = ctx
  }

  function waitForToolComponent(
    toolName: string,
    params: Record<string, unknown>,
  ): Promise<unknown> {
    return new Promise((resolve) => {
      pendingToolCall.value = { toolName, params }
      pendingToolCallResolve = resolve
    })
  }

  function waitForApproval(
    action: MutationAction,
  ): Promise<'approved' | 'rejected' | 'stopped'> {
    return new Promise((resolve) => {
      pendingMutation.value = { action, resolve }
    })
  }

  /** A tool's own error as the call's outcome, with whether it's a denial. */
  function refusal(error: ToolError): ToolOutcome {
    return {
      ok: false,
      error: error.error,
      ...(error.denied ? { denied: true as const } : {}),
    }
  }

  /** Component-rendering tool: prepare params, await the component, split meta. */
  async function executeComponentTool(
    toolDef: McpToolDefinition,
    ctx: McpToolContext,
    params: Record<string, unknown>,
    setLabel?: (label: string) => void,
  ): Promise<ToolOutcome> {
    const preparedParams = await executeTool(toolMap, toolDef.name, ctx, params)

    if (isToolError(preparedParams)) {
      return refusal(preparedParams)
    }

    const raw = await waitForToolComponent(
      toolDef.name,
      preparedParams as Record<string, unknown>,
    )
    const { payload, meta } = splitMeta(raw)

    // A component ends with an error when the backend rejected what it
    // applied: reported to the agent as for a mutation tool.
    if (isToolError(payload)) {
      return { ok: false, error: payload.error }
    }

    const payloadObj = asRecord(payload)
    if (setLabel && payloadObj && typeof payloadObj.label === 'string') {
      setLabel(payloadObj.label)
    }

    return { ok: true, result: payload, meta }
  }

  /**
   * Read-only query tool: surface the label and scroll to the blocks it read.
   *
   * Deliberately does NOT touch the selection. `select` replaces the selection
   * wholesale, so a query tool inspecting a subset of what the user selected
   * would silently discard the rest — and the agent would then read its own
   * footprint back via `get_selected_paragraphs` instead of the user's intent.
   * The selection is an input to the turn, not something reading may rewrite.
   */
  function executeQueryTool(
    result: unknown,
    setLabel?: (label: string) => void,
  ): ToolOutcome {
    if (isQueryResult(result)) {
      if (setLabel) setLabel(result.label)
      const uuid = result.affectedUuids?.[0]
      if (uuid) {
        // So that the user can spot what the agent reads: nothing scrolls
        // when some of it is in view. As with every scroll of the agent's.
        app.eventBus.emit('scrollIntoView', { uuid, inView: 'some' })
      }
      return {
        ok: true,
        result: result.result,
        meta: {},
        ...(result.images?.length ? { images: result.images } : {}),
      }
    }
    return { ok: true, result, meta: {} }
  }

  /** Mutation tool: apply (with optional approval), then build the result payload. */
  async function executeMutationTool(
    result: unknown,
    toolDef: McpToolDefinition,
    ctx: McpToolContext,
    setLabel?: (label: string) => void,
  ): Promise<ToolOutcome> {
    if (!isMutationAction(result)) {
      return { ok: false, error: 'Invalid mutation tool result' }
    }

    const action = result
    if (setLabel) setLabel(action.label)

    // Apply the mutation directly (without mutateWithLoadingState's error
    // toast) so we can inspect the raw response. A rejected mutation is
    // reported back to the agent as a tool error carrying the backend
    // violations — the conversation UI already shows the failure, so a global
    // editor toast would be redundant.
    async function applyMutation(): Promise<ToolOutcome> {
      const uuidsBefore = state.getAllUuids()
      const response = await ctx.applyMutation(() => action.apply(adapter))

      if (!response || !response.success) {
        return { ok: false, error: formatMutationFailure(response) }
      }

      const newUuids = state
        .getAllUuids()
        .filter((uuid) => !uuidsBefore.includes(uuid))
      // Before the selection scrolls into view: what a tool adds to its
      // result may show the page without the artboard for a moment.
      const result = await buildMutationResult(
        action,
        newUuids,
        app,
        itemEntityType,
      )
      const selectUuids = newUuids.length
        ? newUuids
        : action.affectedUuids || []
      if (selectUuids.length) {
        app.eventBus.emit('select', selectUuids)
        // So that the user can spot what the agent changed: nothing scrolls
        // when some of it is in view.
        app.eventBus.emit('scrollSelectionIntoView', { inView: 'some' })
      }
      return { ok: true, result, meta: {} }
    }

    if (autoApprove.value || !toolDef.requiresApproval) {
      return applyMutation()
    }

    const answer = await waitForApproval(action)
    if (answer === 'approved') {
      return applyMutation()
    }

    if (action.revert) action.revert()
    if (answer === 'stopped') {
      return {
        ok: false,
        error: `${STOPPED_BEFORE_ANSWER} The change wasn't made.`,
      }
    }
    return { ok: true, result: { success: false, rejected: true }, meta: {} }
  }

  async function executeLocally(
    toolName: string,
    params: Record<string, unknown>,
    isGone: () => boolean,
    setLabel?: (label: string) => void,
  ): Promise<ToolOutcome> {
    const ctx = createToolContext(isGone)
    const toolDef = getToolDefinition(toolMap, toolName)

    if (toolDef.component) {
      return executeComponentTool(toolDef, ctx, params, setLabel)
    }

    const category = getToolCategory(toolMap, toolName)
    const result = await executeTool(toolMap, toolName, ctx, params)

    if (isToolError(result)) return refusal(result)

    if (category === 'query') {
      return executeQueryTool(result, setLabel)
    }

    return executeMutationTool(result, toolDef, ctx, setLabel)
  }

  function getToolLabel(tool: string): string | null {
    return toolMap[tool]?.label($t) ?? null
  }

  /**
   * The images of a result as the conversation names them, their bytes with
   * the images provider. None where the agent takes no images. Null when one
   * of them can't be made.
   */
  async function attachImages(
    sources: ToolImage[],
  ): Promise<ImageAttachment[] | null> {
    if (!images.isAvailable) return []
    const attached = await Promise.all(
      sources
        .slice(0, MAX_RESULT_IMAGES)
        .map(({ source, name }) => images.attach(source, name)),
    )
    return attached.every((image) => image !== null) ? attached : null
  }

  async function dispatch(
    callId: string,
    tool: string,
    params: Record<string, unknown>,
  ): Promise<void> {
    // The server waits for the answer to a call without a limit, so a call
    // that can't begin is answered too: a tool this editor doesn't have (the
    // server sends none), or one whose label throws.
    let toolDef: McpToolDefinition
    let initialLabel: string
    try {
      toolDef = getToolDefinition(toolMap, tool)
      initialLabel = toolDef.label($t)
    } catch (error) {
      socket.send({
        type: 'tool_result',
        callId,
        result: null,
        error: (error as Error).message,
      })
      return
    }
    const toolId = generateId()
    const timestamp = Date.now()

    let currentLabel = initialLabel

    conversation.setActive({
      type: 'tool',
      id: toolId,
      callId,
      tool,
      label: initialLabel,
      status: 'active',
      timestamp,
    })

    function finishItem(
      status: 'success' | 'error',
      pictures: ImageAttachment[] = [],
    ) {
      conversation.pushTool({
        type: 'tool',
        id: toolId,
        callId,
        tool,
        label: currentLabel,
        status,
        timestamp,
        ...(pictures.length ? { images: pictures } : {}),
      })
      conversation.setActive(null)
    }

    // The conversation that made the call. If the panel shows another one
    // when the tool ends (the user began a new one, a stored one was
    // restored), the call ends without a trace: its row, its result and its
    // place in the page's changes belong to a conversation that is gone.
    const made = conversation.generation()
    const isGone = () => conversation.generation() !== made

    try {
      const outcome = await executeLocally(tool, params, isGone, (label) => {
        currentLabel = label
        const active = conversation.activeItem.value
        if (active?.type === 'tool' && active.callId === callId) {
          conversation.setActive({ ...active, label })
        }
      })
      if (isGone()) return

      if (!outcome.ok) {
        finishItem('error')
        socket.send({
          type: 'tool_result',
          callId,
          result: null,
          error: outcome.error,
          ...(outcome.denied ? { denied: true } : {}),
          pageChanges: pageChanges.take(),
        })
        return
      }

      // The images of the result, while the tool's row still says that it
      // works: encoding them takes a moment. A result without any is sent
      // at once.
      let pictures: ImageAttachment[] = []
      let uploads: ImageUpload[] = []
      if (outcome.images?.length) {
        const attached = await attachImages(outcome.images)
        if (isGone()) return
        if (!attached) throw new Error(IMAGES_NOT_MADE)
        pictures = attached
        // Kept where the conversation is, as a message's images are: a
        // restore asks for them again.
        const conversationId = conversation.activeConversationId.value
        if (pictures.length && conversationId && adapter.agentConversations) {
          images.keep(conversationId, pictures)
        }
        uploads = await images.uploads(pictures)
        if (isGone()) return
      }

      finishItem('success', pictures)

      if (toolDef.buildDetails) {
        try {
          const detailsSource = outcome.meta.details ?? outcome.result
          const details = toolDef.buildDetails(detailsSource)
          if (details != null) {
            conversation.setToolDetail(callId, details)
          }
        } catch {
          // buildDetails is user code — its failures must not break dispatch.
        }
      }

      // Their bytes go ahead of the result that names them.
      for (const image of uploads) socket.send({ type: 'image', image })
      socket.send({
        type: 'tool_result',
        callId,
        result: outcome.result,
        skipLlmResponse: outcome.meta.skipLlmResponse,
        // What the user changed until now: before the call, and while it ran
        // (a text was written, a question waited for its answer).
        pageChanges: pageChanges.take(),
        ...(pictures.length
          ? {
              images: pictures.map(({ id, width, height }) => ({
                id,
                width,
                height,
              })),
            }
          : {}),
      })
    } catch (error) {
      if (isGone()) return
      finishItem('error')
      socket.send({
        type: 'tool_result',
        callId,
        result: null,
        error: (error as Error).message,
        pageChanges: pageChanges.take(),
      })
    }
  }

  async function runForPrompt<T extends AgentToolName>(
    toolName: T,
    params: AgentToolMap[T]['params'],
  ) {
    const ctx = createToolContext()

    // The tool map may not be populated yet if preExecute runs before the
    // WebSocket has connected.
    if (!Object.keys(toolMap).length) {
      toolMap = createToolMap(mcpTools)
    }

    const toolDef = getToolDefinition(toolMap, toolName)
    const rawResult = await executeTool(toolMap, toolName, ctx, params)
    const label = isQueryResult(rawResult) ? rawResult.label : toolDef.label($t)
    const result = isQueryResult(rawResult)
      ? (rawResult.result as AgentToolMap[T]['result'])
      : (rawResult as AgentToolMap[T]['result'])
    return { toolName, params, result, label }
  }

  function approve(): void {
    if (pendingMutation.value) {
      pendingMutation.value.resolve('approved')
      pendingMutation.value = null
    }
  }

  function reject(): void {
    if (pendingMutation.value) {
      pendingMutation.value.resolve('rejected')
      pendingMutation.value = null
    }
  }

  function setAutoApprove(value: boolean): void {
    autoApprove.value = value
    if (value) approve()
  }

  function onComponentDone(result: unknown): void {
    if (pendingToolCallResolve) {
      pendingToolCallResolve(result)
      pendingToolCallResolve = null
    }
    pendingToolCall.value = null
  }

  function cancelPending(): void {
    if (pendingMutation.value) {
      // The call reverts its preview and returns that the user stopped.
      pendingMutation.value.resolve('stopped')
      pendingMutation.value = null
    }
    if (pendingToolCallResolve) {
      pendingToolCallResolve({ error: STOPPED_BEFORE_ANSWER })
      pendingToolCallResolve = null
    }
    pendingToolCall.value = null
  }

  async function stop(): Promise<void> {
    const waiting = pendingToolCallResolve
    while (saving) {
      await saving
      // The component ends the call with what came of the change.
      await new Promise((resolve) => setTimeout(resolve))
    }
    // Unless it did, and another call waits by now.
    if (pendingToolCallResolve === waiting) cancelPending()
  }

  function refuse(callId: string): void {
    socket.send({
      type: 'tool_result',
      callId,
      result: null,
      error: STOPPED_BEFORE_RUN,
    })
  }

  return {
    pendingMutation,
    pendingToolCall,
    autoApprove,
    pageContext: readonly(pageContext) as Readonly<Ref<PageContext | null>>,

    init,
    setPageContext,
    createToolContext,
    dispatch,
    getToolLabel,
    runForPrompt,
    approve,
    reject,
    setAutoApprove,
    onComponentDone,
    cancelPending,
    stop,
    refuse,
  }
}
