import type { CompositionTokenGroup, CompositionTokenKind } from '../../types'

// Raw values are allowed but warned about: the compiler knows the tokens and
// their values, so it can say which token a raw value equals or comes close
// to. The agent fixes it in its next call, or leaves it.

const KIND_PROPERTIES: Record<CompositionTokenKind, RegExp> = {
  color:
    /^(?:color|background(?:-color)?|border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?-color|outline-color|fill|stroke|text-decoration-color|caret-color|accent-color|column-rule-color)$/,
  space:
    /^(?:(?:margin|padding)(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?|gap|row-gap|column-gap|inset(?:-(?:block|inline)(?:-(?:start|end))?)?|top|right|bottom|left)$/,
  text: /^font-size$/,
  font: /^font-family$/,
}

/** How close a colour may be (RGB distance) to be called close to a token. */
const NEAR_COLOR = 24

type Rgb = [number, number, number]

function parseColor(value: string): Rgb | null {
  const hex = /^#([0-9a-f]{3,8})$/i.exec(value)?.[1]
  if (hex) {
    if (hex.length === 3 || hex.length === 4) {
      return [0, 1, 2].map((i) => parseInt(hex[i]! + hex[i]!, 16)) as Rgb
    }
    if (hex.length === 6 || hex.length === 8) {
      return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb
    }
    return null
  }
  const rgb =
    /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})(?:[\s,/]+[\d.%]+)?\s*\)$/i.exec(
      value,
    )
  return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null
}

/** A length in CSS pixels (16 to the rem), or null. */
function toPx(value: string): number | null {
  const match = /^(-?(?:\d+(?:\.\d+)?|\.\d+))(px|rem|em)?$/i.exec(value.trim())
  if (!match) return null
  const amount = Number(match[1])
  if (!match[2]) return amount === 0 ? 0 : null
  return match[2].toLowerCase() === 'px' ? amount : amount * 16
}

function formatPx(px: number): string {
  return `${Math.round(px * 10) / 10}px`
}

/** The custom property a token of a group is used by. */
function tokenProperty(group: CompositionTokenGroup, name: string): string {
  return group.property ? group.property.replace('{name}', name) : `--${name}`
}

/** The groups of a kind with their tokens' values. */
function tokensOfKind(
  groups: Record<string, CompositionTokenGroup>,
  kind: CompositionTokenKind,
) {
  const result: {
    property: string
    value: string | { min: string; max: string }
  }[] = []
  for (const group of Object.values(groups)) {
    if (group.kind !== kind) continue
    for (const [name, token] of Object.entries(group.tokens)) {
      if (token.cssValue !== undefined) {
        result.push({
          property: tokenProperty(group, name),
          value: token.cssValue,
        })
      }
    }
  }
  return result
}

function colorWarning(
  value: string,
  groups: Record<string, CompositionTokenGroup>,
): string | null {
  const tokens = tokensOfKind(groups, 'color')
    .map((t) => ({
      ...t,
      rgb: typeof t.value === 'string' ? parseColor(t.value) : null,
    }))
    .filter((t): t is typeof t & { rgb: Rgb } => !!t.rgb)
  if (!tokens.length) return null

  const raw = value.match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi)?.[0]
  if (!raw) return null
  const rgb = parseColor(raw)
  if (!rgb) return null

  let nearest = tokens[0]!
  let distance = Infinity
  for (const token of tokens) {
    const d = Math.hypot(...token.rgb.map((c, i) => c - rgb[i]!))
    if (d < distance) {
      distance = d
      nearest = token
    }
  }
  if (distance === 0) {
    return `${raw}: var(${nearest.property}) has this value.`
  }
  if (distance <= NEAR_COLOR) {
    return `${raw} comes close to var(${nearest.property}) (${nearest.value as string}).`
  }
  return `${raw} is a raw colour: use the colour tokens (${tokens.map((t) => t.property).join(', ')}).`
}

function lengthWarning(
  value: string,
  groups: Record<string, CompositionTokenGroup>,
  kind: 'space' | 'text',
): string | null {
  const tokens = tokensOfKind(groups, kind)
    .map((t) => {
      if (typeof t.value === 'string') {
        const px = toPx(t.value)
        return px === null ? null : { ...t, min: px, max: px }
      }
      const min = toPx(t.value.min)
      const max = toPx(t.value.max)
      return min === null || max === null ? null : { ...t, min, max }
    })
    .filter((t): t is NonNullable<typeof t> => !!t)
  if (!tokens.length) return null

  // The first raw length that isn't 0.
  const raw = value
    .match(/(?<![\w.-])-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|rem|em)\b/gi)
    ?.find((v) => toPx(v) !== 0)
  if (!raw) return null
  const px = Math.abs(toPx(raw)!)

  // Below half the smallest step: a hairline (a 1px offset onto a rule), not
  // a spacing that a token would say better.
  const smallest = Math.min(
    ...tokens.map((t) => t.min).filter((min) => min > 0),
  )
  if (Number.isFinite(smallest) && px < smallest / 2) return null

  let nearest = tokens[0]!
  let distance = Infinity
  for (const token of tokens) {
    const d =
      px < token.min ? token.min - px : px > token.max ? px - token.max : 0
    if (d < distance) {
      distance = d
      nearest = token
    }
  }
  const range =
    nearest.min === nearest.max
      ? formatPx(nearest.min)
      : `${formatPx(nearest.min)}–${formatPx(nearest.max)}`
  if (distance < 0.5) {
    return nearest.min === nearest.max
      ? `${raw}: var(${nearest.property}) has this value.`
      : `${raw} is within var(${nearest.property}) (${range}), which grows with the window.`
  }
  return kind === 'space'
    ? `${raw}: the nearest step is var(${nearest.property}) (${range}).`
    : `${raw}: the nearest size is var(${nearest.property}) (${range}).`
}

/**
 * A warning for a raw value where a token applies, or null: a colour, a
 * spacing, a font size or a font family that isn't a token.
 */
export function rawValueWarning(
  prop: string,
  value: string,
  groups: Record<string, CompositionTokenGroup>,
): string | null {
  // A token, or the composition's own custom property: the agent chose it.
  if (prop.startsWith('--') || /var\(/i.test(value)) return null
  const kind = (Object.keys(KIND_PROPERTIES) as CompositionTokenKind[]).find(
    (k) => KIND_PROPERTIES[k].test(prop),
  )
  if (!kind) return null
  let warning: string | null = null
  if (kind === 'color') warning = colorWarning(value, groups)
  else if (kind === 'space' || kind === 'text') {
    warning = lengthWarning(value, groups, kind)
  } else {
    const fonts = tokensOfKind(groups, 'font')
    if (fonts.length && !/^(?:inherit|initial|unset|revert)$/i.test(value)) {
      warning = `${value} is a raw font family: use the font tokens (${fonts.map((t) => t.property).join(', ')}).`
    }
  }
  return warning ? `${prop}: ${warning}` : null
}

/**
 * A `display` on a class that's on a panel: it outweighs the module's rule
 * that hides inactive panels, so they all show.
 */
export function panelDisplayWarning(className: string, tag: string): string {
  return `.${className} is on a <${tag}>'s panel: a display here shows the inactive panels too. Put a <div> inside the panel for the layout, or select .${className}[data-state='active'].`
}
