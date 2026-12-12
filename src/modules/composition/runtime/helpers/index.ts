import type { CompositionClass, CompositionTokens } from '../types'
import { CLASS_PATTERN } from '../shared/markup'

/**
 * The custom properties of the token groups that the site's theme doesn't
 * have, as `name: value` pairs: every composition defines them.
 */
export function getTokenProperties(tokens: CompositionTokens): string[] {
  const result: string[] = []
  for (const group of Object.values(tokens.groups)) {
    if (!group.property) continue
    for (const [name, token] of Object.entries(group.tokens)) {
      const template = token.propertyValue ?? group.propertyValue
      if (!template) continue
      const property = group.property.split('{name}').join(name)
      result.push(`${property}: ${template.split('{token}').join(token.value)}`)
    }
  }
  return result
}

/**
 * The site's classes a composition may use (`tokens.classes`), with only the
 * names markup takes: not `md:flex`, and none starting with `bk-`, which the
 * agent's view of the rendered HTML drops.
 */
export function getSiteClasses(
  tokens: CompositionTokens,
): Record<string, CompositionClass> {
  const valid = (name: string) =>
    CLASS_PATTERN.test(name) && !name.startsWith('bk-')
  const result: Record<string, CompositionClass> = {}
  for (const [name, definition] of Object.entries(tokens.classes ?? {})) {
    if (!valid(name)) continue
    const modifiers = Object.fromEntries(
      Object.entries(definition.modifiers ?? {}).filter(([m]) => valid(m)),
    )
    result[name] = Object.keys(modifiers).length
      ? { description: definition.description, modifiers }
      : { description: definition.description }
  }
  return result
}
