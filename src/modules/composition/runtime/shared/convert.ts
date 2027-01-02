// Reads a compiled composition in the format's version. No imports outside
// this folder.

import { COMPOSITION_FORMAT_VERSION } from './format'
import type { CompiledComposition, EncodedComposition } from './format'
import { decodeCss, decodeTree } from './compact'
import { SCOPE_PATTERN } from './css'

/**
 * The compiled composition, decoded from its short form into nodes
 * (`compact.ts`), still unchecked; `'newer'` for a version this renderer
 * doesn't know yet (a tab from before a deploy), null for anything else. The
 * scope must be one the compiler writes: the renderer builds the selectors'
 * prefix from it.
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
  const version = (value as { version?: unknown }).version
  if (typeof version === 'number' && version > COMPOSITION_FORMAT_VERSION) {
    return 'newer'
  }
  if (version !== COMPOSITION_FORMAT_VERSION) return null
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
