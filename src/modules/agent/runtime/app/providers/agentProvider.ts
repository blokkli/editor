import { ref, watch, type Ref } from '#imports'
import type {
  Attachment,
  PreSeededToolResult,
  AutoExecuteTool,
  UserConversationItem,
} from '#blokkli/agent/app/types'
import type {
  ServerMessage,
  PageContext,
  RestoreRefusal,
  RoutingResponse,
  SelectedBlock,
} from '#blokkli/agent/shared/types'
import type { BlokkliApp } from '#blokkli/editor/types/app'
import { emitMessage } from '#blokkli/editor/events'
import type { FullBlokkliAdapter } from '#blokkli/editor/adapter'
import { enableMock, mcpTools, routeRoute } from '#blokkli-build/agent-client'
import { buildPageContext } from '#blokkli/agent/app/helpers/buildPageContext'
import { snapshotSelectedBlocks } from '#blokkli/agent/app/helpers/snapshotSelectedBlocks'
import { snapshotPageState } from '#blokkli/agent/app/helpers/snapshotPageState'
import { filterToolNamesByEditMode } from '#blokkli/agent/app/helpers'
import {
  readMockRouting,
  readMockScript,
  restoresConversation,
} from '#blokkli/agent/app/helpers/mockScript'
import { isHistorySnapshotReachable } from '#blokkli/agent/app/helpers/historySignature'
import {
  lostMessages,
  messageToReturn,
} from '#blokkli/agent/app/helpers/lostMessage'
import type { PageChangesTracker } from '#blokkli/agent/app/helpers/pageChanges'
import type { SocketProvider } from './socketProvider'
import type {
  ConversationProvider,
  ParsedConversation,
} from './conversationProvider'
import type { PlanProvider } from './planProvider'
import type { ToolsProvider } from './toolsProvider'

export type SendPromptOptions = {
  prompt: string
  displayPrompt?: string
  selectedBlocks?: SelectedBlock[]
  attachments?: Attachment[]
  autoLoadTools?: string[]
  autoLoadSkills?: string[]
  preSeededResults?: PreSeededToolResult[]
  autoExecuteTools?: AutoExecuteTool[]
  /**
   * The message this one replaces (a retry or an edit), by the id the
   * server recorded it under: the server removes it and what followed it.
   */
  replaces?: string
  /**
   * Id of the prompt definition that triggered this send, if any. Stored on
   * the user message so retry can re-run `preExecute` against current
   * (post-rollback) page state.
   */
  promptId?: string
}

type PendingInit = {
  toolNames: string[]
  pageContext: PageContext
}

/** A conversation as the adapter has it stored. */
type StoredConversation = { uuid: string; parsed: ParsedConversation }

/**
 * A stored conversation that the server is asked for: the one the panel
 * opens with (`open`), one the user picks from the list (`switch`), or the
 * one the panel shows, after the connection closed (`reconnect`).
 */
type PendingRestore = StoredConversation & {
  origin: 'open' | 'switch' | 'reconnect'
}

export type AgentOrchestrator = {
  /**
   * The agent takes messages: the connection has its session on the server,
   * and the panel and the server hold the same conversation. Not while a
   * stored conversation is asked for.
   */
  isReady: Ref<boolean>
  /** The panel has what it opens with: it's shown from then on. */
  hasBeenReady: Ref<boolean>
  isProcessing: Ref<boolean>
  isThinking: Ref<boolean>
  /** What the agent is doing while it thinks: a tool whose call it writes. */
  thinkingLabel: Ref<string | null>
  /**
   * What the user is writing in the panel's input, and what they attached
   * to it. Here, so that a message which a closed connection lost can be
   * given back.
   */
  draft: Ref<string>
  draftAttachments: Ref<Attachment[]>

  connect: () => void
  disconnect: () => void

  sendPrompt: (options: SendPromptOptions) => void
  retry: (targetItemId?: string) => void
  rollbackAndSend: (targetItemId: string, newPrompt?: string) => void
  cancel: () => void
  newConversation: () => void
  getTranscript: () => void

  switchConversation: (id: string) => Promise<void>
  deleteConversation: (id: string) => Promise<void>
  refreshConversationList: () => Promise<void>
}

/**
 * Build the replayable send context stored on the user message — the data
 * retry/edit needs to re-run a prompt byte-for-byte (preExecute can read
 * arbitrary editor state, so this cannot be re-derived later). Returns
 * `undefined` when there's nothing worth storing.
 */
function buildSendContext(options: SendPromptOptions) {
  const {
    prompt,
    displayPrompt,
    selectedBlocks,
    autoLoadTools,
    autoLoadSkills,
    preSeededResults,
    autoExecuteTools,
    promptId,
  } = options

  const hasData =
    !!promptId ||
    (displayPrompt !== undefined && displayPrompt !== prompt) ||
    !!selectedBlocks?.length ||
    !!autoLoadTools?.length ||
    !!autoLoadSkills?.length ||
    !!preSeededResults?.length ||
    !!autoExecuteTools?.length
  if (!hasData) return undefined

  return {
    promptId,
    serverPrompt:
      displayPrompt !== undefined && displayPrompt !== prompt
        ? prompt
        : undefined,
    selectedBlocks: selectedBlocks?.length ? [...selectedBlocks] : undefined,
    autoLoadTools: autoLoadTools?.length ? [...autoLoadTools] : undefined,
    autoLoadSkills: autoLoadSkills?.length ? [...autoLoadSkills] : undefined,
    preSeededResults: preSeededResults?.length ? preSeededResults : undefined,
    autoExecuteTools: autoExecuteTools?.length ? autoExecuteTools : undefined,
  }
}

/**
 * Ask the routing endpoint which skills/tools to preload for the first message.
 * Swallows failures (returns empty) so a routing outage never blocks the prompt.
 *
 * Routing calls the model with the server's key, so it needs a fresh token
 * from the adapter, like the WebSocket. Without one, there's no routing.
 *
 * When `enableMock` is on and a mock script is active, we forward its routing
 * entry (or an empty one) in the body so the server can short-circuit and
 * return it without touching the configured LLM. The full HTTP round-trip
 * still happens — that's the point — but the route handler skips its
 * `preprocessPrompt` call.
 */
async function fetchRouting(
  adapter: FullBlokkliAdapter<any>,
  prompt: string,
  toolNames: string[],
  pageContext: PageContext,
): Promise<RoutingResponse> {
  const empty = { tools: [], skills: [], language: null, usage: null }
  try {
    const authToken = await adapter.getAuthToken?.('agent')
    if (!authToken) {
      return empty
    }
    const mockRouting = enableMock ? readMockRouting() : undefined
    const response = await fetch(routeRoute, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        authToken,
        prompt,
        toolNames,
        pageContext,
        mockRouting,
      }),
    })
    if (!response.ok) {
      return empty
    }
    return (await response.json()) as RoutingResponse
  } catch {
    // Routing failed — proceed without preloaded skills/tools.
    return empty
  }
}

export default function agentProvider({
  app,
  adapter,
  agentName,
  socket,
  conversation,
  plan,
  tools,
  pageChanges,
}: {
  app: BlokkliApp
  adapter: FullBlokkliAdapter<any>
  agentName: string
  socket: SocketProvider
  conversation: ConversationProvider
  plan: PlanProvider
  tools: ToolsProvider
  pageChanges: PageChangesTracker
}): AgentOrchestrator {
  const { ui } = app

  const isReady = ref(false)
  const hasBeenReady = ref(false)
  const isProcessing = ref(false)
  const isThinking = ref(false)
  const thinkingLabel = ref<string | null>(null)
  const draft = ref('')
  const draftAttachments = ref<Attachment[]>([])

  let pendingPrompt: SendPromptOptions | null = null
  let pendingInit: PendingInit | null = null
  let sentToolNames: string[] = []
  /** The item of the user's message that the agent is working on. */
  let inFlight: string | null = null
  /**
   * The item of the message that the agent was working on when the
   * connection closed. Kept over attempts to connect that fail, until the
   * connection that is back has settled what the panel shows.
   */
  let interrupted: string | null = null
  /**
   * The user stopped the response, and the server hasn't confirmed it yet
   * (`done`): it records first what the response did, which can wait for a
   * tool that still runs.
   */
  let isStopping = false
  /**
   * How many "new conversation" messages the server hasn't answered yet.
   * Until it has, what arrives is the earlier conversation's: sent before
   * the server knew of the new one.
   */
  let unansweredStarts = 0
  /** The server has this connection's session: `init` was sent. */
  let isInitialised = false
  /**
   * The stored conversation that the server is asked for. The panel shows
   * it once the server has accepted it, and stays as it is otherwise.
   */
  let pendingRestore: PendingRestore | null = null
  /**
   * Counts what ends a restore that is under way: the connection's close,
   * and a panel that the user cleared. A restore that finds another count
   * when its conversation is loaded goes no further.
   */
  let restoreTicket = 0

  // Mirror processing state into the editor's transform-blocking flag so
  // editing is disabled while the agent is busy.
  watch(isProcessing, (processing) => {
    ui.setTransform(processing ? agentName : null)
  })

  function resetActivityFlags(): void {
    isProcessing.value = false
    isThinking.value = false
    thinkingLabel.value = null
    inFlight = null
    isStopping = false
  }

  // Cleanup applied on both intentional disconnect and unexpected close.
  function teardown(): void {
    isReady.value = false
    isInitialised = false
    // The next connection's session knows of no earlier conversation, and
    // answers no question of this one.
    unansweredStarts = 0
    restoreTicket++
    pendingRestore = null
    if (inFlight) interrupted = inFlight
    resetActivityFlags()
    ui.setTransform(null)
    tools.cancelPending()
  }

  function connect(): void {
    socket.connect()
  }

  function disconnect(): void {
    socket.disconnect()
    teardown()
  }

  // --------------------------------------------------------------------------
  // Connection bootstrap
  // --------------------------------------------------------------------------

  async function onSocketOpen(): Promise<void> {
    const { toolNames } = await tools.init()
    sentToolNames = toolNames

    let contentSearchTabs: PageContext['contentSearchTabs']
    if (adapter.getContentSearchTabs) {
      try {
        contentSearchTabs = await adapter.getContentSearchTabs()
      } catch (e) {
        console.warn('[blokkli agent] Failed to fetch content search tabs:', e)
      }
    }

    if (adapter.getAuthToken) {
      try {
        const authToken = await adapter.getAuthToken('agent')
        if (!authToken) {
          conversation.pushError({ errorType: 'unauthorized' })
          disconnect()
          return
        }
        // Build pageContext before sending authenticate so pendingInit is
        // ready when the 'authenticated' response arrives.
        const pageContext = await buildPageContext(app, contentSearchTabs)
        tools.setPageContext(pageContext)
        pendingInit = { toolNames, pageContext }
        socket.send({ type: 'authenticate', authToken })
        return
      } catch (e) {
        console.error('Failed to obtain agent auth token:', e)
      }
    }

    const pageContext = await buildPageContext(app, contentSearchTabs)
    tools.setPageContext(pageContext)
    sendInit(toolNames, pageContext)
  }

  async function sendInit(
    toolNames: string[],
    pageContext: PageContext,
  ): Promise<void> {
    socket.send({
      type: 'init',
      toolNames,
      pageContext,
      mockScript: enableMock ? readMockScript() : undefined,
    })
    isInitialised = true

    // The connection is back: the server's session is a new one.
    if (hasBeenReady.value) {
      await resume()
      return
    }

    // Skip auto-restore if a prompt is already queued — the panel was just
    // opened from a dropdown action and should start fresh. Also skip when
    // the session is mock-driven, unless its script asks for the restore:
    // tests want a deterministic empty history (the mock provider's turn is
    // the number of responses in the conversation), and the adapter's
    // `loadLatest` keys conversations by entity UUID, so multiple parallel
    // mock tests against the same page would otherwise restore each other's
    // state.
    const restores = !enableMock || restoresConversation()
    if (adapter.agentConversations && !pendingPrompt && restores) {
      await restoreStored('open', conversation.loadLatestFromAdapter)
      return
    }

    becomeReady()
  }

  /**
   * The panel and the server hold the same conversation: the agent takes
   * messages, and a prompt that waited for it is sent.
   */
  function becomeReady(): void {
    isReady.value = true
    hasBeenReady.value = true
    if (pendingPrompt) {
      const queued = pendingPrompt
      pendingPrompt = null
      sendPrompt(queued)
    }
  }

  // --------------------------------------------------------------------------
  // Stored conversations
  // --------------------------------------------------------------------------

  /**
   * Asks the server for a stored conversation. The agent isn't ready until
   * the server has answered: the panel shows the conversation when the
   * server has it, so the two never hold different ones.
   */
  async function restoreStored(
    origin: PendingRestore['origin'],
    load: () => Promise<StoredConversation | null>,
  ): Promise<void> {
    const ticket = ++restoreTicket
    isReady.value = false
    const stored = await load()
    // The connection closed, or the user cleared the panel: neither waits
    // for this conversation any more.
    if (ticket !== restoreTicket) return

    if (!stored) {
      // Nothing is stored, or it couldn't be loaded.
      if (origin === 'reconnect') {
        startOver()
      } else if (origin === 'switch') {
        // The user asked for the one they picked.
        tellNotOpened()
      }
      becomeReady()
      return
    }

    pendingRestore = { ...stored, origin }
    socket.send({
      type: 'restore_conversation',
      state: stored.parsed.serverState,
    })
  }

  /** The server has the stored conversation: the panel shows it. */
  function restoreAccepted(): void {
    const restore = pendingRestore
    if (!restore) return
    pendingRestore = null
    // What the panel showed and the stored conversation doesn't have.
    const lost =
      restore.origin === 'reconnect'
        ? lostMessages(conversation.items.value, restore.parsed.conversation)
        : []
    conversation.applyRestoredData(restore.parsed)
    conversation.activeConversationId.value = restore.uuid
    if (restore.origin === 'switch') {
      conversation.showConversationList.value = false
    }
    if (lost.length) {
      conversation.pushNotice('connection_lost')
      giveBack(messageToReturn(lost, interrupted))
    }
    interrupted = null
    becomeReady()
  }

  /**
   * The server keeps the conversation it has, and so does the panel. A
   * stored conversation that can never be read again is deleted; one that
   * may be read later (with another secret, by a newer server) is kept.
   */
  function restoreRefused(reason: RestoreRefusal | null): void {
    const restore = pendingRestore
    if (!restore) return
    pendingRestore = null
    if (reason === 'unreadable') {
      conversation
        .deleteFromAdapter(restore.uuid)
        .then(conversation.refreshList)
    }
    if (restore.origin === 'reconnect') {
      startOver()
    } else if (reason === 'unreadable') {
      emitMessage(
        app.$t(
          'aiAgentConversationRemoved',
          'This conversation can no longer be opened and was removed.',
        ),
        'error',
      )
    } else {
      tellNotOpened()
    }
    becomeReady()
  }

  // --------------------------------------------------------------------------
  // After a closed connection
  // --------------------------------------------------------------------------

  /**
   * The connection is back, with a new session on the server: it gets the
   * conversation that the panel shows, as it was last stored. What the
   * panel showed beyond that is lost with the connection.
   */
  async function resume(): Promise<void> {
    const uuid = conversation.activeConversationId.value
    if (!uuid) {
      // No conversation: the panel and the server are both empty.
      interrupted = null
      becomeReady()
      return
    }

    await restoreStored('reconnect', async () => {
      // A turn that ended just before the connection closed is stored
      // first: otherwise the conversation comes back without it.
      await conversation.saved()
      const parsed = await conversation.loadFromAdapter(uuid)
      return parsed && { uuid, parsed }
    })
  }

  /**
   * The conversation that the panel shows can't be brought back: it was
   * never stored, or the server refuses it. The server's session is empty,
   * so the panel is too.
   */
  function startOver(): void {
    const working = conversation.items.value.filter(
      (item): item is UserConversationItem =>
        item.type === 'user' && item.id === interrupted,
    )
    interrupted = null
    conversation.clearAll()
    plan.clear()
    emitMessage(
      app.$t(
        'aiAgentConnectionLostNew',
        "The connection was lost and the conversation couldn't be continued.",
      ),
      'error',
    )
    giveBack(messageToReturn(working, working[0]?.id ?? null))
  }

  /** Puts a message back into the input, unless the user wrote another. */
  function giveBack(message: UserConversationItem | null): void {
    if (!message) return
    if (draft.value.trim() || draftAttachments.value.length) return
    draft.value = message.content
    draftAttachments.value = [...(message.attachments ?? [])]
  }

  function tellNotOpened(): void {
    emitMessage(
      app.$t(
        'aiAgentConversationNotOpened',
        "This conversation can't be opened.",
      ),
      'error',
    )
  }

  // --------------------------------------------------------------------------
  // Server message routing
  // --------------------------------------------------------------------------

  function handleServerMessage(data: ServerMessage): void {
    if (data.type === 'conversation_started') {
      unansweredStarts = Math.max(0, unansweredStarts - 1)
      return
    }
    // A message of a conversation that the user has left: the panel shows
    // the new one. The socket keeps the order, so everything after the
    // server's answer is the new conversation's.
    if (
      unansweredStarts > 0 &&
      data.type !== 'authenticated' &&
      data.type !== 'transcript'
    ) {
      return
    }

    switch (data.type) {
      case 'authenticated':
        if (pendingInit) {
          sendInit(pendingInit.toolNames, pendingInit.pageContext)
          pendingInit = null
        }
        break

      case 'prompt_recorded':
        if (inFlight) conversation.setUserEntryId(inFlight, data.entryId)
        break

      case 'summarising':
        if (isStopping) break
        // The conversation is over its context ceiling: the server asks the
        // model for a summary of it, of which the user sees no text.
        isThinking.value = true
        thinkingLabel.value = app.$t(
          'aiAgentSummarising',
          'Summarising the conversation',
        )
        break

      case 'conversation_summarised':
        // What was shown so far is before the summary.
        conversation.finalizeActive()
        conversation.markSummarised(data.keepsPrompt ? inFlight : null)
        thinkingLabel.value = null
        break

      case 'thinking':
        if (isStopping) break
        // Discard any partial streaming text from a failed stream attempt —
        // do not finalize, the partial text is incomplete.
        conversation.setActive(null)
        isThinking.value = true
        thinkingLabel.value = null
        break

      case 'text_delta':
        // Also after a stop: the server records the text it sent.
        isThinking.value = false
        thinkingLabel.value = null
        conversation.appendToActive(data.content)
        break

      case 'tool_start':
        if (isStopping) break
        // The model writes the call's input, which can take a while: show
        // the tool meanwhile. The text before it is complete.
        conversation.finalizeActive()
        isThinking.value = true
        thinkingLabel.value = tools.getToolLabel(data.tool)
        break

      case 'tool_call':
        // A call that crossed the user's stop doesn't run. It still gets
        // its result: the server has it in the response it records.
        if (isStopping) {
          tools.refuse(data.callId)
          break
        }
        conversation.finalizeActive()
        thinkingLabel.value = null
        tools.dispatch(data.callId, data.tool, data.params)
        break

      case 'usage':
        // What the request took, told when the response begins: nothing
        // of the response is there yet, and it may still fail.
        if (data.partial) {
          conversation.pushRequestUsage(data.usage, true)
          break
        }
        // `usage` is sent at message_end — i.e. the assistant turn completed
        // successfully. Commit its streamed text now, decoupled from whether a
        // `tool_call` follows. Without this, a turn whose tool call is not sent
        // to the client (e.g. rejected by server-side validation) would have its
        // text discarded by the next turn's `thinking` (which clears partial
        // text from *failed* streams — those never emit a final `usage`).
        conversation.finalizeActive()
        conversation.pushRequestUsage(data.usage, false)
        break

      case 'done': {
        // What was shown of a stopped response stays: the server has it.
        conversation.finalizeActive()
        const stopped = isStopping
        resetActivityFlags()
        if (stopped) {
          conversation.pushAssistant(app.$t('aiAgentCancelled', 'Cancelled'))
        } else if (data.message) {
          conversation.pushAssistantUnlessDuplicate(data.message)
        }
        // The turn didn't end with a reply that the model finished: a line
        // after it says how. Not after a stop, which is the user's own.
        if (data.ended && !stopped) {
          conversation.pushNotice(data.ended)
        }
        break
      }

      case 'error':
        if (data.detail) {
          console.warn(`[blokkli agent] ${data.errorType} error:`, data.detail)
        }
        // Nothing else is under way while a stored conversation is asked
        // for: the error is that request's.
        if (pendingRestore) {
          restoreRefused(null)
          break
        }
        conversation.finalizeActive()
        resetActivityFlags()
        conversation.pushError({ errorType: data.errorType })
        break

      case 'server_tool_result':
        conversation.finalizeActive()
        conversation.pushServerTool({ tool: data.tool, label: data.label })
        break

      case 'plan_update':
        plan.applyUpdate(data.plan)
        break

      case 'transcript':
        conversation.setTranscript(data.transcript)
        break

      case 'conversation_state':
        // No retry: the next turn's end stores all of it again.
        conversation.saveToAdapter(data.state).then((isStored) => {
          if (isStored) return
          emitMessage(
            app.$t(
              'aiAgentConversationNotSaved',
              "The conversation couldn't be saved.",
            ),
            'error',
          )
        })
        break

      case 'conversation_restored':
        restoreAccepted()
        break

      case 'conversation_restore_failed':
        console.warn(
          '[blokkli agent] Conversation restore failed:',
          data.reason,
        )
        restoreRefused(data.reason)
        break
    }
  }

  // Wire socket → orchestrator.
  socket.setMessageHandler(handleServerMessage)
  socket.setLifecycleHandlers({
    onOpen: () => {
      onSocketOpen()
    },
    onClose: teardown,
    onMaxReconnects: () => {
      conversation.pushError({ errorType: 'connection' })
    },
  })

  // --------------------------------------------------------------------------
  // User actions
  // --------------------------------------------------------------------------

  async function sendPrompt(options: SendPromptOptions): Promise<void> {
    const {
      prompt,
      displayPrompt,
      selectedBlocks,
      attachments,
      autoLoadTools,
      autoLoadSkills,
      preSeededResults,
      autoExecuteTools,
      replaces,
    } = options

    if (!prompt.trim() || isProcessing.value) return

    if (!isReady.value) {
      pendingPrompt = options
      return
    }

    isProcessing.value = true
    conversation.ensureConversationId()

    // Where the editor's history is now, and what changed on the page since
    // the last report. The message keeps the place, so that a retry or an
    // edit can take the page back to it.
    const page = pageChanges.read()

    // Capture the original send context so retry can replay it byte-for-byte.
    const sendContext = buildSendContext(options)

    // Push user message + show thinking before any async work so the UI
    // stays responsive while routing fetches.
    const itemId = conversation.pushUser(
      displayPrompt ?? prompt,
      attachments,
      page.cursor,
      sendContext,
    )
    inFlight = itemId
    isThinking.value = true

    const isFirstMessage =
      conversation.items.value.filter((v) => v.type === 'user').length === 1
    const hasClientDirectives = !!(
      autoLoadTools?.length || autoLoadSkills?.length
    )

    let resolvedAutoLoadTools = autoLoadTools
    let resolvedAutoLoadSkills = autoLoadSkills
    // The language of a conversation's first message, where the routing
    // found one: the agent talks to the user in it.
    let userLanguage: string | undefined

    if (isFirstMessage && !hasClientDirectives && tools.pageContext.value) {
      // The init tool list is capability-filtered but mode-agnostic, and the
      // stored pageContext may predate a mode/language change (taking
      // ownership happens exactly in this first-message window). Correct both
      // with the live state so routing only suggests tools and skills the
      // server would actually offer for this message.
      const asked = conversation.generation()
      const routingResult = await fetchRouting(
        adapter,
        prompt,
        filterToolNamesByEditMode(
          mcpTools,
          sentToolNames,
          app.state.editMode.value,
        ),
        { ...tools.pageContext.value, ...snapshotPageState(app) },
      )

      // The usage of the conversation that asked: not of one that the
      // panel shows by now.
      if (routingResult.usage && conversation.generation() === asked) {
        conversation.pushUsage(routingResult.usage)
      }
      // The user stopped while the tools were picked: the message isn't
      // sent. (A retry of it then replaces nothing.)
      if (inFlight !== itemId) return
      userLanguage = routingResult.language ?? undefined
      if (routingResult.tools.length) {
        resolvedAutoLoadTools = [
          ...(resolvedAutoLoadTools || []),
          ...routingResult.tools,
        ]
      }
      if (routingResult.skills.length) {
        resolvedAutoLoadSkills = [
          ...(resolvedAutoLoadSkills || []),
          ...routingResult.skills,
        ]
      }
    }

    const serverPreSeeded = preSeededResults?.length
      ? preSeededResults.map(({ toolName, params, result }) => ({
          toolName,
          params,
          result,
        }))
      : undefined

    socket.send({
      type: 'start',
      prompt,
      selectedBlocks: selectedBlocks?.length ? selectedBlocks : undefined,
      // Always live — page state describes the editor NOW, so even a
      // retried/edited message must not replay an old snapshot.
      pageState: snapshotPageState(app),
      autoLoadTools: resolvedAutoLoadTools?.length
        ? resolvedAutoLoadTools
        : undefined,
      autoLoadSkills: resolvedAutoLoadSkills?.length
        ? resolvedAutoLoadSkills
        : undefined,
      userLanguage,
      preSeededResults: serverPreSeeded,
      autoExecuteTools: autoExecuteTools?.length ? autoExecuteTools : undefined,
      replaces,
      pageChanges: page.changes,
    })
    // Reported up to the message's place: what changed since (while the
    // tools were picked) comes with the next report.
    pageChanges.reported(page.cursor)
  }

  /**
   * Rewind the conversation (and the editor history, when reachable) to the
   * point right before the given user message, then re-run it — optionally
   * with edited text.
   */
  async function rollbackAndSend(
    targetItemId: string,
    newPrompt?: string,
  ): Promise<void> {
    if (isProcessing.value || !isReady.value) return

    const items = conversation.items.value
    const targetIdx = items.findIndex((it) => it.id === targetItemId)
    if (targetIdx < 0) return
    const target = items[targetIdx]
    if (!target || target.type !== 'user') return
    // The server has this message only in its summary: there is nothing to
    // replace, and the page can't go back behind what the summary tells.
    if (target.summarised) return

    // What the server removes: this message and everything after it. A
    // message that never reached the server has no id there; the first one
    // after it that has is where the server's part to remove begins.
    const replaces = items
      .slice(targetIdx)
      .find((it) => it.type === 'user' && it.entryId)
    const replacesId = replaces?.type === 'user' ? replaces.entryId : undefined

    // Restore editor history if the snapshot is still reachable. Use
    // mutateWithLoadingState so the rest of the editor state syncs.
    const setHistoryIndex = app.adapter.setHistoryIndex
    if (
      setHistoryIndex &&
      isHistorySnapshotReachable(
        app.state.mutations.value,
        target.historyIndexAtSend,
        target.historySignatureAtSend,
      ) &&
      target.historyIndexAtSend !== app.state.currentMutationIndex.value
    ) {
      const targetIndex = target.historyIndexAtSend!
      try {
        await app.state.mutateWithLoadingState(() =>
          setHistoryIndex(targetIndex),
        )
      } catch (e) {
        console.warn('[blokkli agent] Failed to restore editor history:', e)
      }
    }

    // The server's conversation ends before the message it removes: the
    // model knows the page as it was when that one was sent. If the page
    // couldn't go back there, what changed since is reported.
    if (
      replaces?.type === 'user' &&
      replaces.entryId &&
      replaces.historyIndexAtSend !== undefined &&
      replaces.historySignatureAtSend !== undefined
    ) {
      pageChanges.resume({
        index: replaces.historyIndexAtSend,
        signature: replaces.historySignatureAtSend,
      })
    }

    // Drop everything from the target onwards. sendPrompt() will push the
    // new user message itself with a fresh history snapshot.
    conversation.items.value = items.slice(0, targetIdx)
    conversation.setActive(null)
    tools.cancelPending()

    const ctx = target.sendContext
    const isEdit = newPrompt !== undefined
    const displayedText = newPrompt ?? target.content
    // Retry: replay the original server prompt (which may differ from the
    // user-visible label) plus preSeeded/autoExecute results. Edit: the
    // intent changed, so drop preSeeded/autoExecute and treat the new text
    // as the prompt itself.
    const serverPrompt = isEdit
      ? displayedText
      : (ctx?.serverPrompt ?? displayedText)

    await sendPrompt({
      prompt: serverPrompt,
      displayPrompt: isEdit ? undefined : displayedText,
      attachments: target.attachments,
      replaces: replacesId,
      // Retry replays the message as originally sent, so the original
      // selection is the honest answer. An edit is a new message being sent
      // now — the note claims "when the user sent their message", so it
      // must reflect the live selection, snapshotted after the history
      // restore above. Either way only what the page has now: the restore
      // can remove a selected paragraph, and a page that couldn't go back
      // may have lost one of the original selection.
      selectedBlocks: isEdit
        ? snapshotSelectedBlocks(app)
        : ctx?.selectedBlocks &&
          snapshotSelectedBlocks(
            app,
            ctx.selectedBlocks.map((block) => block.uuid),
          ),
      autoLoadTools: ctx?.autoLoadTools,
      autoLoadSkills: ctx?.autoLoadSkills,
      preSeededResults: isEdit ? undefined : ctx?.preSeededResults,
      autoExecuteTools: isEdit ? undefined : ctx?.autoExecuteTools,
      promptId: isEdit ? undefined : ctx?.promptId,
    })
  }

  /**
   * The retry of a message, or of an error: the user's last message then.
   * The message is sent again in the place of the one it replaces, with
   * what came after it (the error too) removed, so it's never there twice.
   */
  function retry(targetItemId?: string): void {
    if (isProcessing.value || !isReady.value) return

    const items = conversation.items.value
    const target = targetItemId
      ? items.find((item) => item.id === targetItemId)
      : items.findLast((item) => item.type === 'user')
    if (target?.type !== 'user') return
    if (!target.summarised) {
      rollbackAndSend(target.id)
      return
    }

    // The message was summarised while the agent worked on it: the server
    // has no entry to replace, and its summary tells what was done since.
    // So nothing is taken back: the message is sent once more, as a new one
    // after the summary. What it loaded then is loaded again already.
    conversation.items.value = items.filter((item) => item.type !== 'error')
    sendPrompt({
      prompt: target.sendContext?.serverPrompt ?? target.content,
      displayPrompt: target.content,
      attachments: target.attachments,
      selectedBlocks: target.sendContext?.selectedBlocks,
      promptId: target.sendContext?.promptId,
    })
  }

  /**
   * Stops the response. The agent stays busy until the server has recorded
   * what the response did, and says so (`done`): a tool that runs still
   * ends, and returns its result.
   */
  function cancel(): void {
    if (isStopping || !isProcessing.value) return
    isStopping = true
    isThinking.value = false
    thinkingLabel.value = null
    // What waits for the user ends: its call returns that the user stopped.
    tools.cancelPending()
    socket.send({ type: 'cancel' })
  }

  /**
   * The panel shows a new, empty conversation. The server is told when the
   * connection is ready; without one there is nothing to tell, since the
   * next connection's session is new.
   */
  function newConversation(): void {
    tools.cancelPending()
    conversation.clearAll()
    plan.clear()
    resetActivityFlags()
    // A stored conversation that is asked for isn't the panel's any more:
    // its answer comes before the server's answer to this message.
    restoreTicket++
    pendingRestore = null
    interrupted = null
    if (!isInitialised) return
    unansweredStarts++
    socket.send({ type: 'new_conversation' })
    if (!isReady.value) becomeReady()
  }

  function getTranscript(): void {
    socket.send({ type: 'get_transcript' })
  }

  // --------------------------------------------------------------------------
  // Conversation list operations (compose conversation + socket actions)
  // --------------------------------------------------------------------------

  async function switchConversation(id: string): Promise<void> {
    if (isProcessing.value || !isReady.value) return

    await restoreStored('switch', async () => {
      const parsed = await conversation.loadFromAdapter(id)
      return parsed && { uuid: id, parsed }
    })
  }

  async function deleteConversation(id: string): Promise<void> {
    // Before it's deleted: a response that ends meanwhile would store the
    // conversation again.
    if (conversation.activeConversationId.value === id) {
      newConversation()
    }

    await conversation.deleteFromAdapter(id)
    await conversation.refreshList()
  }

  return {
    isReady,
    hasBeenReady,
    isProcessing,
    isThinking,
    thinkingLabel,
    draft,
    draftAttachments,

    connect,
    disconnect,

    sendPrompt,
    retry,
    rollbackAndSend,
    cancel,
    newConversation,
    getTranscript,

    switchConversation,
    deleteConversation,
    refreshConversationList: conversation.refreshList,
  }
}
