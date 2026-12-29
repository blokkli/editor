import type {
  Attachment,
  ConversationItem,
  ImageAttachment,
  UserConversationItem,
} from '#blokkli/agent/app/types'

/**
 * A message as the model gets it: the user's words, and after them the texts
 * attached to it. Its images aren't part of the text.
 */
export function promptWithAttachments(
  text: string,
  attachments: Attachment[] = [],
): string {
  const blocks = attachments.flatMap((attachment) =>
    attachment.type === 'text'
      ? `<attachment type="text">\n${attachment.content}\n</attachment>`
      : [],
  )
  return [text, ...blocks].filter(Boolean).join('\n\n')
}

/** The images among the attachments of a message. */
export function attachedImages(
  attachments: Attachment[] = [],
): ImageAttachment[] {
  return attachments.filter((attachment) => attachment.type === 'image')
}

/**
 * The images of a conversation: those of the user's messages, and those
 * that the tools returned.
 */
export function conversationImages(
  items: ConversationItem[],
): ImageAttachment[] {
  return items.flatMap((item) => {
    if (item.type === 'user') return attachedImages(item.attachments)
    if (item.type === 'tool') return item.images ?? []
    return []
  })
}

/** Whether a message has words, and not only images. */
export function hasWords(message: UserConversationItem): boolean {
  return !!promptWithAttachments(message.content, message.attachments).trim()
}
