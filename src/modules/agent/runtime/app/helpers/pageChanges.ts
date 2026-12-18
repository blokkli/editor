import type { MutationItem } from '#blokkli/editor/types/state'
import {
  MAX_PAGE_CHANGES,
  type PageChange,
  type PageChanges,
} from '../../shared/types'
import {
  computeHistorySignature,
  isHistorySnapshotReachable,
} from './historySignature'

/** A place in the editor's history: the entry that was applied last. */
export type HistoryCursor = {
  /** The entry's index, -1 before the first one. */
  index: number
  /** What tells the entry from another one at its index. */
  signature: string
}

type History = {
  mutations: MutationItem[]
  /** The index of the entry that was applied last. */
  index: number
}

export type PageChangesTracker = {
  /**
   * What changed since the last report, and where the history is now. The
   * report counts once it was sent: `reported()` with this cursor.
   */
  read: () => { changes?: PageChanges; cursor: HistoryCursor }
  /** The server has the report up to this place. */
  reported: (cursor: HistoryCursor) => void
  /** `read()` and `reported()` in one: for a report that is sent now. */
  take: () => PageChanges | undefined
  /**
   * Moves to where the history is now, without a report: the entries since
   * are the agent's own.
   */
  skip: () => void
  /**
   * Continues from a stored place: a restored conversation, or a message
   * that is replaced. What changed since isn't known to be the user's.
   */
  resume: (cursor: HistoryCursor | null) => void
  /** A new conversation: the model knows nothing of the page yet. */
  reset: () => void
  /** The place of the last report, to store with the conversation. */
  cursor: () => HistoryCursor | null
}

function describe(item: MutationItem): PageChange {
  const kind = item.pluginId || undefined
  const uuid = item.plugin?.affectedItemUuid || undefined
  return {
    label: item.plugin?.label || kind || 'Change',
    ...(kind ? { kind } : {}),
    ...(uuid ? { uuid } : {}),
  }
}

/** Each change of a paragraph once, and no more than a report lists. */
function listed(items: MutationItem[]): {
  list: PageChange[]
  omitted: number
} {
  const seen = new Set<string>()
  const unique = items.map(describe).filter((change) => {
    const id = `${change.label}|${change.uuid ?? ''}`
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
  return {
    list: unique.slice(0, MAX_PAGE_CHANGES),
    omitted: Math.max(0, unique.length - MAX_PAGE_CHANGES),
  }
}

/**
 * Tells what changed on the page between two reports to the server, from
 * the editor's history: its entries after the last report's are changes, a
 * history that is behind it has undone some.
 *
 * The agent's own tool calls make entries too. The caller skips those: a
 * report before the call, then `skip()` after it.
 */
export function createPageChangesTracker(
  history: () => History,
): PageChangesTracker {
  let last: HistoryCursor | null = null
  let by: PageChanges['by'] = 'user'

  function now(): HistoryCursor {
    const { mutations, index } = history()
    return { index, signature: computeHistorySignature(mutations, index) }
  }

  function changesSince(from: HistoryCursor): PageChanges | undefined {
    const { mutations, index } = history()

    // The entry of the last report is gone: undone and replaced by another,
    // or the whole history was published or discarded.
    if (!isHistorySnapshotReachable(mutations, from.index, from.signature)) {
      return { by, made: [], undone: [], rewritten: true }
    }
    if (index === from.index) return undefined

    const made = listed(mutations.slice(from.index + 1, index + 1))
    const undone = listed(
      mutations.slice(Math.max(index, -1) + 1, from.index + 1).reverse(),
    )
    const omitted = made.omitted + undone.omitted
    return {
      by,
      made: made.list,
      undone: undone.list,
      ...(omitted ? { omitted } : {}),
    }
  }

  function read() {
    return {
      // A conversation's first report: the model hasn't seen the page yet.
      changes: last ? changesSince(last) : undefined,
      cursor: now(),
    }
  }

  function reported(cursor: HistoryCursor): void {
    last = cursor
    by = 'user'
  }

  return {
    read,
    reported,
    take() {
      const { changes, cursor } = read()
      reported(cursor)
      return changes
    },
    skip() {
      reported(now())
    },
    resume(cursor) {
      last = cursor
      by = 'unknown'
    },
    reset() {
      last = null
      by = 'user'
    },
    cursor: () => last,
  }
}
