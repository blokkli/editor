import type { CompositionTokens } from '../types'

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
