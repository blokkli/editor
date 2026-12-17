import { describe, expect, test } from 'vitest'
import { mergeTexts } from './texts'

describe('mergeTexts', () => {
  test("the page's language, its base for a region, English without one", () => {
    expect(mergeTexts('de-CH').close).toBe('Schliessen')
    expect(mergeTexts('fr').next).toBe('Diapositive suivante')
    expect(mergeTexts('nl').close).toBe('Close')
  })

  test("the project's texts over the built-in ones, in any language", () => {
    const project = (language: string) =>
      language === 'nl' ? { close: 'Sluiten' } : { close: '' }
    expect(mergeTexts('nl', project)).toMatchObject({
      close: 'Sluiten',
      next: 'Next slide',
    })
    // An empty text keeps the built-in one.
    expect(mergeTexts('de', project).close).toBe('Schliessen')
  })
})
