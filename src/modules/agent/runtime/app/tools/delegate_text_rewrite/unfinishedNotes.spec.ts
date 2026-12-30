import { describe, expect, it } from 'vitest'
import {
  cutOffFieldsMessage,
  failedFieldsMessage,
  partlyUnmatchedMessage,
  refusedFieldsMessage,
  unchangedFieldsMessage,
  unmatchedFieldsMessage,
  unreadFieldsMessage,
} from './unfinishedNotes'

describe('cutOffFieldsMessage', () => {
  it('says nothing when every field was rewritten', () => {
    expect(cutOffFieldsMessage([], 3)).toBeUndefined()
  })

  it('names the fields without a new text, and what to do about them', () => {
    expect(
      cutOffFieldsMessage(
        [
          { uuid: 'b', fieldName: 'field_text' },
          { uuid: 'c', fieldName: 'field_title' },
        ],
        3,
      ),
    ).toBe(
      'The rewrite\'s response reached its output limit before it was complete. 2 field(s) have no new text and are unchanged: "b" field_text, "c" field_title. Call delegate_text_rewrite again for them, with fewer fields per call.',
    )
  })

  it('does not send the model back for a field that was asked for alone', () => {
    // The same call would end the same way.
    expect(
      cutOffFieldsMessage([{ uuid: 'b', fieldName: 'field_text' }], 1),
    ).toBe(
      'The rewrite\'s response reached its output limit before it was complete. 1 field(s) have no new text and are unchanged: "b" field_text. It was the only field of the request: its new text doesn\'t fit in one response, and the same call would end the same way. Tell the user, or change the text in parts with another tool.',
    )
  })
})

describe('failedFieldsMessage', () => {
  it('says nothing when no request failed', () => {
    expect(failedFieldsMessage([], 'Overloaded')).toBeUndefined()
  })

  it('names the fields without a new text, and why', () => {
    expect(
      failedFieldsMessage(
        [
          { uuid: 'b', fieldName: 'field_text' },
          { uuid: 'c', fieldName: 'field_title' },
        ],
        'Overloaded',
      ),
    ).toBe(
      'The rewrite\'s request failed before its response was complete (Overloaded). 2 field(s) have no new text and are unchanged: "b" field_text, "c" field_title. Call delegate_text_rewrite again for them.',
    )
  })
})

describe('unreadFieldsMessage', () => {
  it('says nothing when every part of the response was an edit', () => {
    expect(unreadFieldsMessage([])).toBeUndefined()
  })

  it('names the fields that got no edit, and what to do about them', () => {
    expect(
      unreadFieldsMessage([
        { uuid: 'b', fieldName: 'field_text' },
        { uuid: 'c', fieldName: 'field_title' },
      ]),
    ).toBe(
      'A part of the rewrite\'s response was not an edit of a field of the request, and was dropped. 2 field(s) of the request got no edit and are unchanged: "b" field_text, "c" field_title. Call delegate_text_rewrite again for those that need the change, or write their new text with another tool.',
    )
  })
})

describe('refusedFieldsMessage', () => {
  it('says nothing when every field was rewritten', () => {
    expect(refusedFieldsMessage([])).toBeUndefined()
  })

  it('names the fields without a new text, and does not send the model back', () => {
    // The same request would be declined again.
    expect(refusedFieldsMessage([{ uuid: 'b', fieldName: 'field_text' }])).toBe(
      'The provider of the rewrite\'s model declined its request: its safeguards stopped it. 1 field(s) have no new text and are unchanged: "b" field_text. The same request would be declined again, so don\'t call delegate_text_rewrite again for them: write their new text with another tool, or tell the user.',
    )
  })
})

describe('unmatchedFieldsMessage', () => {
  it('says nothing when every field had an edit that applied', () => {
    expect(unmatchedFieldsMessage([])).toBeUndefined()
  })

  it('names the fields whose edits found nothing, and what to do about them', () => {
    expect(
      unmatchedFieldsMessage([{ uuid: 'b', fieldName: 'field_text' }]),
    ).toBe(
      'The rewrite\'s edits of 1 field(s) found nothing to replace: what they search for is not in the field\'s text. They are unchanged: "b" field_text. Call delegate_text_rewrite again for them, or write their new text with another tool.',
    )
  })
})

describe('partlyUnmatchedMessage', () => {
  it('says nothing when every edit applied', () => {
    expect(partlyUnmatchedMessage([])).toBeUndefined()
  })

  it('names the fields whose new text lacks an edit, and how many', () => {
    expect(
      partlyUnmatchedMessage([
        { uuid: 'b', fieldName: 'field_text', unmatched: 1, edits: 3 },
        { uuid: 'c', fieldName: 'field_title', unmatched: 2, edits: 4 },
      ]),
    ).toBe(
      'Some of the rewrite\'s edits found nothing to replace and are not part of the new text: "b" field_text (1 of 3 edits), "c" field_title (2 of 4 edits).',
    )
  })
})

// The result names the fields that changed. Without a word about the others,
// the model read the page again to see what became of them.
describe('unchangedFieldsMessage', () => {
  it('says nothing when the writer changed every field', () => {
    expect(unchangedFieldsMessage(0, false)).toBeUndefined()
  })

  it('says how many fields the writer left as they are', () => {
    expect(unchangedFieldsMessage(2, false)).toBe(
      '2 other field(s) of the request are as they were: the writer changed nothing in them.',
    )
  })

  it('says that the writer found their translation right', () => {
    expect(unchangedFieldsMessage(29, true)).toBe(
      '29 other field(s) of the request keep the translation they have: the writer found that it still says what the text in the source language says.',
    )
  })
})
