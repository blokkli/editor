import { TEXT_KEY_PATTERN } from '../../global/helpers/textFieldName'
import type { ValidationError } from '../Collector'

/**
 * The most texts a fragment can have: Drupal's field of texts holds as many
 * per language.
 */
export const MAX_FRAGMENT_TEXTS = 200

/**
 * The longest default a text can have: Drupal's field of texts stores a text
 * of at most this many characters.
 */
export const MAX_FRAGMENT_TEXT_LENGTH = 20000

/**
 * The properties of a text's definition.
 */
const TEXT_PROPERTIES = ['default', 'label', 'required', 'markup']

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  )
}

/**
 * Gets the defaults of a text by language, or null if the default is neither
 * a string nor an object of strings.
 */
function defaultsOf(value: unknown): string[] | null {
  if (typeof value === 'string') {
    return [value]
  }
  if (!isPlainObject(value)) {
    return null
  }
  const defaults = Object.values(value)
  if (!defaults.length || defaults.some((text) => typeof text !== 'string')) {
    return null
  }
  return defaults as string[]
}

/**
 * Validate the texts of a fragment's definition.
 *
 * The editor, Drupal and the page address a text by its key, so a key follows
 * the same pattern everywhere. Each text needs a default: it's what the page
 * shows until an editor changes the text.
 */
export function validateFragmentTexts(texts: unknown): ValidationError[] {
  if (texts === undefined) {
    return []
  }
  // An object literal with a "__proto__" key sets its prototype.
  if (!isPlainObject(texts)) {
    return [
      {
        message: `"texts" must be an object of texts by key, e.g. { title: { default: { en: 'Title' } } }.`,
        severity: 'error',
      },
    ]
  }

  const errors: ValidationError[] = []
  const keys = Object.keys(texts)
  if (keys.length > MAX_FRAGMENT_TEXTS) {
    errors.push({
      message: `A fragment can have at most ${MAX_FRAGMENT_TEXTS} texts, it has ${keys.length}.`,
      severity: 'error',
    })
  }

  for (const key of keys) {
    const name = `Text "${key}"`
    if (!TEXT_KEY_PATTERN.test(key)) {
      errors.push({
        message: `${name}: a key starts with a lowercase letter, followed by at most 63 letters, digits or underscores.`,
        severity: 'error',
      })
    }

    const text = texts[key]
    if (!isPlainObject(text)) {
      errors.push({
        message: `${name} must be an object with a default, e.g. { default: { en: 'Title' } }.`,
        severity: 'error',
      })
      continue
    }

    for (const property of Object.keys(text)) {
      if (!TEXT_PROPERTIES.includes(property)) {
        errors.push({
          message: `${name}: unknown property "${property}". A text has ${TEXT_PROPERTIES.map((known) => `"${known}"`).join(', ')}.`,
          severity: 'error',
        })
      }
    }

    const defaults = defaultsOf(text.default)
    if (!defaults) {
      errors.push({
        message: `${name} needs a default: a string, or one per language, e.g. { en: 'Title', de: 'Titel' }.`,
        severity: 'error',
      })
    } else if (
      defaults.some((value) => value.length > MAX_FRAGMENT_TEXT_LENGTH)
    ) {
      errors.push({
        message: `${name}: a default has at most ${MAX_FRAGMENT_TEXT_LENGTH} characters.`,
        severity: 'error',
      })
    }

    if (text.required !== undefined && typeof text.required !== 'boolean') {
      errors.push({
        message: `${name}: "required" must be true or false.`,
        severity: 'error',
      })
    } else if (text.required && defaults?.some((value) => value === '')) {
      errors.push({
        message: `${name} is required, so its default can't be empty.`,
        severity: 'error',
      })
    }

    if (text.markup !== undefined && typeof text.markup !== 'boolean') {
      errors.push({
        message: `${name}: "markup" must be true or false.`,
        severity: 'error',
      })
    }

    if (text.label !== undefined && !defaultsOf(text.label)) {
      errors.push({
        message: `${name}: "label" must be a string, or one per language.`,
        severity: 'error',
      })
    }
  }

  return errors
}
