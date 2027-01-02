import { test, describe, expect } from 'vitest'
import { nextCategoryValue } from './nextCategoryValue'

/** The next category, with the English texts. */
function next(categories: string[]): string {
  return nextCategoryValue(categories, (_key, text) => text ?? '')
}

describe('nextCategoryValue', () => {
  test('falls back to the name in the language of the editor', () => {
    const german = (key: string) =>
      key === 'chartsCategoryNumber' ? 'Kategorie @number' : key
    expect(nextCategoryValue([], german)).toBe('Kategorie 1')
    expect(nextCategoryValue(['Bern', 'Basel'], german)).toBe('Kategorie 3')
    expect(nextCategoryValue(['2019', '2020'], german)).toBe('2021')
  })

  test('falls back when fewer than two categories', () => {
    expect(next([])).toBe('Category 1')
    expect(next(['Foo'])).toBe('Category 2')
  })

  test('falls back for free-form labels', () => {
    expect(next(['Apple', 'Banana', 'Cherry'])).toBe('Category 4')
  })

  test('detects integer years (step 1)', () => {
    expect(next(['2019', '2020', '2021', '2022', '2023'])).toBe('2024')
  })

  test('detects integer step > 1', () => {
    expect(next(['10', '20', '30'])).toBe('40')
    expect(next(['100', '150', '200'])).toBe('250')
  })

  test('detects negative step', () => {
    expect(next(['2024', '2023', '2022'])).toBe('2021')
  })

  test('detects negative integers', () => {
    expect(next(['-3', '-2', '-1'])).toBe('0')
  })

  test('rejects non-monotonic integer series', () => {
    expect(next(['2019', '2021', '2024'])).toBe('Category 4')
  })

  test('rejects all-equal integer series', () => {
    expect(next(['5', '5', '5'])).toBe('Category 4')
  })

  test('detects MM/YYYY with year carry', () => {
    expect(next(['10/2023', '11/2023', '12/2023'])).toBe('01/2024')
  })

  test('detects MM/YYYY across multiple years', () => {
    expect(next(['01/2024', '02/2024', '03/2024', '04/2024'])).toBe('05/2024')
  })

  test('detects MM/YYYY with quarterly step', () => {
    expect(next(['01/2024', '04/2024', '07/2024'])).toBe('10/2024')
  })

  test('detects YYYY-MM', () => {
    expect(next(['2024-01', '2024-02', '2024-03'])).toBe('2024-04')
  })

  test('detects YYYY-MM with year carry', () => {
    expect(next(['2023-11', '2023-12'])).toBe('2024-01')
  })

  test('rejects mixed formats', () => {
    expect(next(['2019', '2020', '03/2024'])).toBe('Category 4')
    expect(next(['2024-01', 'Feb 2024'])).toBe('Category 3')
  })

  test('rejects invalid month numbers in MM/YYYY', () => {
    expect(next(['13/2024', '14/2024'])).toBe('Category 3')
  })

  test('rejects MM/YYYY with non-constant step', () => {
    expect(next(['01/2024', '03/2024', '04/2024'])).toBe('Category 4')
  })

  test('trims whitespace before matching', () => {
    expect(next(['  2019  ', ' 2020 ', '2021'])).toBe('2022')
  })

  test('strips footnote markers before integer detection', () => {
    expect(next(['2019{1}', '2020{2}', '2021'])).toBe('2022')
  })

  test('strips multiple footnote markers in one category', () => {
    expect(next(['2019{1}{2}', '2020', '2021{3}'])).toBe('2022')
  })

  test('strips footnotes before MM/YYYY detection', () => {
    expect(next(['10/2023{1}', '11/2023', '12/2023{2}'])).toBe('01/2024')
  })

  test('strips footnotes before YYYY-MM detection', () => {
    expect(next(['2024-01{1}', '2024-02{2}', '2024-03'])).toBe('2024-04')
  })

  test('detects German month names', () => {
    expect(next(['Januar', 'Februar', 'März'])).toBe('April')
  })

  test('detects English month names', () => {
    expect(next(['January', 'February', 'March'])).toBe('April')
  })

  test('detects French month names', () => {
    expect(next(['janvier', 'février', 'mars'])).toBe('avril')
  })

  test('detects Italian month names', () => {
    expect(next(['gennaio', 'febbraio', 'marzo'])).toBe('aprile')
  })

  test('wraps from December to January (German)', () => {
    expect(next(['Oktober', 'November', 'Dezember'])).toBe('Januar')
  })

  test('wraps backwards from January to December (German)', () => {
    expect(next(['März', 'Februar', 'Januar'])).toBe('Dezember')
  })

  test('handles month names case-insensitively', () => {
    expect(next(['JANUAR', 'februar', 'März'])).toBe('April')
  })

  test('strips footnotes before month-name detection', () => {
    expect(next(['Januar{1}', 'Februar', 'März{2}'])).toBe('April')
  })

  test('rejects mixed-locale month names', () => {
    expect(next(['Januar', 'February'])).toBe('Category 3')
  })

  test('rejects non-constant month-name step', () => {
    expect(next(['Januar', 'März', 'April'])).toBe('Category 4')
  })

  test('rejects all-same month names', () => {
    expect(next(['Januar', 'Januar', 'Januar'])).toBe('Category 4')
  })
})
