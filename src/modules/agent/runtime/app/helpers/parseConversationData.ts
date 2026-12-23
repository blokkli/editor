import {
  conversationItemSchema,
  type ConversationItem,
} from '#blokkli/agent/app/types'
import { generateId } from '#blokkli/agent/app/helpers/id'
import type { HistoryCursor } from '#blokkli/agent/app/helpers/pageChanges'
import type {
  ConversationStateSnapshot,
  UsageTurn,
} from '#blokkli/agent/shared/types'
import type {
  AgentConversationData,
  AgentConversationFeedbackItem,
  AgentConversationHostInfo,
} from '#blokkli/agent/app/features/agent/types'
import type { BlokkliUser } from '#blokkli/editor/types/user'

export type ParsedConversation = {
  uuid: string
  title: string
  createdAt: string
  updatedAt: string
  host: AgentConversationHostInfo | null
  author: BlokkliUser | null
  conversation: ConversationItem[]
  usageTurns: UsageTurn[]
  /**
   * The place in the editor's history up to which the server has the page's
   * changes. Null if the conversation was stored without one.
   */
  pageCursor: HistoryCursor | null
  /** The ids of the images that the server needs to restore it. */
  images: string[]
  serverState: ConversationStateSnapshot
  feedbackItemIds: string[]
  feedback: AgentConversationFeedbackItem[]
}

function readCursor(value: unknown): HistoryCursor | null {
  if (!value || typeof value !== 'object') return null
  const { index, signature } = value as Record<string, unknown>
  return typeof index === 'number' && typeof signature === 'string'
    ? { index, signature }
    : null
}

/**
 * Parse a stored conversation into the runtime shape used by the conversation
 * rendering. Pure — does not touch any reactive state — so it can be reused by
 * both the live editor session (which then applies it via the provider) and
 * the admin moderation modal (which renders it read-only).
 *
 * Returns null if the stored data is missing required pieces or fails to
 * parse; callers should treat that as "unrenderable".
 */
export function parseConversationData(
  data: AgentConversationData,
): ParsedConversation | null {
  try {
    const parsed: {
      conversation?: unknown[]
      usageTurns?: UsageTurn[]
      pageCursor?: unknown
      images?: string[]
    } = JSON.parse(data.clientState)

    if (!parsed.conversation?.length) return null

    const clientConversation: ConversationItem[] = parsed.conversation.map(
      (item) => {
        const result = conversationItemSchema.safeParse(item)
        if (result.success) return result.data
        return {
          type: 'unknown' as const,
          id: generateId(),
          timestamp: Date.now(),
        }
      },
    )

    // The server's state is its own string: it isn't read here.
    if (!data.serverState) return null

    return {
      uuid: data.uuid,
      title: data.title,
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
      host: data.host,
      author: data.author,
      conversation: clientConversation,
      usageTurns: parsed.usageTurns ?? [],
      pageCursor: readCursor(parsed.pageCursor),
      images: parsed.images ?? [],
      feedbackItemIds: data.feedbackItemIds ?? [],
      feedback: data.feedback ?? [],
      serverState: { state: data.serverState, hash: data.hash },
    }
  } catch {
    return null
  }
}
