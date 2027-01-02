// The look of the site's controls: blökkli's neutral one, which a project
// replaces per mechanic (its composition adapter's `styles`). No imports
// outside this folder.

import { SCOPE_ATTRIBUTE } from './css'

/** The mechanics with site controls. */
export const CONTROL_MECHANICS = ['Slides', 'Dialog', 'Compare'] as const

export type ControlMechanic = (typeof CONTROL_MECHANICS)[number]

/** A site control of the mechanics', not one inside a placed paragraph. */
function control(name: string): string {
  return `[${SCOPE_ATTRIBUTE}] [data-bkc-control='${name}']:not([data-bkc-child] *)`
}

const BUTTON =
  'display: inline-grid; place-items: center; width: 2.5rem; height: 2.5rem; padding: 0; border: 1px solid currentColor; border-radius: 50%; background: Canvas; color: CanvasText; cursor: pointer;'

/**
 * blökkli's neutral look, at zero specificity: a pseudo-element after the
 * `:where()` adds a type's (0,0,1), which a class of the agent's outweighs.
 * A control without the adapter's icon is empty: the look draws it.
 */
export const DEFAULT_CONTROL_STYLES: Record<ControlMechanic, string> = {
  Slides: [
    `:where(${control('prev')}, ${control('next')}) { ${BUTTON} }`,
    `:where(${control('prev')}[aria-disabled='true'], ${control('next')}[aria-disabled='true']) { opacity: 0.4; cursor: default; }`,
    `:where(${control('prev')}:empty, ${control('next')}:empty)::before { content: ''; width: 0.5rem; height: 0.5rem; border: solid currentColor; border-width: 2px 2px 0 0; }`,
    `:where(${control('prev')}:empty)::before { rotate: 225deg; translate: 0.125rem 0; }`,
    `:where(${control('next')}:empty)::before { rotate: 45deg; translate: -0.125rem 0; }`,
    `:where(${control('dot')}) { width: 0.625rem; height: 0.625rem; padding: 0; border: 0; border-radius: 50%; background: currentColor; opacity: 0.3; cursor: pointer; }`,
    `:where(${control('dot')}[data-state='active']) { opacity: 1; }`,
  ].join('\n'),
  Dialog: [
    `:where(${control('dialog')})::backdrop { background: rgb(0 0 0 / 0.6); }`,
    `:where(${control('close')}) { ${BUTTON} }`,
    `:where(${control('close')}:empty)::before, :where(${control('close')}:empty)::after { content: ''; grid-area: 1 / 1; width: 1rem; height: 2px; background: currentColor; rotate: 45deg; }`,
    `:where(${control('close')}:empty)::after { rotate: -45deg; }`,
  ].join('\n'),
  Compare: [
    `:where(${control('handle')}) { --bkc-knob-size: 2.5rem; }`,
    `:where(${control('handle')} > [data-part='line']) { width: 2px; background: Canvas; box-shadow: 0 0 0 1px rgb(0 0 0 / 0.25); }`,
    `:where(${control('handle')} > [data-part='knob']) { border-radius: 50%; background: Canvas; color: CanvasText; box-shadow: 0 1px 4px rgb(0 0 0 / 0.35); }`,
    `:where(${control('handle')} > [data-part='knob']:empty)::before, :where(${control('handle')} > [data-part='knob']:empty)::after { content: ''; grid-area: 1 / 1; width: 0.375rem; height: 0.375rem; border: solid currentColor; border-width: 2px 2px 0 0; }`,
    `:where(${control('handle')} > [data-part='knob']:empty)::before { rotate: 225deg; translate: -0.3rem 0; }`,
    `:where(${control('handle')} > [data-part='knob']:empty)::after { rotate: 45deg; translate: 0.3rem 0; }`,
    // The input has the focus, the knob shows it.
    `:where([${SCOPE_ATTRIBUTE}] [data-part='input']:focus-visible ~ [data-bkc-control='handle'] > [data-part='knob']) { outline: 2px solid Highlight; outline-offset: 2px; }`,
  ].join('\n'),
}

/** The controls' look of every mechanic: the project's, or blökkli's. */
export function controlCss(
  styles: Partial<Record<ControlMechanic, string>> | undefined,
): string {
  return CONTROL_MECHANICS.map(
    (mechanic) => styles?.[mechanic] ?? DEFAULT_CONTROL_STYLES[mechanic],
  ).join('\n')
}
