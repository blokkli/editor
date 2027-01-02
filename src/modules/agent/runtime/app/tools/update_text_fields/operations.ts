import { applyOperationsTraced } from '../helpers'

/** A search and its replacement, with its place in the call's `operations`. */
export type CallOperation = {
  index: number
  uuid: string
  fieldName: string
  search: string
  replace: string
  selector?: boolean
}

/** An operation that found nothing to replace. */
export type MissedOperation = Pick<
  CallOperation,
  'index' | 'uuid' | 'fieldName' | 'search'
>

/** A field with the value its operations give it. */
export type OperatedField = {
  uuid: string
  fieldName: string
  current: string
  value: string
}

/**
 * Apply a call's operations, each field's to its current value and in the
 * call's order. `currentValue` returns null for a field that takes no
 * operations: its operations are left out, and not counted as missed.
 */
export function applyCallOperations(
  operations: CallOperation[],
  currentValue: (uuid: string, fieldName: string) => string | null,
): { fields: OperatedField[]; missed: MissedOperation[] } {
  const byField = new Map<string, CallOperation[]>()
  for (const operation of operations) {
    const key = `${operation.uuid}::${operation.fieldName}`
    const group = byField.get(key)
    if (group) {
      group.push(operation)
    } else {
      byField.set(key, [operation])
    }
  }

  const fields: OperatedField[] = []
  const missed: MissedOperation[] = []
  for (const group of byField.values()) {
    const { uuid, fieldName } = group[0]!
    const current = currentValue(uuid, fieldName)
    if (current === null) continue

    const applied = applyOperationsTraced(current, group)
    fields.push({ uuid, fieldName, current, value: applied.value })
    for (const at of applied.unmatched) {
      const { index, search } = group[at]!
      missed.push({ index, uuid, fieldName, search })
    }
  }

  return { fields, missed: missed.sort((a, b) => a.index - b.index) }
}

/** As much of a search as tells the model which one it was. */
const SEARCH_SHOWN = 80

/**
 * What the model is told about its operations that found nothing to replace:
 * each by its place in the call, which is also its path for a retry
 * (`operations.3.search`). `changed` is whether the call has a change beside
 * them. Without one the call fails with this, so that it isn't taken for a
 * call that had nothing to do.
 */
export function missedOperationsMessage(
  missed: MissedOperation[],
  changed: boolean,
): string | undefined {
  if (!missed.length) return undefined
  const list = missed
    .map((operation) => {
      const search =
        operation.search.length > SEARCH_SHOWN
          ? operation.search.slice(0, SEARCH_SHOWN) + '…'
          : operation.search
      return `operations.${operation.index} ("${operation.uuid}" ${operation.fieldName}, search ${JSON.stringify(search)})`
    })
    .join(', ')
  const count = `${missed.length} operation(s) found nothing to replace`
  const hint =
    "A search has to be in the field's stored value as it is there (get_content_fields returns it), and a selector has to match an element of it."
  return changed
    ? `${count} and are not part of the change: ${list}. ${hint}`
    : `Nothing was changed: ${count}: ${list}. ${hint}`
}
