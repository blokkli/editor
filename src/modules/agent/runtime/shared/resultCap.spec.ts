import { describe, it, expect } from 'vitest'
import { capResult, MAX_RESULT_CHARS } from './resultCap'

describe('capResult', () => {
  it('leaves a result that fits as it is', () => {
    const content = JSON.stringify({ text: 'x'.repeat(1000) })
    expect(capResult(content)).toBe(content)
    const atTheCap = 'x'.repeat(MAX_RESULT_CHARS)
    expect(capResult(atTheCap)).toBe(atTheCap)
  })

  it('cuts a longer one and says how much is missing', () => {
    const capped = capResult('x'.repeat(1000), 400)
    const [kept, note] = capped.split('\n')
    expect(kept).toMatch(/^x+$/)
    expect(note).toBe(
      `[The result was cut off here: ${1000 - kept!.length} of its 1000 characters are missing. If you need them, call the tool again for a smaller part.]`,
    )
  })

  it('never records more than the cap, so a capped result is not cut again', () => {
    const capped = capResult('x'.repeat(MAX_RESULT_CHARS + 5000))
    expect(capped.length).toBeLessThanOrEqual(MAX_RESULT_CHARS)
    expect(capped.length).toBeGreaterThan(MAX_RESULT_CHARS - 10)
    expect(capResult(capped)).toBe(capped)
  })

  it("doesn't cut a character in two", () => {
    // An emoji is two code units. Whatever the cap, the kept part ends on a
    // whole one.
    const content = '😀'.repeat(500)
    for (const max of [400, 401]) {
      const kept = capResult(content, max).split('\n')[0]!
      expect(kept.length % 2).toBe(0)
      expect(kept).toBe('😀'.repeat(kept.length / 2))
    }
  })
})
