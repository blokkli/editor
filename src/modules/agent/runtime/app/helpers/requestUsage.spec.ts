import { describe, expect, it } from 'vitest'
import type { UsageTurn } from '#blokkli/agent/shared/types'
import { addRequestUsage, type UsageList } from './requestUsage'

function turn(inputTokens: number, outputTokens = 0): UsageTurn {
  return {
    inputTokens,
    outputTokens,
    cacheCreationInputTokens: 0,
    cacheReadInputTokens: 0,
    pricing: null,
  }
}

const empty: UsageList = { turns: [], open: null }

describe('addRequestUsage', () => {
  it("replaces what a request took by the request's usage at its end", () => {
    const began = addRequestUsage(empty, turn(100), true)
    expect(began.turns).toEqual([turn(100)])

    const ended = addRequestUsage(began, turn(100, 20), false)
    expect(ended).toEqual({ turns: [turn(100, 20)], open: null })
  })

  // A tool of the response reports a usage of its own (a field edit
  // stream), between the response's beginning and its end.
  it('keeps a usage that came in between', () => {
    const began = addRequestUsage(empty, turn(100), true)
    const between = { ...began, turns: [...began.turns, turn(7, 3)] }

    expect(addRequestUsage(between, turn(100, 20), false).turns).toEqual([
      turn(100, 20),
      turn(7, 3),
    ])
  })

  it('keeps what a stopped request took', () => {
    const stopped = addRequestUsage(empty, turn(100), true)
    const next = addRequestUsage(stopped, turn(150), true)
    expect(next.turns).toEqual([turn(100), turn(150)])

    expect(addRequestUsage(next, turn(150, 30), false).turns).toEqual([
      turn(100),
      turn(150, 30),
    ])
  })

  // A provider that reports its usage only at a response's end.
  it("adds a request's usage that nothing came before", () => {
    const first = addRequestUsage(empty, turn(100, 20), false)
    expect(addRequestUsage(first, turn(150, 30), false)).toEqual({
      turns: [turn(100, 20), turn(150, 30)],
      open: null,
    })
  })
})
