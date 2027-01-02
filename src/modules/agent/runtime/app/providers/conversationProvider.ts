import { ref, reactive, type Ref } from '#imports'
import type {
  ConversationItem,
  ActiveItem,
  AssistantConversationItem,
  ToolConversationItem,
  ServerToolConversationItem,
  ConversationNotice,
  ErrorConversationItem,
  Attachment,
  UserConversationItem,
} from '#blokkli/agent/app/types'
import type {
  ConversationStateSnapshot,
  UsageTurn,
  FieldStreamRecord,
  Transcript,
} from '#blokkli/agent/shared/types'
import type {
  AgentConversationData,
  AgentConversationItemSummary,
} from '#blokkli/agent/app/features/agent/types'
import type { FullBlokkliAdapter } from '#blokkli/editor/adapter'
import type { BlokkliApp } from '#blokkli/editor/types/app'
import { generateUUID } from '#blokkli/editor/helpers/uuid'
import type { PageChangesTracker } from '#blokkli/agent/app/helpers/pageChanges'
import { generateId } from '#blokkli/agent/app/helpers/id'
import { addRequestUsage } from '#blokkli/agent/app/helpers/requestUsage'
import {
  parseConversationData,
  type ParsedConversation,
} from '#blokkli/agent/app/helpers/parseConversationData'

export type { ParsedConversation }

export type ConversationProvider = {
  // History state
  items: Ref<ConversationItem[]>
  activeItem: Ref<ActiveItem | null>
  usageTurns: Ref<UsageTurn[]>
  feedbackItemIds: Ref<Set<string>>
  toolDetails: Map<string, unknown>

  // Conversation list state
  activeConversationId: Ref<string | null>
  conversationList: Ref<AgentConversationItemSummary[]>
  showConversationList: Ref<boolean>

  // Transcript dialog state
  transcriptContent: Ref<Transcript | null>
  showTranscript: Ref<boolean>

  // History mutation
  /** Adds the user's message and returns its item's id. */
  pushUser: (
    content: string,
    attachments?: Attachment[],
    history?: { index: number; signature: string },
    sendContext?: UserConversationItem['sendContext'],
  ) => string
  /** The id under which the server recorded a message of the user. */
  setUserEntryId: (itemId: string, entryId: string) => void
  /**
   * The server no longer has the entry of a message of the user: the
   * provider declined the request for it, and the turn left the server's
   * conversation. The panel keeps showing the message. A retry or an edit of
   * it then replaces nothing on the server.
   */
  forgetUserEntry: (itemId: string) => void
  /**
   * The server replaced the conversation by a summary of it. Everything
   * before `keptItemId` (the message the user just sent), or everything so
   * far without one, is marked: the user still reads it, the server has only
   * the summary.
   */
  markSummarised: (keptItemId: string | null) => void
  appendToActive: (text: string) => void
  setActive: (item: ActiveItem | null) => void
  finalizeActive: () => void
  /**
   * A request to the model begins: the texts from here on are its
   * response's. What the response before it said stays.
   */
  beginResponse: () => void
  /** Removes the texts of the response: the server doesn't keep it. */
  discardResponse: () => void
  pushAssistantUnlessDuplicate: (content: string) => void
  pushTool: (item: ToolConversationItem) => void
  pushServerTool: (
    item: Pick<ServerToolConversationItem, 'tool' | 'label'>,
  ) => void
  /**
   * A line of the panel's own, at the conversation's end. `reason`: the
   * user's words that belong to it (a rejected plan's).
   */
  pushNotice: (notice: ConversationNotice, reason?: string) => void
  pushError: (item: Pick<ErrorConversationItem, 'errorType'>) => void
  pushUsage: (turn: UsageTurn) => void
  /**
   * The records of the conversation's field edit streams, which the server
   * sends only where the mock is on. Not stored with the conversation: a
   * restored one has none.
   */
  pushStream: (record: FieldStreamRecord) => void
  streams: () => FieldStreamRecord[]
  /**
   * The usage of a request to the model, as the server tells it: what the
   * request took when its response begins (`partial`), then all of it,
   * which replaces the first.
   */
  pushRequestUsage: (turn: UsageTurn, partial: boolean) => void
  setToolDetail: (callId: string, details: unknown) => void

  // Resets
  clearAll: () => void
  /**
   * Which of the conversations that the panel has shown it shows now: another
   * number after the panel was cleared, and after a stored conversation
   * replaced what it showed. What began in one conversation and ends in
   * another (a tool call, a request) compares the two, and writes nothing
   * into a conversation that isn't its own.
   */
  generation: () => number
  ensureConversationId: () => string

  // Transcript dialog
  setTranscript: (transcript: Transcript) => void

  // Restoration
  applyRestoredData: (parsed: ParsedConversation) => void
  parseFromAdapter: (data: AgentConversationData) => ParsedConversation | null

  // Adapter-backed persistence
  /**
   * Stores the conversation. Resolves with whether it's stored: false when
   * the adapter fails or says that it stored nothing. `images` are the ids
   * of the images that the server needs when the conversation is restored.
   */
  saveToAdapter: (
    serverState: ConversationStateSnapshot,
    images: string[],
  ) => Promise<boolean>
  /** Resolves when no save is under way: what is stored is then the latest. */
  saved: () => Promise<void>
  loadFromAdapter: (uuid: string) => Promise<ParsedConversation | null>
  loadLatestFromAdapter: () => Promise<{
    parsed: ParsedConversation
    uuid: string
  } | null>
  /** Returns whether the conversation was deleted. */
  deleteFromAdapter: (uuid: string) => Promise<boolean>
  refreshList: () => Promise<void>
}

export default function conversationProvider({
  $t,
  adapter,
  pageChanges,
}: {
  $t: BlokkliApp['$t']
  adapter: FullBlokkliAdapter<any>
  pageChanges: PageChangesTracker
}): ConversationProvider {
  const items = ref<ConversationItem[]>([])
  const activeItem = ref<ActiveItem | null>(null)
  const usageTurns = ref<UsageTurn[]>([])
  const feedbackItemIds = ref(new Set<string>())
  const toolDetails: Map<string, unknown> = reactive(new Map())

  const activeConversationId = ref<string | null>(null)
  const conversationList = ref<AgentConversationItemSummary[]>([])
  const showConversationList = ref(false)

  const transcriptContent = ref<Transcript | null>(null)
  const showTranscript = ref(false)

  let shownGeneration = 0

  let streamRecords: FieldStreamRecord[] = []

  function generation(): number {
    return shownGeneration
  }

  function pushUser(
    content: string,
    attachments?: Attachment[],
    history?: { index: number; signature: string },
    sendContext?: UserConversationItem['sendContext'],
  ): string {
    const id = generateId()
    items.value.push({
      type: 'user',
      id,
      content,
      timestamp: Date.now(),
      attachments: attachments?.length ? attachments : undefined,
      historyIndexAtSend: history?.index,
      historySignatureAtSend: history?.signature,
      sendContext,
    })
    return id
  }

  function setUserEntryId(itemId: string, entryId: string): void {
    items.value = items.value.map((item) =>
      item.id === itemId && item.type === 'user' ? { ...item, entryId } : item,
    )
  }

  function forgetUserEntry(itemId: string): void {
    items.value = items.value.map((item) =>
      item.id === itemId && item.type === 'user'
        ? { ...item, entryId: undefined }
        : item,
    )
  }

  function markSummarised(keptItemId: string | null): void {
    const all = items.value
    const kept = keptItemId ? all.findIndex((it) => it.id === keptItemId) : -1
    const end = kept < 0 ? all.length : kept
    items.value = [
      // The server has no entry of these messages any more.
      ...all
        .slice(0, end)
        .map((item) =>
          item.type === 'user'
            ? { ...item, entryId: undefined, summarised: true }
            : item,
        ),
      {
        type: 'notice',
        id: generateId(),
        timestamp: Date.now(),
        notice: 'conversation_summarised',
      },
      ...all.slice(end),
    ]
  }

  function appendToActive(text: string): void {
    if (activeItem.value?.type === 'assistant') {
      activeItem.value = {
        ...activeItem.value,
        content: activeItem.value.content + text,
      }
    } else {
      activeItem.value = {
        type: 'assistant',
        id: generateId(),
        content: text,
        timestamp: Date.now(),
      }
    }
  }

  function setActive(item: ActiveItem | null): void {
    activeItem.value = item
  }

  function finalizeActive(): void {
    const item = activeItem.value
    if (!item) return
    if (item.type === 'assistant' && item.content) {
      const finalized: AssistantConversationItem = {
        type: 'assistant',
        id: item.id,
        content: item.content,
        timestamp: item.timestamp,
      }
      items.value.push(finalized)
      responseTexts.add(finalized.id)
    }
    activeItem.value = null
  }

  // The items of the current response's texts. A text before a tool call is
  // an item as soon as the model writes the call, when the request can still
  // fail.
  const responseTexts = new Set<string>()

  function beginResponse(): void {
    finalizeActive()
    responseTexts.clear()
  }

  function discardResponse(): void {
    activeItem.value = null
    items.value = items.value.filter((item) => !responseTexts.has(item.id))
    responseTexts.clear()
  }

  function pushAssistantUnlessDuplicate(content: string): void {
    const last = items.value[items.value.length - 1]
    if (last?.type === 'assistant' && last.content === content) return
    items.value.push({
      type: 'assistant',
      id: generateId(),
      content,
      timestamp: Date.now(),
    })
  }

  function pushTool(item: ToolConversationItem): void {
    items.value.push(item)
  }

  function pushServerTool(
    item: Pick<ServerToolConversationItem, 'tool' | 'label'>,
  ): void {
    items.value.push({
      type: 'server_tool',
      id: generateId(),
      timestamp: Date.now(),
      tool: item.tool,
      label: item.label,
    })
  }

  function pushNotice(notice: ConversationNotice, reason?: string): void {
    items.value.push({
      type: 'notice',
      id: generateId(),
      timestamp: Date.now(),
      notice,
      ...(reason ? { reason } : {}),
    })
  }

  function pushError(item: Pick<ErrorConversationItem, 'errorType'>): void {
    items.value.push({
      type: 'error',
      id: generateId(),
      timestamp: Date.now(),
      errorType: item.errorType,
    })
  }

  function pushUsage(turn: UsageTurn): void {
    usageTurns.value = [...usageTurns.value, turn]
  }

  // The turn that is a request's partial usage, which its end replaces.
  let openUsage: number | null = null

  function pushRequestUsage(turn: UsageTurn, partial: boolean): void {
    const list = addRequestUsage(
      { turns: usageTurns.value, open: openUsage },
      turn,
      partial,
    )
    usageTurns.value = list.turns
    openUsage = list.open
  }

  function setToolDetail(callId: string, details: unknown): void {
    toolDetails.set(callId, details)
  }

  function pushStream(record: FieldStreamRecord): void {
    streamRecords.push(record)
  }

  function streams(): FieldStreamRecord[] {
    return [...streamRecords]
  }

  function clearAll(): void {
    shownGeneration++
    streamRecords = []
    items.value = []
    activeItem.value = null
    activeConversationId.value = null
    usageTurns.value = []
    openUsage = null
    feedbackItemIds.value = new Set()
    toolDetails.clear()
    pageChanges.reset()
  }

  function ensureConversationId(): string {
    if (!activeConversationId.value) {
      activeConversationId.value = generateUUID()
    }
    return activeConversationId.value
  }

  function setTranscript(transcript: Transcript): void {
    transcriptContent.value = transcript
    showTranscript.value = true
  }

  const parseFromAdapter = parseConversationData

  function applyRestoredData(parsed: ParsedConversation): void {
    shownGeneration++
    items.value = parsed.conversation
    usageTurns.value = parsed.usageTurns
    openUsage = null
    feedbackItemIds.value = new Set(parsed.feedbackItemIds)
    activeItem.value = null
    // The details of the calls that the panel showed before.
    toolDetails.clear()
    // The model knows the page as it was when the conversation was saved.
    pageChanges.resume(parsed.pageCursor)
  }

  /** The saves that are under way. None of them rejects. */
  const saves = new Set<Promise<boolean>>()

  function saveToAdapter(
    serverState: ConversationStateSnapshot,
    images: string[],
  ): Promise<boolean> {
    const save = store(serverState, images).finally(() => saves.delete(save))
    saves.add(save)
    return save
  }

  async function saved(): Promise<void> {
    while (saves.size) {
      await Promise.all(saves)
    }
  }

  /** The user's first words, or what they attached when there are none. */
  function titleOf(all: ConversationItem[]): string {
    const messages = all.filter((item) => item.type === 'user')
    const words = messages.find((message) => message.content.trim())
    if (words) return words.content
    const attachment = messages[0]?.attachments?.[0]
    if (!attachment) return ''
    return attachment.type === 'image'
      ? $t('aiAgentImage', 'Image')
      : $t('aiAgentPastedText', 'Pasted text')
  }

  async function store(
    serverState: ConversationStateSnapshot,
    images: string[],
  ): Promise<boolean> {
    // Nothing to store, or nowhere to: not a save that failed.
    if (!adapter.agentConversations) return true
    if (!items.value.length) return true

    const id = ensureConversationId()

    const titleText = titleOf(items.value)
    const title =
      titleText.length > 80 ? titleText.slice(0, 80) + '…' : titleText

    try {
      return await adapter.agentConversations.upsert({
        uuid: id,
        title,
        clientState: JSON.stringify({
          conversation: items.value.filter((item) => item.type !== 'error'),
          usageTurns: usageTurns.value,
          // Up to where the server has the page's changes.
          pageCursor: pageChanges.cursor(),
          images,
        }),
        // The server's own string and its signature, stored as they are:
        // only the server reads them.
        serverState: serverState.state,
        hash: serverState.hash,
      })
    } catch (e) {
      console.warn('[blokkli agent] Failed to save conversation:', e)
      return false
    }
  }

  async function loadFromAdapter(
    uuid: string,
  ): Promise<ParsedConversation | null> {
    if (!adapter.agentConversations) return null
    try {
      const data = await adapter.agentConversations.load(uuid)
      if (!data) return null
      return parseFromAdapter(data)
    } catch (e) {
      console.warn('[blokkli agent] Failed to load conversation:', e)
      return null
    }
  }

  async function loadLatestFromAdapter(): Promise<{
    parsed: ParsedConversation
    uuid: string
  } | null> {
    if (!adapter.agentConversations) return null
    try {
      const latest = await adapter.agentConversations.loadLatest()
      if (!latest) return null
      const parsed = parseFromAdapter(latest)
      if (!parsed) return null
      return { parsed, uuid: latest.uuid }
    } catch (e) {
      console.warn('[blokkli agent] Failed to load latest conversation:', e)
      return null
    }
  }

  async function deleteFromAdapter(uuid: string): Promise<boolean> {
    if (!adapter.agentConversations) return false
    try {
      return await adapter.agentConversations.delete(uuid)
    } catch (e) {
      console.warn('[blokkli agent] Failed to delete conversation:', e)
      return false
    }
  }

  async function refreshList(): Promise<void> {
    if (!adapter.agentConversations) {
      conversationList.value = []
      return
    }
    try {
      const list = await adapter.agentConversations.list()
      conversationList.value = list.sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      )
    } catch (e) {
      console.warn('[blokkli agent] Failed to list conversations:', e)
      conversationList.value = []
    }
  }

  return {
    items,
    activeItem,
    usageTurns,
    feedbackItemIds,
    toolDetails,

    activeConversationId,
    conversationList,
    showConversationList,

    transcriptContent,
    showTranscript,

    pushUser,
    setUserEntryId,
    forgetUserEntry,
    markSummarised,
    appendToActive,
    setActive,
    finalizeActive,
    beginResponse,
    discardResponse,
    pushAssistantUnlessDuplicate,
    pushTool,
    pushServerTool,
    pushNotice,
    pushError,
    pushUsage,
    pushStream,
    streams,
    pushRequestUsage,
    setToolDetail,

    clearAll,
    generation,
    ensureConversationId,

    setTranscript,

    applyRestoredData,
    parseFromAdapter,

    saveToAdapter,
    saved,
    loadFromAdapter,
    loadLatestFromAdapter,
    deleteFromAdapter,
    refreshList,
  }
}
