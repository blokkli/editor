import { describe, expect, it } from 'vitest'
import type { GenericMessage } from '../../shared/types'
import { convertMessages } from './openai'

const text = (value: string) => ({ type: 'text' as const, text: value })
const image = (id: string) =>
  ({ type: 'image', id, width: 40, height: 30 }) as const
const images = (id: string) => (id === 'a' ? 'Ynl0ZXM=' : undefined)

describe("a user's message", () => {
  it('is one text without an image', () => {
    const messages: GenericMessage[] = [
      {
        role: 'user',
        content: [{ type: 'note', text: 'Selected: p1.' }, text('Hi')],
      },
    ]
    expect(convertMessages(messages, images)).toEqual([
      { role: 'user', content: '[Selected: p1.]\nHi' },
    ])
  })

  it('is a list with its images in their place', () => {
    const messages: GenericMessage[] = [
      {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: 't1', content: 'Done' },
          { type: 'note', text: 'Selected: p1.' },
          image('a'),
          image('b'),
          text('Hi'),
        ],
      },
    ]
    expect(convertMessages(messages, images)).toEqual([
      { type: 'function_call_output', call_id: 't1', output: 'Done' },
      {
        role: 'user',
        content: [
          { type: 'input_text', text: '[Selected: p1.]' },
          {
            type: 'input_image',
            image_url: 'data:image/jpeg;base64,Ynl0ZXM=',
            detail: 'auto',
          },
          {
            type: 'input_text',
            text: "[An image was here. It's no longer available.]",
          },
          { type: 'input_text', text: 'Hi' },
        ],
      },
    ])
  })
})

describe("a tool's result", () => {
  const ref = (id: string) => ({ id, width: 40, height: 30 })
  const result = (extra: Record<string, unknown>): GenericMessage[] => [
    {
      role: 'user',
      content: [
        { type: 'tool_result', tool_use_id: 't1', content: 'Done', ...extra },
        text('Go on.'),
      ],
    },
  ]

  it('is its text without an image', () => {
    expect(convertMessages(result({ images: [] }), images)).toEqual([
      { type: 'function_call_output', call_id: 't1', output: 'Done' },
      { role: 'user', content: 'Go on.' },
    ])
  })

  it('is a list with its images before its text, each after its name', () => {
    expect(
      convertMessages(
        result({ images: [ref('a'), ref('b'), { ...ref('a'), lost: true }] }),
        images,
      ),
    ).toEqual([
      {
        type: 'function_call_output',
        call_id: 't1',
        output: [
          { type: 'input_text', text: 'Picture 1:' },
          {
            type: 'input_image',
            image_url: 'data:image/jpeg;base64,Ynl0ZXM=',
            detail: 'auto',
          },
          { type: 'input_text', text: 'Picture 2:' },
          {
            type: 'input_text',
            text: "[An image was here. It's no longer available.]",
          },
          { type: 'input_text', text: 'Picture 3:' },
          {
            type: 'input_text',
            text: "[An image was here. It's no longer available.]",
          },
          { type: 'input_text', text: 'Done' },
        ],
      },
      { role: 'user', content: 'Go on.' },
    ])
  })
})
