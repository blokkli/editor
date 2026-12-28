import { describe, expect, it } from 'vitest'
import { clientMessageSchema, MAX_PLAN_REASON } from './types'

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
