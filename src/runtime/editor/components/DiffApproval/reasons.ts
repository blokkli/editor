/**
 * What the user decided in the approval, and the reasons for what is rejected.
 *
 * A rejected change has a reason of its own. When all of a block's changes are
 * rejected and none has one, they have one reason between them. Which of the
 * two a block has (`single`) is decided when a change is accepted or
 * rejected, never while a reason is typed: a field must not come or go under
 * the cursor.
 */
export type Decisions = {
  /** By unit key. Anything but `false` is accepted. */
  selected: Record<string, boolean>
  /** Each change's own reason, by unit key. */
  reasons: Record<string, string>
  /** The reason for all of a block's changes, by the group's uuid. */
  shared: Record<string, string>
  /** Whether a block's changes have one reason between them, by its uuid. */
  single: Record<string, boolean>
}

/** A block's changes, as the decisions need them. */
export type DecisionGroup = {
  uuid: string
  /** The keys of its units. */
  keys: string[]
}

/** Every change accepted, no reason given. */
export function createDecisions(groups: DecisionGroup[]): Decisions {
  const state: Decisions = { selected: {}, reasons: {}, shared: {}, single: {} }
  for (const group of groups) {
    state.shared[group.uuid] = ''
    state.single[group.uuid] = false
    for (const key of group.keys) {
      state.selected[key] = true
      state.reasons[key] = ''
    }
  }
  return state
}

function isRejected(state: Decisions, key: string): boolean {
  return state.selected[key] === false
}

/**
 * Accept or reject changes of a block (`values`, by unit key), and decide anew
 * whether the block has one reason for all.
 *
 * When one of several changes that had a reason between them is accepted after
 * all, the ones still rejected keep that reason, each as its own.
 *
 * `group` is the block as it is now: after a manual edit, a text's chunks are
 * one change with a key the state hasn't seen.
 */
export function decide(
  state: Decisions,
  group: DecisionGroup,
  values: Record<string, boolean>,
): void {
  for (const key of group.keys) {
    state.selected[key] ??= true
    state.reasons[key] ??= ''
  }
  state.shared[group.uuid] ??= ''

  const wasSingle = !!state.single[group.uuid]
  for (const [key, value] of Object.entries(values)) {
    state.selected[key] = value
  }

  const rejected = group.keys.filter((key) => isRejected(state, key))
  const shared = state.shared[group.uuid]
  if (
    wasSingle &&
    shared &&
    rejected.length > 0 &&
    rejected.length < group.keys.length
  ) {
    for (const key of rejected) {
      state.reasons[key] = shared
    }
    state.shared[group.uuid] = ''
  }

  state.single[group.uuid] =
    group.keys.length > 1 &&
    rejected.length === group.keys.length &&
    // A reason that a change already has stays where it was written.
    group.keys.every((key) => !state.reasons[key])
}

/** The reason that a rejected change has: its own, or the one for all. */
export function givenReason(
  state: Decisions,
  group: DecisionGroup,
  key: string,
): string {
  return (
    (state.single[group.uuid]
      ? state.shared[group.uuid]
      : state.reasons[key]) ?? ''
  )
}

/**
 * The reasons as the approval hands them on, by unit key: a block's one reason
 * is the reason of each of its changes.
 */
export function reasonsForApply(
  state: Decisions,
  groups: DecisionGroup[],
): Record<string, string> {
  const reasons: Record<string, string> = {}
  for (const group of groups) {
    for (const key of group.keys) {
      reasons[key] = givenReason(state, group, key)
    }
  }
  return reasons
}
