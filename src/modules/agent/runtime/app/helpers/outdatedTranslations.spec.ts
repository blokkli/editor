import { describe, expect, it } from 'vitest'
import { outdatedAmong, stillOutdatedMessage } from './outdatedTranslations'

/** A page's paragraphs, each with the languages its translation is outdated in. */
const page =
  (marks: Record<string, string[]>) =>
  (uuid: string): { outdatedTranslations: string[] } | undefined =>
    uuid in marks ? { outdatedTranslations: marks[uuid]! } : undefined

describe('outdatedAmong', () => {
  const getBlock = page({ text: ['fr'], image: ['fr', 'de'], contact: [] })

  it('names the paragraphs whose translation in the language is marked', () => {
    expect(outdatedAmong(getBlock, ['text', 'image', 'contact'], 'fr')).toEqual(
      ['text', 'image'],
    )
    expect(outdatedAmong(getBlock, ['text', 'image', 'contact'], 'de')).toEqual(
      ['image'],
    )
  })

  // The marks are of the translations: none while the original is edited.
  it('names none in the language of the original', () => {
    expect(outdatedAmong(getBlock, ['text', 'image'], 'en')).toEqual([])
  })

  // A request has a paragraph once per field.
  it('names each once, in the order they were given', () => {
    expect(outdatedAmong(getBlock, ['image', 'text', 'image'], 'fr')).toEqual([
      'image',
      'text',
    ])
  })

  it("leaves out what is no paragraph of the page: the page's own UUID", () => {
    expect(outdatedAmong(getBlock, ['page', 'text'], 'fr')).toEqual(['text'])
  })
})

// A translation that the agent brings up to date leaves the editor's mark:
// only "Mark as up-to-date" clears it. Without a word about it, the model
// reported a translation as done whose paragraphs the editor still showed as
// outdated.
describe('stillOutdatedMessage', () => {
  it('says nothing when no paragraph is marked', () => {
    expect(stillOutdatedMessage([], true)).toBeUndefined()
  })

  it('names the paragraphs, whose decision the mark is, and the tool for it', () => {
    expect(stillOutdatedMessage(['text', 'image'], true)).toBe(
      "The editor still marks the translation of 2 paragraph(s) of this request as outdated: text, image. Writing a translation doesn't clear the mark: the user decides when a translation is up to date. Tell them that these paragraphs are still marked, and offer to mark them as up to date. Call mark_translations_up_to_date only once they ask for it.",
    )
  })

  it('names no tool where the backend has no way to clear the mark', () => {
    const message = stillOutdatedMessage(['text'], false)
    expect(message).toBe(
      "The editor still marks the translation of 1 paragraph(s) of this request as outdated: text. Writing a translation doesn't clear the mark: the user decides when a translation is up to date. Tell them that these paragraphs are still marked: they mark them as up to date in the editor.",
    )
  })
})
