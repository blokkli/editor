import { isRecord } from '../../../shared/isRecord'
import { applyEdits, describeFailures } from '../../../shared/textEdits'
import type {
  EditFailure,
  EditHints,
  TextEdit,
} from '../../../shared/textEdits'

/** What `retry_tool_call` changes of a refused call's input. */
export type InputChanges = {
  /** New values of properties, by their paths. */
  set?: Record<string, unknown>
  /** Replacements of text inside string properties, in order. */
  edits?: (TextEdit & { path: string })[]
}

/** What the model is told about an `old_string` that isn't in a property. */
const EDIT_HINTS: EditHints = {
  missing: 'copy the text exactly from the refused call, whitespace included.',
}

/**
 * Names that are no property of an input: assigning to them would reach the
 * prototype of every object.
 */
const NEVER_A_PROPERTY = new Set(['__proto__', 'prototype', 'constructor'])

/**
 * The property names of a path ("texts.title", "paragraphs.0.bundle"), or
 * null for what isn't one. A name with a "." in it has no path: its parent
 * is replaced as a whole.
 */
function namesOf(path: string): string[] | null {
  const names = path.split('.')
  return names.every((name) => name && !NEVER_A_PROPERTY.has(name))
    ? names
    : null
}

type Container = Record<string, unknown> | unknown[]

function isContainer(value: unknown): value is Container {
  return isRecord(value) || Array.isArray(value)
}

/** The place of an item in a list, or of the item after its last one. */
function indexIn(list: unknown[], name: string): number | null {
  if (!/^\d+$/.test(name)) return null
  const index = Number(name)
  return index <= list.length ? index : null
}

const NOT_A_PATH = 'a path is property names joined by ".".'

/** Why a name is no place in a list. */
function notAnItem(list: unknown[], at: string): string {
  return `"${at}" of the refused input is a list of ${list.length}: give an item by its number, from 0.`
}

/** The value at a path, or undefined when there is none. */
function valueAt(root: Record<string, unknown>, names: string[]): unknown {
  let value: unknown = root
  for (const name of names) {
    if (Array.isArray(value)) {
      const index = indexIn(value, name)
      value = index === null ? undefined : value[index]
    } else if (isRecord(value) && Object.hasOwn(value, name)) {
      value = value[name]
    } else {
      return undefined
    }
  }
  return value
}

/**
 * Sets the value at a path, adding the objects on the way that aren't
 * there. Returns why it can't, or null.
 */
function setAt(
  root: Record<string, unknown>,
  names: string[],
  value: unknown,
): string | null {
  let container: Container = root
  for (const [depth, name] of names.entries()) {
    const at = names.slice(0, depth).join('.')
    const isLast = depth === names.length - 1

    if (Array.isArray(container)) {
      const index = indexIn(container, name)
      if (index === null) return notAnItem(container, at)
      if (isLast) {
        container[index] = value
        return null
      }
      const item: unknown = container[index]
      if (item === undefined) {
        const added = {}
        container[index] = added
        container = added
      } else if (isContainer(item)) {
        container = item
      } else {
        return noProperties(`${at}.${name}`)
      }
      continue
    }

    if (isLast) {
      container[name] = value
      return null
    }
    const next: unknown = Object.hasOwn(container, name)
      ? container[name]
      : undefined
    if (next === undefined) {
      const added = {}
      container[name] = added
      container = added
    } else if (isContainer(next)) {
      container = next
    } else {
      return noProperties(at ? `${at}.${name}` : name)
    }
  }
  return null
}

function noProperties(at: string): string {
  return `"${at}" of the refused input has no properties. Replace "${at}" as a whole.`
}

/**
 * A refused call's input with the changes of a retry: `set` first, then
 * `edits`, each edit to its property as the edits before it left it (by
 * `edit_composition`'s rules, see `applyEdits`).
 *
 * All or nothing: when a change doesn't apply, the result is every change
 * that doesn't, and no input. The input that was given is never changed: it
 * is the conversation's.
 */
export function changedInput(
  refused: Record<string, unknown>,
  changes: InputChanges,
): { input: Record<string, unknown> } | { error: string } {
  const input = structuredClone(refused)
  const errors: string[] = []

  for (const [path, value] of Object.entries(changes.set ?? {})) {
    const names = namesOf(path)
    const error = names ? setAt(input, names, value) : NOT_A_PATH
    if (error) errors.push(`set "${path}": ${error}`)
  }

  // The edits of one property apply together: its text is what the edits
  // before them left. Each keeps its number in the call for the error.
  const edits = changes.edits ?? []
  const byPath = new Map<string, number[]>()
  edits.forEach((edit, index) => {
    byPath.set(edit.path, [...(byPath.get(edit.path) ?? []), index])
  })

  const failures: EditFailure[] = []
  for (const [path, indexes] of byPath) {
    const names = namesOf(path)
    if (!names) {
      errors.push(`edits "${path}": ${NOT_A_PATH}`)
      continue
    }
    const text = valueAt(input, names)
    if (typeof text !== 'string') {
      errors.push(
        text === undefined
          ? `edits "${path}": the refused input has no "${path}". Add it with set.`
          : `edits "${path}": "${path}" of the refused input is not text. Replace it with set.`,
      )
      continue
    }
    const applied = applyEdits(
      text,
      indexes.map((index) => edits[index]!),
    )
    if ('failures' in applied) {
      failures.push(
        ...applied.failures.map((failure) => ({
          ...failure,
          index: indexes[failure.index]!,
        })),
      )
    } else {
      setAt(input, names, applied.text)
    }
  }

  if (failures.length) {
    failures.sort((a, b) => a.index - b.index)
    errors.push(describeFailures(failures, edits.length, EDIT_HINTS))
  }
  return errors.length ? { error: errors.join('\n') } : { input }
}
