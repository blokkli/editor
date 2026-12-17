import type {
  CompositionClass,
  CompositionTokenGroup,
  CompositionTokens,
} from '../types'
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

/**
 * A length in CSS pixels (16 to the rem), or null. Not `em` or `%`: they're
 * relative to the parent (an icon's `font-size: 1.25em`), no raw token value.
 */
export function lengthToPx(value: string): number | null {
  const match = /^(-?(?:\d+(?:\.\d+)?|\.\d+))(px|rem)?$/i.exec(value.trim())
  if (!match) return null
  const amount = Number(match[1])
  if (!match[2]) return amount === 0 ? 0 : null
  return match[2].toLowerCase() === 'px' ? amount : amount * 16
}

/**
 * The end of a scale: the token of a kind with the largest length, its custom
 * property and its value in CSS pixels (a range where it grows with the
 * window). Null without one.
 */
export function getLargestToken(
  groups: Record<string, CompositionTokenGroup>,
  kind: 'space' | 'text',
): { property: string; min: number; max: number } | null {
  let largest: { property: string; min: number; max: number } | null = null
  for (const group of Object.values(groups)) {
    if (group.kind !== kind || !group.property) continue
    for (const [name, token] of Object.entries(group.tokens)) {
      const value = token.cssValue
      if (value === undefined) continue
      const min = lengthToPx(typeof value === 'string' ? value : value.min)
      const max = lengthToPx(typeof value === 'string' ? value : value.max)
      if (min === null || max === null) continue
      if (!largest || max > largest.max) {
        largest = {
          property: group.property.split('{name}').join(name),
          min,
          max,
        }
      }
    }
  }
  return largest
}
