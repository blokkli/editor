import type { UsageTurn } from '#blokkli/agent/shared/types'

/**
 * The usage turns of a conversation, and the one that is a request's
 * partial usage: what the request took, told when its response began.
 */
export type UsageList = {
  turns: UsageTurn[]
  /** The index of the partial usage that its request's end replaces. */
  open: number | null
}

/**
 * Adds what the server tells of a request's usage. It tells it twice: what
 * the request took when its response begins (`partial`), and all of it at
 * the response's end, which replaces the first. A response that the user
 * stops has only the first, which then stays.
 *
 * Other usage (the routing's, a field edit stream's) is added to the turns
 * as it is: it can come between the two.
 */
export function addRequestUsage(
  list: UsageList,
  turn: UsageTurn,
  partial: boolean,
): UsageList {
  if (partial) {
    return { turns: [...list.turns, turn], open: list.turns.length }
  }
  if (list.open === null || list.open >= list.turns.length) {
    return { turns: [...list.turns, turn], open: null }
  }
  return {
    turns: list.turns.map((existing, index) =>
      index === list.open ? turn : existing,
    ),
    open: null,
  }
}

/**
 * What a usage turn cost, in the currency of its pricing: nothing when the
 * model has no pricing.
 *
 * Tokens written to the cache cost by how long they are kept. A turn without
 * the hour's count (an earlier one, or another provider's) kept all of them
 * for five minutes.
 */
export function usageCost(turn: UsageTurn): number {
  const { pricing } = turn
  if (!pricing) return 0
  const written1h = turn.cacheCreation1hInputTokens ?? 0
  const written5m = turn.cacheCreationInputTokens - written1h
  return (
    (turn.inputTokens * pricing.input +
      written5m * pricing.cacheWrite +
      written1h * (pricing.cacheWrite1h ?? pricing.input * 2) +
      turn.cacheReadInputTokens * pricing.cacheRead +
      turn.outputTokens * pricing.output) /
    1_000_000
  )
}
