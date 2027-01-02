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
   * Saves a change of the agent. What it does to the history isn't reported;
   * what the user changed before it and after it is.
   */
  own: <T>(save: () => Promise<T>) => Promise<T>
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

/** Entries of the history that a report is made of. */
type Found = {
  made: MutationItem[]
  undone: MutationItem[]
  rewritten: boolean
}

function nothing(): Found {
  return { made: [], undone: [], rewritten: false }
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
 * The agent's own changes make entries too. It saves them through `own()`,
 * which leaves them out. The editor can't be used while a change is saved, so
 * every entry of that time is the agent's.
 */
export function createPageChangesTracker(
  history: () => History,
): PageChangesTracker {
  // The place of the last report.
  let last: HistoryCursor | null = null
  // From where on the history is still to be read: the last report, or the
  // agent's own change after it. `found` is what came before that change.
  let from: HistoryCursor | null = null
  let found = nothing()
  let by: PageChanges['by'] = 'user'
  // Another number for each conversation.
  let conversation = 0

  function now(): HistoryCursor {
    const { mutations, index } = history()
    return { index, signature: computeHistorySignature(mutations, index) }
  }

  /** What was found so far, and what changed since. */
  function collect(): Found {
    // A conversation's first report: the model hasn't seen the page yet.
    if (!from) return nothing()
    const { mutations, index } = history()

    // The entry at that place is gone: undone and replaced by another, or
    // the whole history was published or discarded.
    if (!isHistorySnapshotReachable(mutations, from.index, from.signature)) {
      return { ...found, rewritten: true }
    }
    return {
      made: [...found.made, ...mutations.slice(from.index + 1, index + 1)],
      undone: [
        ...found.undone,
        ...mutations.slice(Math.max(index, -1) + 1, from.index + 1).reverse(),
      ],
      rewritten: found.rewritten,
    }
  }

  function report(changes: Found): PageChanges | undefined {
    const made = listed(changes.made)
    const undone = listed(changes.undone)
    if (!made.list.length && !undone.list.length && !changes.rewritten) {
      return undefined
    }
    const omitted = made.omitted + undone.omitted
    return {
      by,
      made: made.list,
      undone: undone.list,
      ...(omitted ? { omitted } : {}),
      ...(changes.rewritten ? { rewritten: true } : {}),
    }
  }

  function read() {
    return { changes: report(collect()), cursor: now() }
  }

  function startAt(cursor: HistoryCursor | null, whose: PageChanges['by']) {
    last = cursor
    from = cursor
    found = nothing()
    by = whose
  }

  function reported(cursor: HistoryCursor): void {
    startAt(cursor, 'user')
  }

  return {
    read,
    reported,
    take() {
      const { changes, cursor } = read()
      reported(cursor)
      return changes
    },
    async own(save) {
      const current = conversation
      found = collect()
      if (from) from = now()
      try {
        return await save()
      } finally {
        // Not if the panel shows another conversation by now: it has a place
        // of its own.
        if (from && conversation === current) from = now()
      }
    },
    resume(cursor) {
      conversation++
      startAt(cursor, 'unknown')
    },
    reset() {
      conversation++
      startAt(null, 'user')
    },
    cursor: () => last,
  }
}
