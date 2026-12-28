import { describe, expect, it } from 'vitest'
import {
  searchMatches,
  WHOLE_FIELD_LENGTH,
  WHOLE_FIELDS_LENGTH,
  type FoundText,
} from './matches'

const regex = /kiosk/gi

/** A field that has the query. */
function field(
  uuid: string,
  fieldName: string,
  value: string,
  matchCount = 1,
): FoundText {
  return { uuid, bundle: 'text', source: 'field', fieldName, value, matchCount }
}

/** A text of a length, with the query after `before` characters. */
function textOf(length: number, before = 0): string {
  return ('a'.repeat(before) + 'Kiosk').padEnd(length, 'b')
}

describe("a search's matches", () => {
  // The model changes a text from what the search returned: with the whole
  // value it has no reason to read the paragraph again.
  it('have the whole text of a short field', () => {
    const value = '<p>Der Kiosk verkauft Glace.</p>'
    const { matches } = searchMatches(
      [field('a', 'field_text', value)],
      regex,
      20,
    )
    expect(matches).toEqual([
      {
        uuid: 'a',
        bundle: 'text',
        source: 'field',
        fieldName: 'field_text',
        text: value,
        matchCount: 1,
      },
    ])
  })

  it('have a snippet around the first hit of a field that is too long', () => {
    const { matches } = searchMatches(
      [
        field('a', 'field_text', textOf(WHOLE_FIELD_LENGTH)),
        field('b', 'field_text', textOf(WHOLE_FIELD_LENGTH + 1, 600)),
      ],
      regex,
      20,
    )
    expect(matches[0]!.text).toHaveLength(WHOLE_FIELD_LENGTH)
    expect(matches[0]!.snippet).toBeUndefined()

    expect(matches[1]!.text).toBeUndefined()
    expect(matches[1]!.snippet).toContain('Kiosk')
    expect(matches[1]!.snippet!.length).toBeLessThan(200)
    // A part of the stored value, marked where it was cut.
    expect(matches[1]!.snippet).toMatch(/^\.\.\.a+Kiosk/)
    expect(matches[1]!.snippet).toMatch(/b\.\.\.$/)
  })

  // A search for a common word must not grow with the page.
  it('have snippets once the whole fields fill the result', () => {
    const long = textOf(1100)
    const found = ['a', 'b', 'c', 'd', 'e', 'f'].map((uuid) =>
      field(uuid, 'field_text', long),
    )
    const { matches } = searchMatches(
      [...found, field('g', 'field_text', textOf(400))],
      regex,
      20,
    )
    const whole = matches.filter((match) => match.text !== undefined)
    expect(whole.map((match) => match.uuid)).toEqual([
      'a',
      'b',
      'c',
      'd',
      'e',
      // Still fits, after one that didn't.
      'g',
    ])
    expect(matches[5]).toMatchObject({ uuid: 'f', snippet: expect.any(String) })
    expect(
      whole.reduce((sum, match) => sum + match.text!.length, 0),
    ).toBeLessThanOrEqual(WHOLE_FIELDS_LENGTH)
  })

  // What the page shows may be in no field: never offered as a text to
  // change.
  it('have a snippet of what the page shows, however short', () => {
    const { matches } = searchMatches(
      [
        {
          uuid: 'a',
          bundle: 'from_library',
          source: 'rendered',
          value: 'Der Kiosk',
          matchCount: 1,
        },
      ],
      regex,
      20,
    )
    expect(matches).toEqual([
      {
        uuid: 'a',
        bundle: 'from_library',
        source: 'rendered',
        snippet: 'Der Kiosk',
        matchCount: 1,
      },
    ])
  })

  // A title and a text of one paragraph that both have the query: the model
  // is shown both, each with its own count.
  it('are one per field, the paragraph with the most hits first', () => {
    const result = searchMatches(
      [
        field('a', 'field_title', 'Kiosk'),
        field('b', 'field_title', 'Kiosk'),
        field('b', 'field_text', 'Kiosk, Kiosk und Kiosk', 3),
        field('c', 'field_text', 'Kiosk'),
      ],
      regex,
      20,
    )
    expect(
      result.matches.map((match) => [
        match.uuid,
        match.fieldName,
        match.matchCount,
      ]),
    ).toEqual([
      ['b', 'field_title', 1],
      ['b', 'field_text', 3],
      ['a', 'field_title', 1],
      ['c', 'field_text', 1],
    ])
    expect(result.totalMatches).toBe(4)
    expect(result.paragraphs).toEqual(['b', 'a', 'c'])
  })

  it('keep to the limit, and say how many there are', () => {
    const result = searchMatches(
      [
        field('a', 'field_text', 'Kiosk'),
        field('b', 'field_text', 'Kiosk'),
        field('c', 'field_text', 'Kiosk'),
      ],
      regex,
      2,
    )
    expect(result.matches.map((match) => match.uuid)).toEqual(['a', 'b'])
    expect(result.totalMatches).toBe(3)
    expect(result.paragraphs).toEqual(['a', 'b', 'c'])
  })
})
