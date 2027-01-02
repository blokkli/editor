import { describe, expect, it } from 'vitest'
import {
  clientMessageSchema,
  genericContentBlockSchema,
  MAX_PLAN_REASON,
  MAX_RESULT_IMAGES,
} from './types'

describe("the editor's rejection of a plan", () => {
  it('may come with a reason, or without one', () => {
    expect(clientMessageSchema.safeParse({ type: 'plan_reject' }).success).toBe(
      true,
    )
    expect(
      clientMessageSchema.safeParse({
        type: 'plan_reject',
        reason: 'x'.repeat(MAX_PLAN_REASON),
      }).success,
    ).toBe(true)
  })

  // What a client sends has a limit: the reason is recorded with the
  // conversation.
  it('is refused with a reason over the limit', () => {
    expect(
      clientMessageSchema.safeParse({
        type: 'plan_reject',
        reason: 'x'.repeat(MAX_PLAN_REASON + 1),
      }).success,
    ).toBe(false)
  })
})

describe("the images of a tool's result", () => {
  const image = (name: number) => ({
    id: String(name).padStart(64, '0'),
    width: 40,
    height: 30,
  })
  const result = (images: unknown[]) =>
    clientMessageSchema.safeParse({
      type: 'tool_result',
      callId: 'tc_1',
      result: { text: 'Pictures.' },
      images,
    })

  it('are named by the editor, as many as a result may have', () => {
    const images = Array.from({ length: MAX_RESULT_IMAGES }, (_, i) => image(i))
    expect(result(images).data).toMatchObject({ images })
    expect(result([...images, image(99)]).success).toBe(false)
    expect(result([{ ...image(1), id: 'not a hash' }]).success).toBe(false)
  })

  // The bytes come ahead of the result, each as a message of its own.
  it('come without their bytes', () => {
    const parsed = result([{ ...image(1), data: 'AAAA' }])
    expect(parsed.data).toMatchObject({ images: [image(1)] })
    expect(JSON.stringify(parsed.data)).not.toContain('AAAA')
  })

  it('are optional', () => {
    expect(
      clientMessageSchema.safeParse({
        type: 'tool_result',
        callId: 'tc_1',
        result: null,
      }).success,
    ).toBe(true)
  })

  // What a request marks of them is never stored.
  it('are stored with their result, without what a request adds', () => {
    expect(
      genericContentBlockSchema.parse({
        type: 'tool_result',
        tool_use_id: 't1',
        content: '{}',
        images: [{ ...image(1), lost: true }],
      }),
    ).toEqual({
      type: 'tool_result',
      tool_use_id: 't1',
      content: '{}',
      images: [image(1)],
    })
  })
})
