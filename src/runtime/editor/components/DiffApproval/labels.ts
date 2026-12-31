import type { AtomicSegment } from '#blokkli/editor/helpers/diff'

/**
 * What a chunk of a text is, for its name in the approval's list ("Paragraph
 * 2"). `other` has no name: it is shown by its tag.
 */
export type ChunkKind =
  | 'paragraph'
  | 'listItem'
  | 'heading'
  | 'quote'
  | 'list'
  | 'table'
  | 'other'

const KINDS: Record<string, ChunkKind> = {
  p: 'paragraph',
  li: 'listItem',
  blockquote: 'quote',
  ul: 'list',
  ol: 'list',
  table: 'table',
}

export function chunkKind(tag: string): ChunkKind {
  // The headings of all levels are one kind: an h2 and an h3 of one text
  // would both be "Heading 1" otherwise.
  if (/^h[1-6]$/.test(tag)) {
    return 'heading'
  }
  return KINDS[tag] ?? 'other'
}

/**
 * Which one of its kind a chunk is in its text, from 1 (`atoms`: all of the
 * text's chunks, the unchanged ones too). A chunk without a name is counted
 * among those of its tag.
 *
 * In the new text, so a removed chunk isn't counted; but a removed chunk's own
 * number is its place in the old text, where a new chunk isn't counted.
 */
export function chunkNumber(
  atoms: AtomicSegment[],
  atom: AtomicSegment,
): number {
  const kind = chunkKind(atom.tag)
  const absent = atom.status === 'deleted' ? 'inserted' : 'deleted'
  let number = 0
  for (const other of atoms) {
    const isSameKind =
      kind === 'other' ? other.tag === atom.tag : chunkKind(other.tag) === kind
    if (isSameKind && (other === atom || other.status !== absent)) {
      number++
    }
    if (other === atom) {
      break
    }
  }
  return number
}
