import { computed, inject } from '#imports'
import type { ComputedRef } from 'vue'
import { INJECT_PROVIDER_CONTEXT } from '#blokkli/helpers/injections'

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

/** The built-in texts: a project changes them by replacing the mechanic. */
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

/** In the page's language (`de` for `de-CH`), English without one we have. */
export function useMechanicTexts(): ComputedRef<MechanicTexts> {
  const provider = inject(INJECT_PROVIDER_CONTEXT, null)
  return computed(() => {
    const language = (provider?.value.language ?? '').split(/[-_]/)[0] ?? ''
    return TEXTS[language.toLowerCase()] ?? TEXTS.en!
  })
}
