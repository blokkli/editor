import { describe, expect, it } from 'vitest'
import { cutOffFieldsMessage } from './cutOffNote'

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
