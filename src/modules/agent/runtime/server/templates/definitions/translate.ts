import { defineStreamTemplate } from '../defineStreamTemplate'
import { languageName } from '../../helpers/language'
import { translationsBlock } from '../utils'

type TranslateParams = {
  /** A language's code, or its name as the model gave it. */
  targetLanguage: string
  /**
   * Set while a translation is edited: the fields then have the texts of
   * the page's original, in this language.
   */
  sourceLanguage?: string
}

export default defineStreamTemplate<TranslateParams>({
  name: 'translate',

  system: `You translate texts of a page of a website. An editor of the site asked for it, and sees each translation before they accept it.

The user's message has the fields with their texts, and then the language to translate them into. Between the two it can have the translations that fields have now.

- Translate every field, and write each anew: a translation replaces the whole text.
- A translation says what the text says: leave nothing out and add nothing.
- In an HTML field, translate the text and keep the tags and their attributes as they are. Add, remove or move no element.
- A translation that a field has now is there for its names and terms. What it calls the page's subject, a place, an offer or a thing keeps that name in what you write, in every field: other parts of the site use it too. Take what a text says from its field alone: the translation can be of an earlier text, and then says something else. A translation in another language than the one you translate into gives you nothing.`,

  defaultInstructions: `- Keep the tone and the formality of the original.
- Don't translate or transliterate names of people, places and organisations, unless a name has a translation that is in common use.`,

  task: (params, fields) => {
    const target = languageName(params.targetLanguage)
    const task = params.sourceLanguage
      ? `Translate every field from ${languageName(params.sourceLanguage)} into ${target}.`
      : `Translate every field into ${target}.`
    const translations = translationsBlock(fields)
    return translations
      ? `${translations}\n\n${task} Take the names and terms from the translations above, and what each text says from its field.`
      : task
  },
})
