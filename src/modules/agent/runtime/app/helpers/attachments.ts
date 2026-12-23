import type { Attachment } from '#blokkli/agent/app/types'

/**
 * A message as the model gets it: the user's words, and after them the texts
 * attached to it.
 */
export function promptWithAttachments(
  text: string,
  attachments: Attachment[] = [],
): string {
  const blocks = attachments.map(
    (attachment) =>
      `<attachment type="${attachment.type}">\n${attachment.content}\n</attachment>`,
  )
  return [text, ...blocks].filter(Boolean).join('\n\n')
}
