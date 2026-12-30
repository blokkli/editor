import { defineStreamTemplate } from '../defineStreamTemplate'
import { languageName } from '../../helpers/language'
import { translationsBlock } from '../utils'

type TranslateParams = {
  /** A language's code, or its name as the model gave it. */
  targetLanguage: string
  /**
   * Set while a translation is edited: the fields then have their texts in
   * the page's source language, which is this one.
   */
  sourceLanguage?: string
}

export default defineStreamTemplate<TranslateParams>({
  name: 'translate',

  system: `You translate texts of a page of a website. An editor of the site asked for it, and sees each translation before they accept it.

The user's message has the fields with their texts, and then the language to translate them into. Between the two it can have the translations that fields have now.

- Write a field that you translate anew: a translation replaces the whole text.
- A translation says what the text says: leave nothing out and add nothing.
- In an HTML field, translate the text and keep the tags and their attributes as they are. Add, remove or move no element.
- Translate a field that has no translation.
- Compare a field that has one with it. A translation that says what the field's text says, in the language you translate into, stays as it is: leave that field out. One that says something else in a place (it can be of an earlier text), lacks a part or is in another language is wrong there: write that field anew, and keep what its translation has right.
- What the translations call the page's subject, a place, an offer or a thing keeps that name in what you write, in every field: other parts of the site use it too.`,

  defaultInstructions: `- Keep the tone and the formality of the original.
- Don't translate or transliterate names of people, places and organisations, unless a name has a translation that is in common use.`,

  task: (params, fields) => {
    const target = languageName(params.targetLanguage)
    const from = params.sourceLanguage
      ? ` from ${languageName(params.sourceLanguage)}`
      : ''
    const translations = translationsBlock(fields)
    return translations
      ? `${translations}\n\nTranslate${from} into ${target}: the fields that have no translation, and those whose translation doesn't say what their text says or isn't ${target}. Leave out a field whose translation is right. In what you write, use the names and terms of the translations.`
      : `Translate every field${from} into ${target}.`
  },
})
