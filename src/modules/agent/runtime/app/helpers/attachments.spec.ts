import { describe, expect, it } from 'vitest'
import type { ConversationItem, ImageAttachment } from '../types'
import { conversationItemSchema } from '../types'
import { conversationImages } from './attachments'

const image = (id: string, name?: string): ImageAttachment => ({
  type: 'image',
  id,
  width: 40,
  height: 30,
  ...(name ? { name } : {}),
})

const base = { id: 'i1', timestamp: 0 }

describe('conversationImages', () => {
  it("has the images of the user's messages and of the tools' results", () => {
    const items: ConversationItem[] = [
      {
        ...base,
        type: 'user',
        content: 'What is this?',
        attachments: [
          image('a'),
          { type: 'text', id: 't', content: 'Notes.', format: 'plaintext' },
        ],
      },
      {
        ...base,
        type: 'tool',
        callId: 'c1',
        tool: 'take_screenshot',
        label: 'Took a screenshot',
        status: 'success',
        images: [image('b', 'Phone'), image('c')],
      },
      {
        ...base,
        type: 'tool',
        callId: 'c2',
        tool: 'read_page',
        label: 'Read the page',
        status: 'success',
      },
      { ...base, type: 'assistant', content: 'A cat.' },
    ]
    // In the conversation's order: a restore loads and sends them.
    expect(conversationImages(items).map(({ id }) => id)).toEqual([
      'a',
      'b',
      'c',
    ])
  })
})

describe("a tool's item", () => {
  it('is stored and read with its images', () => {
    const item = {
      ...base,
      type: 'tool',
      callId: 'c1',
      tool: 'take_screenshot',
      label: 'Took a screenshot',
      status: 'success',
      images: [image('b', 'Phone')],
    }
    expect(conversationItemSchema.parse(item)).toEqual(item)
    const { images: _images, ...without } = item
    expect(conversationItemSchema.parse(without)).toEqual(without)
  })
})
