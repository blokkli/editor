// Reads a compiled composition, whatever version the compiler wrote: the
// renderer reads every version, converting old ones when it reads them, so
// nothing stored goes blank when the format changes. No imports outside this
// folder.

import { COMPOSITION_FORMAT_VERSION } from './format'
import type { CompiledComposition } from './format'

/** Each converts a version to the next one: none yet at version 1. */
const CONVERTERS: Record<number, (value: Record<string, unknown>) => unknown> =
  {}

/**
 * The compiled composition, converted to the current version; `'newer'` for a
 * version this renderer doesn't know yet (a tab from before a deploy), null for
 * anything else.
 */
export function readCompiled(
  compiled: string,
): CompiledComposition | 'newer' | null {
  let value: unknown
  try {
    value = JSON.parse(compiled)
  } catch {
    return null
  }
  if (!value || typeof value !== 'object') return null
  let version = (value as { version?: unknown }).version
  if (
    typeof version !== 'number' ||
    !Number.isInteger(version) ||
    version < 1
  ) {
    return null
  }
  if (version > COMPOSITION_FORMAT_VERSION) return 'newer'
  while (version < COMPOSITION_FORMAT_VERSION) {
    const convert = CONVERTERS[version]
    if (!convert) return null
    value = convert(value as Record<string, unknown>)
    version++
  }
  const result = value as Partial<CompiledComposition>
  return typeof result.scope === 'string' &&
    typeof result.source === 'string' &&
    Array.isArray(result.tree) &&
    Array.isArray(result.css)
    ? (result as CompiledComposition)
    : null
}
