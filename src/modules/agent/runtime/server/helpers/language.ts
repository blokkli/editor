/**
 * The language the agent talks to the user in.
 *
 * It's settled with a conversation's first message: the language the user
 * wrote that message in, as the routing found it, or else the language of
 * the editor's interface. The model is told it by name, in a note with that
 * message: it follows a language that is named, and otherwise the language
 * of the page's texts, which fill its context.
 *
 * Only a message that the routing finds another language in changes it: the
 * first message's replacement (a retry, an edit).
 */

const names = new Intl.DisplayNames(['en'], {
  type: 'language',
  fallback: 'none',
})

/**
 * The code of a language ("en", "de"), from a code that may have a region
 * ("de-CH", "de_CH"). Nothing for what names no language: a client or a
 * model wrote it, and it ends up in a note to the model.
 */
export function languageCode(value: string | undefined): string | undefined {
  const code = value?.match(/^([A-Z]{2,3})(?:[-_][A-Z0-9]+)*$/i)?.[1]
  if (!code) return undefined
  const language = code.toLowerCase()
  // Swiss German is a language of the interface. The agent writes German.
  if (language === 'gsw') return 'de'
  try {
    return names.of(language) ? language : undefined
  } catch {
    return undefined
  }
}

/**
 * A language by its English name, for a text to the model: of a code
 * ("fr": "French"), or else as it was given (a model's "Swiss French").
 */
export function languageName(value: string): string {
  const code = languageCode(value)
  return (code && names.of(code)) || value
}

/**
 * The language of a conversation from a message on: the one the routing
 * `found` the message written in, or the one that was `settled` before, or
 * else the one of the editor's interface.
 */
export function settledLanguage(
  found: string | undefined,
  settled: string | undefined,
  interfaceLanguage: string,
): string {
  return (
    languageCode(found) ?? settled ?? languageCode(interfaceLanguage) ?? 'en'
  )
}

/**
 * The note that tells the model the language, by its English name.
 * `changed`: the model was told another one before.
 */
export function languageNote(language: string, changed = false): string {
  return `The user's language is ${changed ? 'now ' : ''}${names.of(language)}.`
}
