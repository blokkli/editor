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
 * slide per view. At zero specificity: a selector of the agent's outweighs it.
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
  ].join('\n')
}
