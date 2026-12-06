// The module's own rules, the same for every composition: once per page, not
// signed. No imports outside this folder.

import { SCOPE_ATTRIBUTE } from './css'

const WRAPPER = `[${SCOPE_ATTRIBUTE}]`

/**
 * A part of the mechanics' (`data-part`), not one inside a placed paragraph:
 * a headless library in a paragraph's component may use the attribute too.
 */
function part(name: string): string {
  return `${WRAPPER} [data-part='${name}']:not([data-bkc-child] *)`
}

/**
 * The wrapper's layout containment (fixed descendants stay inside it, its own
 * stacking context), but no clipping: what sticks out of the composition (a
 * shadow, a focus ring, a negative margin) shows, over its neighbours. Anchor
 * names that resolve within it, the tokens' custom
 * properties the site's theme doesn't have, animations off for who asks for
 * less motion, and what the mechanics need to work without the agent's CSS:
 * the inactive panels hidden, a carousel's track that scrolls and snaps, one
 * slide per view, a popover at its trigger. At zero specificity: a selector of
 * the agent's outweighs it.
 *
 * Except that a closed dialog or popover stays hidden: the agent's `display`
 * on one would show it for good, inside the composition. A transition of
 * `display` (`allow-discrete`) still runs, since transitions come before
 * `!important` in the cascade. And `<Compare>`'s native input stays
 * invisible over the pictures.
 *
 * The look of the site's controls is another style block (`controlCss`): it
 * sets colours, sizes and shapes, these rules places and states.
 */
/**
 * What makes `<Compare>` work: the two pictures stacked, the after clipped at
 * the handle, the handle at the value (its knob kept inside by half its
 * size), the native input invisible over everything. `--bkc-x` is the
 * handle's place from the left: a range runs right to left under rtl.
 */
function compareCss(): string[] {
  const root = part('compare')
  const child = (name: string) => `${root} > [data-part='${name}']`
  const knob = 'var(--bkc-knob-size, 2.5rem)'
  return [
    `:where(${root}) { position: relative; display: grid; touch-action: pan-y; --bkc-x: var(--value); }`,
    `:where(${root}:dir(rtl)) { --bkc-x: calc(1 - var(--value)); }`,
    `:where(${child('before')}, ${child('after')}) { grid-area: 1 / 1; min-width: 0; }`,
    `:where(${child('after')}) { clip-path: inset(0 0 0 calc(var(--bkc-x) * 100%)); }`,
    // Captions: on top of the pictures, at the start, as large as their text.
    // Positioned, or the clipped picture (a stacking context) would cover them.
    `:where(${root} > :not([data-part])) { grid-area: 1 / 1; place-self: start; position: relative; }`,
    `:where(${root}:dir(rtl) > [data-part='after']) { clip-path: inset(0 calc((1 - var(--bkc-x)) * 100%) 0 0); }`,
    `:where(${child('handle')}) { position: absolute; inset: 0; pointer-events: none; }`,
    `:where(${child('handle')} > [data-part='line']) { position: absolute; inset-block: 0; left: calc(var(--bkc-x) * 100%); translate: -50% 0; }`,
    `:where(${child('handle')} > [data-part='knob']) { position: absolute; top: 50%; left: clamp(calc(${knob} / 2), calc(var(--bkc-x) * 100%), calc(100% - ${knob} / 2)); width: ${knob}; height: ${knob}; translate: -50% -50%; display: grid; place-items: center; }`,
    // A site's rules for range inputs would show it otherwise.
    `:where(${child('input')}) { position: absolute !important; inset: 0 !important; width: 100% !important; height: 100% !important; margin: 0 !important; opacity: 0 !important; pointer-events: none !important; }`,
  ]
}

function countdownCss(): string[] {
  const root = part('countdown')
  return [
    // Digits of one width, so the text doesn't shift with every tick; the
    // number and its unit together.
    `:where(${root}) { font-variant-numeric: tabular-nums; }`,
    `:where(${root} > [data-part]) { white-space: nowrap; }`,
    // The unit for screen readers, when the numbers show without one.
    `:where(${root} [data-bkc-spoken]) { position: absolute !important; width: 1px !important; height: 1px !important; margin: -1px !important; padding: 0 !important; border: 0 !important; overflow: hidden !important; clip-path: inset(50%) !important; white-space: nowrap !important; }`,
  ]
}

export function moduleCss(tokenProperties: string[]): string {
  const properties = tokenProperties.map((p) => ` ${p};`).join('')
  return [
    `${WRAPPER} { contain: layout; container-type: inline-size; anchor-scope: all;${properties} }`,
    `@media (prefers-reduced-motion: reduce) { ${WRAPPER} *, ${WRAPPER} *::before, ${WRAPPER} *::after { animation: none !important; transition: none !important; } }`,
    `:where(${part('panel')}[data-state='inactive']) { display: none; }`,
    `:where(${part('track')}) { display: flex; overflow-x: auto; scroll-snap-type: x mandatory; overscroll-behavior-x: contain; scrollbar-width: none; }`,
    // A width, not a flex basis: the agent's width makes a peek.
    `:where(${part('track')} > [data-part='slide']) { flex: none; width: 100%; scroll-snap-align: start; }`,
    // Open: the dialog by showModal(), or by the editor; the popover by the
    // browser (before hydration too), or by the editor.
    `:where(${part('dialog')}:not([open])) { display: none !important; }`,
    `:where(${part('popover')}[data-state='closed']:not(:popover-open)) { display: none !important; }`,
    // While editing, the popover is a box (it's a <span>), not in the top layer.
    `:where(${part('popover')}:not([popover])) { display: block; }`,
    // Centred, as the browser has it: a site's reset (margin: 0 on every
    // element) would put them in the corner.
    `:where(${part('dialog')}:modal, ${part('popover')}[popover]) { margin: auto; }`,
    // Below its trigger, flipped where there's no room. Without position-area
    // (Chrome 125 to 128 had it by another name), the browser centres it.
    `@supports (position-area: block-end) { :where(${part('popover')}[popover]) { margin: 0; position-area: block-end span-inline-end; position-try-fallbacks: flip-block, flip-inline; } }`,
    ...compareCss(),
    ...countdownCss(),
  ].join('\n')
}
