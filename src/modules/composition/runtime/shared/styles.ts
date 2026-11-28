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
 * The wrapper's containment (fixed descendants stay inside it, its own
 * stacking context, anchor names that resolve within it), the tokens' custom
 * properties the site's theme doesn't have, animations off for who asks for
 * less motion, and what the mechanics need to work without the agent's CSS:
 * the inactive panels hidden, a carousel's track that scrolls and snaps, one
 * slide per view, a popover at its trigger. At zero specificity: a selector of
 * the agent's outweighs it.
 *
 * Except that a closed dialog or popover stays hidden: the agent's `display`
 * on one would show it for good, inside the composition. A transition of
 * `display` (`allow-discrete`) still runs, since transitions come before
 * `!important` in the cascade.
 */
export function moduleCss(tokenProperties: string[]): string {
  const properties = tokenProperties.map((p) => ` ${p};`).join('')
  return [
    `${WRAPPER} { contain: layout paint; container-type: inline-size; anchor-scope: all;${properties} }`,
    `@media (prefers-reduced-motion: reduce) { ${WRAPPER} *, ${WRAPPER} *::before, ${WRAPPER} *::after { animation: none !important; transition: none !important; } }`,
    `:where(${part('panel')}[data-state='inactive']) { display: none; }`,
    `:where(${part('track')}) { display: flex; overflow-x: auto; scroll-snap-type: x mandatory; overscroll-behavior-x: contain; scrollbar-width: none; }`,
    // A width, not a flex basis: the agent's width makes a peek.
    `:where(${part('track')} > [data-part='slide']) { flex: none; width: 100%; scroll-snap-align: start; }`,
    // Open: the dialog by showModal(), or by the editor; the popover by the
    // browser (before hydration too), or by the editor.
    `:where(${part('dialog')}:not([open])) { display: none !important; }`,
    `:where(${part('popover')}[data-state='closed']:not(:popover-open)) { display: none !important; }`,
    // While editing, the popover is a box in the flow (it's a <span>).
    `:where(${part('popover')}:not([popover])) { display: block; }`,
    // Centred, as the browser has it: a site's reset (margin: 0 on every
    // element) would put them in the corner.
    `:where(${part('dialog')}:modal, ${part('popover')}[popover]) { margin: auto; }`,
    // Below its trigger, flipped where there's no room. Without position-area
    // (Chrome 125 to 128 had it by another name), the browser centres it.
    `@supports (position-area: block-end) { :where(${part('popover')}[popover]) { margin: 0; position-area: block-end span-inline-end; position-try-fallbacks: flip-block, flip-inline; } }`,
  ].join('\n')
}
