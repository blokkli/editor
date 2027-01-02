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
 * What the agent is told to do about a rejection without a reason depends on
 * how many there are: a text whose chunks are all rejected is one.
 */
describe('rejectedWithoutReasonMessage for a text whose every change is rejected', () => {
  const threeChunks = item(
    '<p>Alt A</p><p>Alt B</p><p>Alt C</p>',
    '<p>Neu A</p><p>Neu B</p><p>Neu C</p>',
  )
  const selected = { '1:0': false, '1:1': false, '1:2': false }

  // Three entries would get the vague "some changes were rejected".
  it('asks for alternatives for the text when no chunk has a reason', () => {
    const result = decideFieldUpdates([threeChunks], selected, {})
    const message = rejectedWithoutReasonMessage(result.rejectedByUser)
    expect(message).toContain('ask_question')
    expect(message).toContain('"text" of paragraph block-1')
  })

  // Chunks that the user told apart, by reasons that differ, are asked about
  // chunk by chunk: here the third, which has none.
  it('asks about the chunk without a reason when the others have their own', () => {
    const result = decideFieldUpdates([threeChunks], selected, {
      '1:0': 'Zu lang',
      '1:1': 'Zu werblich',
    })
    expect(rejectedWithoutReasonMessage(result.rejectedByUser)).toContain(
      'a <p> change in "text" of paragraph block-1',
    )
  })
})

/**
 * The approval's field for a reason has two rows, and Enter is a new line. In
 * the message to the agent a rejection is one line of a list.
 */
describe('a reason of several lines', () => {
  it('is put on one line for a rejected field', () => {
    const plain: ApprovalItem = {
      id: 2,
      uuid: 'block-2',
      fieldName: 'title',
      fieldLabel: 'Title',
      value: 'Neuer Titel',
    }
    const result = decideFieldUpdates(
      [plain],
      { '2': false },
      { '2': '  Zu lang.\n\nUnd zu förmlich.\n' },
    )
    const field = result.rejectedByUser['block-2']!.title!
    expect(field.reasonForRejection).toBe('Zu lang. Und zu förmlich.')
    expect(rejectedFieldLines('block-2', 'title', field)).toEqual([
      '- block-2 "title" (reason: Zu lang. Und zu förmlich.)',
    ])
  })

  it('is put on one line for a rejected chunk', () => {
    const result = decideFieldUpdates(
      [item('<p>Alt A</p><p>Alt B</p>', '<p>Neu A</p><p>Neu B</p>')],
      { '1:1': false },
      { '1:1': 'Zu lang.\nUnd zu förmlich.' },
    )
    const field = result.rejectedByUser['block-1']!.text!
    expect(field.partial?.rejectedSegments[0]!.reasonForRejection).toBe(
      'Zu lang. Und zu förmlich.',
    )
  })

  // The block's one reason is written to each chunk: with the line break at
  // the same place, it is still one reason.
  it('is still one reason between the chunks of a text', () => {
    const reason = 'Zu lang.\nUnd zu förmlich.'
    const result = decideFieldUpdates(
      [item('<p>Alt A</p><p>Alt B</p>', '<p>Neu A</p><p>Neu B</p>')],
      { '1:0': false, '1:1': false },
      { '1:0': reason, '1:1': reason },
    )
    expect(result.rejectedByUser).toEqual({
      'block-1': { text: { reasonForRejection: 'Zu lang. Und zu förmlich.' } },
    })
  })
})

/**
 * Every changed chunk of a text is a decision of its own, whether the page
 * shows the text or not: the approval lists each of them.
 */
describe('decideFieldUpdates counts every changed chunk', () => {
  it('as a decision of its own', () => {
    const result = decideFieldUpdates(
      [item('<p>Alt A</p><p>Alt B</p>', '<p>Neu A</p><p>Neu B</p>')],
      { '1:1': false },
      {},
    )
    expect(result.totalCount).toBe(2)
    expect(result.acceptedCount).toBe(1)
  })

  it('lets a manual edit stand for the whole text', () => {
    const result = decideFieldUpdates(
      [item('<p>Alt A</p><p>Alt B</p>', '<p>Neu A</p><p>Neu B</p>')],
      {},
      {},
      { '1': 'Von Hand geschrieben' },
    )
    expect(result.totalCount).toBe(1)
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
