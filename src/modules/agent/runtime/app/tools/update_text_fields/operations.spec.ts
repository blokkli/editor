// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  applyCallOperations,
  missedOperationsMessage,
  type CallOperation,
} from './operations'

const VALUES: Record<string, string> = {
  'a::field_text': '<p>One two three</p>',
  'b::field_title': 'A title',
}

const current = (uuid: string, fieldName: string) =>
  VALUES[`${uuid}::${fieldName}`] ?? null

const operation = (
  index: number,
  uuid: string,
  fieldName: string,
  search: string,
  replace: string,
): CallOperation => ({ index, uuid, fieldName, search, replace })

/**
 * The model sends searches and their replacements for several fields in one
 * call. One that finds nothing changes nothing, which looks like no change
 * was wanted: the model has to be told which, by its place in its own call.
 */
describe('applyCallOperations', () => {
  it("applies a field's operations to its value, in the call's order", () => {
    const result = applyCallOperations(
      [
        operation(0, 'a', 'field_text', 'One', '1'),
        operation(1, 'b', 'field_title', 'A title', 'Another title'),
        operation(2, 'a', 'field_text', 'three', '3'),
      ],
      current,
    )
    expect(result).toEqual({
      fields: [
        {
          uuid: 'a',
          fieldName: 'field_text',
          current: '<p>One two three</p>',
          value: '<p>1 two 3</p>',
        },
        {
          uuid: 'b',
          fieldName: 'field_title',
          current: 'A title',
          value: 'Another title',
        },
      ],
      missed: [],
    })
  })

  it('names the operations that found nothing, by their place in the call', () => {
    const result = applyCallOperations(
      [
        operation(0, 'b', 'field_title', 'No such title', 'Another title'),
        operation(1, 'a', 'field_text', 'One', '1'),
        operation(3, 'a', 'field_text', 'four', '4'),
      ],
      current,
    )
    // The text has the change of the one that found its words.
    expect(result.fields.map((field) => field.value)).toEqual([
      'A title',
      '<p>1 two three</p>',
    ])
    expect(result.missed).toEqual([
      {
        index: 0,
        uuid: 'b',
        fieldName: 'field_title',
        search: 'No such title',
      },
      { index: 3, uuid: 'a', fieldName: 'field_text', search: 'four' },
    ])
  })

  it("leaves a field alone whose value can't be read", () => {
    expect(
      applyCallOperations(
        [operation(0, 'c', 'field_table', 'One', '1')],
        current,
      ),
    ).toEqual({ fields: [], missed: [] })
  })
})

describe('missedOperationsMessage', () => {
  const missed = [
    { index: 0, uuid: 'b', fieldName: 'field_title', search: 'No such title' },
    { index: 3, uuid: 'a', fieldName: 'field_text', search: 'four' },
  ]

  it('is undefined when every operation found its text', () => {
    expect(missedOperationsMessage([], true)).toBeUndefined()
    expect(missedOperationsMessage([], false)).toBeUndefined()
  })

  it('names them beside a change', () => {
    expect(missedOperationsMessage(missed, true)).toBe(
      '2 operation(s) found nothing to replace and are not part of the change: operations.0 ("b" field_title, search "No such title"), operations.3 ("a" field_text, search "four"). A search has to be in the field\'s stored value as it is there (get_content_fields returns it), and a selector has to match an element of it.',
    )
  })

  it('says that nothing was changed when no field has a change', () => {
    expect(missedOperationsMessage(missed.slice(1), false)).toBe(
      'Nothing was changed: 1 operation(s) found nothing to replace: operations.3 ("a" field_text, search "four"). A search has to be in the field\'s stored value as it is there (get_content_fields returns it), and a selector has to match an element of it.',
    )
  })

  it('shortens a long search', () => {
    const message = missedOperationsMessage(
      [
        {
          index: 0,
          uuid: 'a',
          fieldName: 'field_text',
          search: 'x'.repeat(200),
        },
      ],
      false,
    )
    expect(message).toContain(`search "${'x'.repeat(80)}…"`)
    expect(message).not.toContain('x'.repeat(81))
  })
})
