import { describe, it, expect } from 'vitest'
import type { SelectedBlock } from '../../shared/types'
import { selectionNote } from './selectionNote'

function block(bundle: string, uuid: string): SelectedBlock {
  return { uuid, bundle, label: bundle }
}

describe('selectionNote', () => {
  it('names a single block', () => {
    expect(selectionNote([block('text', 'aaa')])).toBe(
      'The user had these paragraphs selected in the editor when they sent their message: text (aaa).',
    )
  })

  it('names several blocks in order, comma separated', () => {
    const blocks = [
      block('text', 'aaa'),
      block('title', 'bbb'),
      block('image', 'ccc'),
    ]
    expect(selectionNote(blocks)).toBe(
      'The user had these paragraphs selected in the editor when they sent their message: text (aaa), title (bbb), image (ccc).',
    )
  })

  it('ignores the label — bundle and uuid identify the block', () => {
    const note = selectionNote([
      { uuid: 'aaa', bundle: 'text', label: 'Fliesstext' },
    ])
    expect(note).not.toContain('Fliesstext')
  })

  // The null cases carry meaning: no note tells the LLM the selection was
  // empty, so these must never fall back to an empty-looking note.
  it('returns null for an empty array', () => {
    expect(selectionNote([])).toBeNull()
  })

  it('returns null when omitted', () => {
    expect(selectionNote()).toBeNull()
  })
})
