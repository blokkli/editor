// The module's own rules, the same for every composition: once per page, not
// signed. No imports outside this folder.

import { SCOPE_ATTRIBUTE } from './css'

const WRAPPER = `[${SCOPE_ATTRIBUTE}]`

/**
 * The wrapper's containment (fixed descendants stay inside it, its own
 * stacking context, anchor names that resolve within it), the tokens' custom
 * properties the site's theme doesn't have, animations off for who asks for
 * less motion, and the inactive panels of the mechanics hidden (a selector of
 * the agent's outweighs it).
 */
export function moduleCss(tokenProperties: string[]): string {
  const properties = tokenProperties.map((p) => ` ${p};`).join('')
  return [
    `${WRAPPER} { contain: layout paint; container-type: inline-size; anchor-scope: all;${properties} }`,
    `@media (prefers-reduced-motion: reduce) { ${WRAPPER} *, ${WRAPPER} *::before, ${WRAPPER} *::after { animation: none !important; transition: none !important; } }`,
    `:where(${WRAPPER} [data-part='panel'][data-state='inactive']) { display: none; }`,
  ].join('\n')
}
