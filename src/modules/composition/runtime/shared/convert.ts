// Reads a compiled composition, whatever version the compiler wrote: the
// renderer reads every version, converting old ones when it reads them, so
// nothing stored goes blank when the format changes. No imports outside this
// folder.

import { COMPOSITION_FORMAT_VERSION } from './format'
import type { CompiledComposition, EncodedComposition } from './format'
import { decodeCss, decodeTree } from './compact'
import { SCOPE_PATTERN } from './css'

/** Each converts a version to the next one. */
const CONVERTERS: Record<number, (value: Record<string, unknown>) => unknown> =
  {
    // Version 2 adds the texts of the paragraph (`['$', key]`): a version 1
    // tree has none, and reads as it is.
    1: (value) => ({ ...value, version: 2 }),
    // Version 3 adds markup texts (`['$h', key]`): a version 2 tree has none.
    2: (value) => ({ ...value, version: 3 }),
  }

/**
 * The compiled composition, converted to the current version and decoded from
 * its short form into nodes (`compact.ts`), still unchecked; `'newer'` for a
 * version this renderer doesn't know yet (a tab from before a deploy), null for
 * anything else. The scope must be one the compiler writes: the renderer
 * builds the selectors' prefix from it.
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
  const result = value as Partial<EncodedComposition>
  if (
    typeof result.scope !== 'string' ||
    !SCOPE_PATTERN.test(result.scope) ||
    !Array.isArray(result.tree) ||
    !Array.isArray(result.css) ||
    !result.tree.every(
      (node) => typeof node === 'string' || Array.isArray(node),
    ) ||
    !result.css.every((node) => Array.isArray(node))
  ) {
    return null
  }
  return {
    version: COMPOSITION_FORMAT_VERSION,
    scope: result.scope,
    tree: decodeTree(result.tree),
    css: decodeCss(result.css),
  }
}
