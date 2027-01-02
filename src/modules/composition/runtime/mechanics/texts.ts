// No imports: the unit tests and the adapter's type use it.

/** The texts the mechanics write themselves: names of their own controls. */
export type MechanicTexts = {
  /** The role description of `<Slides>`. */
  carousel: string
  /** The role description of a slide. */
  slide: string
  prev: string
  next: string
  /** The close button of `<Dialog>`. */
  close: string
}

/**
 * The built-in texts. A project's composition adapter gives others, and texts
 * in other languages (`texts`).
 */
const TEXTS: Record<string, MechanicTexts> = {
  en: {
    carousel: 'carousel',
    slide: 'slide',
    prev: 'Previous slide',
    next: 'Next slide',
    close: 'Close',
  },
  de: {
    carousel: 'Karussell',
    slide: 'Folie',
    prev: 'Vorherige Folie',
    next: 'Nächste Folie',
    close: 'Schliessen',
  },
  fr: {
    carousel: 'carrousel',
    slide: 'diapositive',
    prev: 'Diapositive précédente',
    next: 'Diapositive suivante',
    close: 'Fermer',
  },
  it: {
    carousel: 'carosello',
    slide: 'diapositiva',
    prev: 'Diapositiva precedente',
    next: 'Diapositiva successiva',
    close: 'Chiudi',
  },
}

/**
 * The texts of a language (`de` for `de-CH`): the project's over the built-in
 * ones, English where neither has the language.
 */
export function mergeTexts(
  language: string,
  project?: (language: string) => Partial<MechanicTexts>,
): MechanicTexts {
  const base = language.split(/[-_]/)[0]?.toLowerCase() ?? ''
  const own = project?.(language) ?? {}
  const result = { ...(TEXTS[base] ?? TEXTS.en!) }
  for (const [key, value] of Object.entries(own)) {
    if (typeof value === 'string' && value) {
      result[key as keyof MechanicTexts] = value
    }
  }
  return result
}
