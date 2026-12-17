import { describe, expect, it } from 'vitest'
import {
  isPast,
  isTimeZone,
  looksLikeDateTime,
  parseDateTime,
  toInstant,
} from './datetime'

function instant(value: string, timeZone?: string): string {
  const fields = parseDateTime(value)
  if (!fields) throw new Error(`not a date: ${value}`)
  return new Date(toInstant(fields, timeZone)).toISOString()
}

describe('parseDateTime', () => {
  it('takes a date, a date and time, seconds and offsets', () => {
    expect(parseDateTime('2027-06-11')).toEqual({
      year: 2027,
      month: 6,
      day: 11,
      hour: 0,
      minute: 0,
      second: 0,
    })
    expect(parseDateTime('2027-06-11T10:05:30')).toMatchObject({
      hour: 10,
      minute: 5,
      second: 30,
    })
    expect(parseDateTime('2027-06-11T10:00Z')?.offset).toBe(0)
    expect(parseDateTime('2027-06-11T10:00+02:00')?.offset).toBe(120)
    expect(parseDateTime('2027-06-11T10:00-03:30')?.offset).toBe(-210)
  })

  it("refuses moments that don't exist", () => {
    expect(parseDateTime('2028-02-29')).not.toBeNull()
    expect(parseDateTime('2027-02-29')).toBeNull()
    expect(parseDateTime('2027-04-31')).toBeNull()
    expect(parseDateTime('2027-13-01')).toBeNull()
    expect(parseDateTime('2027-06-11T24:00')).toBeNull()
    expect(parseDateTime('2027-06-11T10:60')).toBeNull()
    expect(parseDateTime('2027-06-11T10:00:60')).toBeNull()
    expect(parseDateTime('0999-06-11')).toBeNull()
    expect(parseDateTime('2027-06-11T10:00+15:00')).toBeNull()
    // Written as a date, so the compiler can say which day doesn't exist.
    expect(looksLikeDateTime('2027-02-29')).toBe(true)
  })

  it('refuses anything else', () => {
    for (const value of [
      '2027-06-11t10:00',
      '2027-06-11T10:00z',
      '2027-06-11 10:00',
      '10:00',
      'tomorrow',
      '2027-06-11Z',
      '11.06.2027',
    ]) {
      expect(parseDateTime(value), value).toBeNull()
      expect(looksLikeDateTime(value), value).toBe(false)
    }
  })
})

describe('toInstant', () => {
  it('takes an offset as it is', () => {
    expect(instant('2027-06-11T10:00+02:00', 'America/New_York')).toBe(
      '2027-06-11T08:00:00.000Z',
    )
    expect(instant('2027-06-11T10:00Z')).toBe('2027-06-11T10:00:00.000Z')
  })

  it("reads a local time in the site's zone, summer and winter", () => {
    expect(instant('2027-06-11T10:00', 'Europe/Zurich')).toBe(
      '2027-06-11T08:00:00.000Z',
    )
    expect(instant('2027-12-24T18:00', 'Europe/Zurich')).toBe(
      '2027-12-24T17:00:00.000Z',
    )
    expect(instant('2027-06-11', 'America/New_York')).toBe(
      '2027-06-11T04:00:00.000Z',
    )
  })

  it('moves a time skipped in spring forward, and takes the first of a repeated one', () => {
    expect(instant('2027-03-28T02:30', 'Europe/Zurich')).toBe(
      '2027-03-28T01:30:00.000Z',
    )
    expect(instant('2027-10-31T02:30', 'Europe/Zurich')).toBe(
      '2027-10-31T00:30:00.000Z',
    )
    // Just around them.
    expect(instant('2027-03-28T01:59', 'Europe/Zurich')).toBe(
      '2027-03-28T00:59:00.000Z',
    )
    expect(instant('2027-10-31T03:00', 'Europe/Zurich')).toBe(
      '2027-10-31T02:00:00.000Z',
    )
  })

  it("reads it in the runtime's zone without a zone it knows", () => {
    const fields = parseDateTime('2027-06-11T10:00')!
    const local = new Date(2027, 5, 11, 10, 0, 0).getTime()
    expect(toInstant(fields)).toBe(local)
    expect(toInstant(fields, 'Mars/Olympus')).toBe(local)
    expect(isTimeZone('Mars/Olympus')).toBe(false)
    expect(isTimeZone('Europe/Zurich')).toBe(true)
  })
})

describe('isPast', () => {
  const now = Date.UTC(2026, 10, 29, 12, 0, 0)

  it('with an offset, exactly', () => {
    expect(isPast(parseDateTime('2026-11-29T11:59Z')!, now)).toBe(true)
    expect(isPast(parseDateTime('2026-11-29T12:01Z')!, now)).toBe(false)
  })

  it('without one, only once it has passed everywhere', () => {
    // At UTC−12 it's still the morning of the 29th.
    expect(isPast(parseDateTime('2026-11-29')!, now)).toBe(false)
    expect(isPast(parseDateTime('2026-11-28T23:59')!, now)).toBe(true)
    expect(isPast(parseDateTime('2020-01-01')!, now)).toBe(true)
  })
})
