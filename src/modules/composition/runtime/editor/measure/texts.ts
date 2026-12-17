// The texts the editor hands to the measuring page: they move the boxes as
// much as the CSS does. The page runs with the editor's session, so markup
// reaches it only sanitized, never as the agent wrote it.

import type { CompositionTextRole } from '../../shared/format'

/** A text as the renderer takes it. */
export type MeasureText = { key: string; value: string; processed?: string }

/**
 * Every text the source refers to, in the editor's language: a plain text as
 * its words, a markup text also sanitized as the HTML to show. A text that
 * isn't there yet is empty.
 */
export function measureTexts(
  roles: Record<string, CompositionTextRole>,
  texts: Record<string, string>,
  sanitize: (html: string) => string,
): MeasureText[] {
  return Object.entries(roles).map(([key, role]) => {
    const value = Object.hasOwn(texts, key) ? (texts[key] ?? '') : ''
    return role === 'markup'
      ? { key, value, processed: sanitize(value) }
      : { key, value }
  })
}
