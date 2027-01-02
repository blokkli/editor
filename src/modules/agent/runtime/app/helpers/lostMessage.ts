import type {
  ConversationItem,
  UserConversationItem,
} from '#blokkli/agent/app/types'

/**
 * The messages of the user that the panel showed and the stored
 * conversation doesn't have: sent after it was last stored. By the items'
 * ids, since a retry sends the same text as a new message.
 */
export function lostMessages(
  shown: ConversationItem[],
  stored: ConversationItem[],
): UserConversationItem[] {
  const known = new Set(stored.map((item) => item.id))
  return shown.filter(
    (item): item is UserConversationItem =>
      item.type === 'user' && !known.has(item.id),
  )
}

/**
 * Which of the lost messages the user gets back in the input: the one that
 * the agent worked on, else the first. None for a message that a prompt of
 * the editor sent: its text is the prompt's label, not what was sent.
 */
export function messageToReturn(
  lost: UserConversationItem[],
  inFlight: string | null,
): UserConversationItem | null {
  const message = lost.find((item) => item.id === inFlight) ?? lost[0]
  if (!message || message.sendContext?.promptId) return null
  return message
}
