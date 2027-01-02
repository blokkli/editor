import type { VNode } from 'vue'
import type { CompositionIconName } from '#blokkli-build/composition-definitions'
import type { MechanicTexts } from './mechanics/texts'
import type { ControlMechanic } from './shared/controls'

/** The site's controls that show an icon. */
export type CompositionControl = 'prev' | 'next' | 'close' | 'handle'

/**
 * How a project's compositions render, on the page and while editing: its
 * icons, its controls' look, the mechanics' texts in its languages.
 *
 * The site's controls carry `data-bkc-control` (`prev`, `next`, `dot`,
 * `close`, `handle`, and `dialog` on a `<dialog>` for its `::backdrop`), unless
 * the agent writes the mechanic `unstyled`. Style them with the selectors in
 * `:where()`, so that the composition's own CSS outweighs them:
 * `:where([data-bkc-control='prev']) { … }`.
 */
export type CompositionAdapter = {
  /**
   * How an icon renders: `<Icon>`, and the controls' icons. One element (an
   * `<svg>`), 1em square, in `currentColor`.
   */
  icon?: (name: CompositionIconName) => VNode | null | undefined
  /** The icon each control shows. Without one, blökkli draws it in CSS. */
  controlIcons?: Partial<Record<CompositionControl, CompositionIconName>>
  /** The mechanics' texts in a language (`de`), over the built-in ones. */
  texts?: (language: string) => Partial<MechanicTexts>
  /**
   * The look of the site's controls, per mechanic: CSS with its selectors in
   * `:where()` (`import slides from './controls/slides.css?inline'`). In place
   * of blökkli's neutral look for that mechanic.
   */
  styles?: Partial<Record<ControlMechanic, string>>
  /**
   * The site's time zone (`Europe/Zurich`): a date and time a composition
   * writes without an offset (`<Countdown to="2027-06-11T10:00">`) is in it.
   * Without one, or with one the browser doesn't know, the visitor's. The same
   * on the server and in the browser: from the site's config, never from the
   * browser's `Intl`.
   */
  timeZone?: string
}

/**
 * Called once per app, in Nuxt's context: composables work (`useAppConfig`,
 * `useState`), lifecycle hooks and a component's `inject` don't. What it
 * returns may read reactive state: the mechanics read it while they render.
 */
export type CompositionAdapterFactory = () => CompositionAdapter

export function defineCompositionAdapter(
  factory: CompositionAdapterFactory,
): CompositionAdapterFactory {
  return factory
}
