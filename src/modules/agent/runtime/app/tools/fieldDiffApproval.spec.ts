// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { splitIntoSegments } from '#blokkli/editor/helpers/diff'
import type { ApprovalItem } from '#blokkli/editor/components/DiffApproval/types'
import {
  decideFieldUpdates,
  fieldUpdateFailure,
  rejectedFieldLines,
  rejectedWithoutReasonMessage,
} from './fieldDiffApproval'

function item(before: string, after: string): ApprovalItem {
  return {
    id: 1,
    uuid: 'block-1',
    fieldName: 'text',
    fieldLabel: 'Text',
    value: after,
    segments: splitIntoSegments(before, after, 'markup') ?? undefined,
  }
}

describe('decideFieldUpdates', () => {
  it('writes the proposed value verbatim when every segment is accepted', () => {
    // Reassembling is only needed for a genuine partial accept. Doing it when
    // everything was accepted pushes the whole field through the DOM and
    // rewrites content nobody touched — entities decode, `<br />` becomes
    // `<br>` — straight into the stored value.
    const before = '<p>Preis 10 &mdash; alt</p><p>Zeile A<br />Zeile B</p>'
    const after = '<p>Preis 10 &mdash; neu</p><p>Zeile A<br />Zeile B</p>'
    const result = decideFieldUpdates([item(before, after)], {}, {})
    expect(result.updates).toHaveLength(1)
    expect(result.updates[0]!.fieldValue).toBe(after)
  })

  it('still reassembles when a segment is rejected', () => {
    const before = '<p>Alt A</p><p>Alt B</p>'
    const after = '<p>Neu A</p><p>Neu B</p>'
    const result = decideFieldUpdates(
      [item(before, after)],
      { '1:1': false },
      {},
    )
    expect(result.updates[0]!.fieldValue).toBe('<p>Neu A</p><p>Alt B</p>')
  })

  it('writes nothing when every segment is rejected', () => {
    const before = '<p>Alt A</p><p>Alt B</p>'
    const after = '<p>Neu A</p><p>Neu B</p>'
    const result = decideFieldUpdates(
      [item(before, after)],
      { '1:0': false, '1:1': false },
      {},
    )
    expect(result.updates).toHaveLength(0)
  })
})

/**
 * A user who rejects a whole text decides each of its changes, and gives the
 * reason at each. The agent is told once that the text was rejected, and why:
 * the field is as it was, so its chunks need no naming.
 */
describe('decideFieldUpdates with a text whose every change is rejected', () => {
  const before = '<p>Alt A</p><p>Alt B</p><p>Alt C</p>'
  const after = '<p>Neu A</p><p>Neu B</p><p>Neu C</p>'
  const none = { '1:0': false, '1:1': false, '1:2': false }

  it('reports one rejected text when every chunk has the same reason', () => {
    const result = decideFieldUpdates([item(before, after)], none, {
      '1:0': 'Als Liste',
      '1:1': 'Als Liste',
      '1:2': 'Als Liste',
    })
    expect(result.rejectedByUser).toEqual({
      'block-1': { text: { reasonForRejection: 'Als Liste' } },
    })
    expect(result.totalCount).toBe(3)
    expect(result.acceptedCount).toBe(0)
    expect(
      rejectedFieldLines(
        'block-1',
        'text',
        result.rejectedByUser['block-1']!.text!,
      ),
    ).toEqual(['- block-1 "text" (reason: Als Liste)'])
  })

  it('takes a reason given at one of its chunks for the text', () => {
    const result = decideFieldUpdates([item(before, after)], none, {
      '1:1': 'Als Liste',
    })
    expect(result.rejectedByUser).toEqual({
      'block-1': { text: { reasonForRejection: 'Als Liste' } },
    })
    // Nothing is left to ask about.
    expect(rejectedWithoutReasonMessage(result.rejectedByUser)).toBeUndefined()
  })

  it('reports one rejected text when no chunk has a reason', () => {
    const result = decideFieldUpdates([item(before, after)], none, {})
    expect(result.rejectedByUser).toEqual({
      'block-1': { text: { reasonForRejection: '' } },
    })
    // One text to ask about, not "some changes".
    expect(rejectedWithoutReasonMessage(result.rejectedByUser)).toContain(
      '"text" of paragraph block-1',
    )
  })

  it("keeps each chunk's reason when they differ", () => {
    const result = decideFieldUpdates([item(before, after)], none, {
      '1:0': 'Zu lang',
      '1:1': 'Zu werblich',
      '1:2': 'Zu lang',
    })
    const field = result.rejectedByUser['block-1']!.text!
    expect(field.reasonForRejection).toBe('')
    expect(field.partial?.accepted).toBe(0)
    expect(
      field.partial?.rejectedSegments.map((s) => s.reasonForRejection),
    ).toEqual(['Zu lang', 'Zu werblich', 'Zu lang'])
    // Nothing of it was written, and the agent's message says so with each
    // chunk's reason.
    expect(rejectedFieldLines('block-1', 'text', field)).toEqual([
      '- block-1 "text": every change rejected',
      '  · rejected <p> (matched) (reason: Zu lang)',
      '  · rejected <p> (matched) (reason: Zu werblich)',
      '  · rejected <p> (matched) (reason: Zu lang)',
    ])
  })

  it('keeps the chunks of a text of which a part was accepted', () => {
    const result = decideFieldUpdates(
      [item(before, after)],
      { '1:1': false, '1:2': false },
      { '1:1': 'Als Liste', '1:2': 'Als Liste' },
    )
    const field = result.rejectedByUser['block-1']!.text!
    expect(field.partial?.accepted).toBe(1)
    expect(field.partial?.rejectedSegments).toHaveLength(2)
  })
})

/**
 * Fields whose changes shared a single highlight — because the field has no
 * editable element of its own — are decided in one click. The user never saw
 * the chunks as separate choices, so the result must not claim they judged
 * each one.
 */
describe('decideFieldUpdates with atomic items', () => {
  const before = '<p>Alt A</p><p>Alt B</p>'
  const after = '<p>Neu A</p><p>Neu B</p>'

  it('counts a merged field as one decision, not one per chunk', () => {
    const result = decideFieldUpdates([item(before, after)], {}, {}, {}, [1])
    expect(result.totalCount).toBe(1)
    expect(result.acceptedCount).toBe(1)
  })

  it('writes the proposed value verbatim when accepted', () => {
    // Not the reassembled value: that round-trips the field through the DOM
    // and rewrites content the user never touched.
    const result = decideFieldUpdates([item(before, after)], {}, {}, {}, [1])
    expect(result.updates).toHaveLength(1)
    expect(result.updates[0]!.fieldValue).toBe(after)
  })

  it('reports a plain field rejection, with no invented per-chunk verdict', () => {
    // The decision is read off any chunk key — they move together.
    const result = decideFieldUpdates(
      [item(before, after)],
      { '1:0': false, '1:1': false },
      { '1:0': 'Zu werblich' },
      {},
      [1],
    )
    expect(result.updates).toHaveLength(0)
    const field = result.rejectedByUser['block-1']!.text!
    expect(field.reasonForRejection).toBe('Zu werblich')
    expect(field.partial).toBeUndefined()
  })

  // The same input without the flag, with a reason of its own for each chunk:
  // the user told the chunks apart, so each is reported.
  it('still reports per-chunk detail when the item was NOT merged', () => {
    const result = decideFieldUpdates(
      [item(before, after)],
      { '1:0': false, '1:1': false },
      { '1:0': 'Zu werblich', '1:1': 'Zu lang' },
      {},
      [],
    )
    expect(result.totalCount).toBe(2)
    const field = result.rejectedByUser['block-1']!.text!
    expect(field.partial?.accepted).toBe(0)
    expect(field.partial?.rejectedSegments).toHaveLength(2)
  })

  // The downstream consequence: a per-chunk verdict pushes enough entries
  // into the follow-up message to trip its "3 or more" branch, losing the
  // specific instruction for a single field. A text whose chunks were each
  // rejected without a reason is one rejected text too, so it keeps it as well.
  it('keeps the precise follow-up instruction when rejected without a reason', () => {
    const threeChunks = {
      ...item(
        '<p>Alt A</p><p>Alt B</p><p>Alt C</p>',
        '<p>Neu A</p><p>Neu B</p><p>Neu C</p>',
      ),
    }
    const selected = { '1:0': false, '1:1': false, '1:2': false }

    const merged = decideFieldUpdates([threeChunks], selected, {}, {}, [1])
    expect(rejectedWithoutReasonMessage(merged.rejectedByUser)).toContain(
      'ask_question',
    )
    expect(rejectedWithoutReasonMessage(merged.rejectedByUser)).toContain(
      '"text" of paragraph block-1',
    )

    const perChunk = decideFieldUpdates([threeChunks], selected, {}, {}, [])
    expect(rejectedWithoutReasonMessage(perChunk.rejectedByUser)).toBe(
      rejectedWithoutReasonMessage(merged.rejectedByUser),
    )

    // Chunks that the user told apart, by reasons that differ, are still
    // asked about chunk by chunk: here the third, which has none.
    const apart = decideFieldUpdates(
      [threeChunks],
      selected,
      { '1:0': 'Zu lang', '1:1': 'Zu werblich' },
      {},
      [],
    )
    expect(rejectedWithoutReasonMessage(apart.rejectedByUser)).toContain(
      'a <p> change in "text" of paragraph block-1',
    )
  })

  it('leaves an unsegmented item alone even when listed as atomic', () => {
    const plain: ApprovalItem = {
      id: 2,
      uuid: 'block-2',
      fieldName: 'title',
      fieldLabel: 'Title',
      value: 'Neuer Titel',
    }
    const result = decideFieldUpdates([plain], {}, {}, {}, [2])
    expect(result.totalCount).toBe(1)
    expect(result.updates[0]!.fieldValue).toBe('Neuer Titel')
  })

  it('lets a manual edit win over the atomic flag', () => {
    // An edited item collapses to a whole-field unit keyed by item id, which
    // the edit branch handles before segmentation is considered at all.
    const result = decideFieldUpdates(
      [item(before, after)],
      {},
      {},
      { '1': 'Von Hand geschrieben' },
      [1],
    )
    expect(result.updates[0]!.fieldValue).toBe('Von Hand geschrieben')
    expect(result.editedFields).toHaveLength(1)
  })
})

describe('fieldUpdateFailure', () => {
  it('says that nothing was written when the backend refused the values', () => {
    const failure = fieldUpdateFailure({
      success: false,
      state: null,
      errors: ['Too long.'],
    })
    expect(failure).toContain('- Too long.')
    expect(failure).toContain('None of the values were written.')
  })

  it("doesn't say so when the request itself failed", () => {
    const failure = fieldUpdateFailure({
      success: false,
      state: null,
      requestFailed: 'Failed to fetch',
    })
    expect(failure).toContain('Failed to fetch')
    expect(failure).toContain("It isn't known whether the change was saved.")
    expect(failure).not.toContain('None of the values')
    expect(failure).not.toContain('rejected')
  })
})
