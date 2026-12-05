// The scope of a composition: in the compiler, and in the editor, which checks
// that a stored source belongs to the output it reads. No imports outside this
// folder.

/**
 * The composition's scope, the value of its wrapper's `data-bkc`: FNV-1a (32
 * bits) of the stored source, so copies of a composition share it and a
 * change of a paragraph's field value doesn't change it. Not the paragraph's
 * UUID, which changes with every copy. The source is stored beside the signed
 * output, which holds its scope: a source whose scope differs belongs to
 * another output.
 */
export function scopeOf(storedSource: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < storedSource.length; i++) {
    h ^= storedSource.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return 'c' + (h >>> 0).toString(36)
}
