// The composition module: the agent composes bespoke sections from HTML, the
// site's paragraphs, the components (mechanics and the project's primitives)
// and the design tokens a project defines.

import type { VNodeChild } from 'vue'

export type CompositionToken = {
  /** What replaces `{token}` in the group's `propertyValue`. */
  value: string
  label?: string
  /** What the token is for. The agent reads it. */
  description?: string
  /** The value of the group's custom property for this token. */
  propertyValue?: string
  /**
   * What the token resolves to on the site: a fixed value (`#a3212b`,
   * `0.5rem`), or the range of one that grows with the window. The compiler
   * warns when the agent's CSS has a raw value that equals it or comes close.
   */
  cssValue?: string | { min: string; max: string }
  /**
   * The custom properties that come with the token, by their suffix, with
   * their values: `{ 'line-height': '1.08' }` for `--text-h1--line-height`.
   * The agent's guide lists them.
   */
  properties?: Record<string, string>
}

/**
 * What a token group is for: the compiler checks raw values in the properties
 * of its kind (colours, spacing, font sizes, font families).
 */
export type CompositionTokenKind = 'color' | 'space' | 'text' | 'font'

export type CompositionTokenGroup = {
  label: string
  description?: string
  /** For the warnings about raw values. */
  kind?: CompositionTokenKind
  tokens: Record<string, CompositionToken>
  /**
   * The custom property the agent's CSS uses for a token of the group, e.g.
   * `--color-{name}`. `{name}` is the token's name.
   */
  property?: string
  /**
   * The value of that property, when the site's theme doesn't have it: every
   * composition defines it. `{token}` is the token's value, e.g.
   * `calc(var(--spacing) * {token})`. A token's own `propertyValue` wins.
   */
  propertyValue?: string
}

export type CompositionBreakpoint = {
  label: string
  /** The width it starts at, for the agent's `@container` rules. */
  minWidth?: string
  description?: string
}

/**
 * A composition's width from a window width on, in CSS pixels: `vw` percent of
 * the window plus `px`. `{ vw: 100, px: -32 }` is the window less a gutter of
 * 16 on each side; `{ px: 864 }` a container at its `max-width`.
 */
export type CompositionFrameRange = {
  vw?: number
  px?: number
}

/**
 * How wide the container around a composition makes it: its content box (the
 * container's width less its `padding-inline`), from a window width on, one
 * entry wherever the container's CSS changes, its cap included. Derive it
 * from the container's CSS, then measure its content box in the middle of each
 * range. A container that is 10 of 12 columns with 14 px gutters below 1280,
 * 8 of 12 from 1280, at most 864:
 *
 * ```ts
 * {
 *   0: { vw: 100, px: -32 },
 *   768: { vw: 83.33, px: -29 },
 *   1024: { vw: 83.33, px: -57 },
 *   1280: { vw: 66.67, px: -56 },
 *   1380: { px: 864 },
 * }
 * ```
 */
export type CompositionFrameRanges = Record<number, CompositionFrameRange>

/** A frame: what it looks like, for the agent, and its width. */
export type CompositionFrameWidth = {
  /**
   * What the frame is and looks like: what the agent designs for ("The text
   * column, aligned with the text blocks"; "The whole window: draw your own
   * background").
   */
  description?: string
  ranges: CompositionFrameRanges
}

/**
 * The frame around a composition, which the project's component renders: one
 * for every composition, or one per value of the composition paragraph's
 * option (`option`) that picks it, by value. In the second form, each value
 * the option has needs an entry.
 */
export type CompositionFrameConfig =
  | CompositionFrameWidth
  | {
      option: string
      widths: Record<string, CompositionFrameWidth>
    }

/**
 * A class of the site's that a composition may use: the compiler leaves its
 * name as written, so the site's rules for it apply.
 */
export type CompositionClass = {
  /**
   * What it's for and how it looks: what matters to the agent, not every
   * value (a link: its colour, that it's inline; a button: its colours, its
   * height). The agent reads it.
   */
  description: string
  /**
   * The classes that only go with this one (`is-secondary`), with what each
   * changes.
   */
  modifiers?: Record<string, string>
}

export type CompositionTokens = {
  /** From the smallest to the largest. */
  breakpoints: Record<string, CompositionBreakpoint>
  groups: Record<string, CompositionTokenGroup>
  /**
   * The frame around a composition, and how wide it makes it: for the sizes of
   * its images, and the agent. Without it, the whole window up to 1920 px.
   */
  frame?: CompositionFrameConfig
  /**
   * The site's classes a composition may use, by name: a button, a link, the
   * container of formatted text. Only names that markup takes
   * (`card-title`, not `md:flex`), none starting with `bk-`; others are
   * ignored. Keep the site's rules for them in a cascade layer
   * (`@layer components`): a composition's rules and the module's (which hide
   * a tab's inactive panels) then win over them.
   */
  classes?: Record<string, CompositionClass>
}

/**
 * A prop of a component, as the compiler checks it. Props take literal values
 * only, and a text prop also a text of the paragraph (`:label="texts.year"`).
 */
export type CompositionComponentProp =
  | { type: 'string'; required?: boolean; default?: string }
  /**
   * Words the visitor reads or hears (a trigger's label, an accessible
   * name): a literal, or a text of the paragraph, which editors edit and
   * translators translate. Its render component gets a `CompositionText`.
   */
  | { type: 'text'; required?: boolean; default?: string }
  | {
      type: 'number'
      min?: number
      max?: number
      required?: boolean
      default?: number
    }
  /** A CSS time: `2s`, `800ms`. */
  | { type: 'time'; required?: boolean; default?: string }
  /**
   * A date (`2027-06-11`), or a date and time (`2027-06-11T10:00`), in the
   * site's time zone (the composition adapter's `timeZone`) unless it has an
   * offset (`Z`, `+02:00`). Stored as written.
   */
  | {
      type: 'datetime'
      required?: boolean
      default?: string
      /** The compiler warns when the moment has passed. */
      future?: boolean
    }
  /** Written bare: `<Slides loop>`. */
  | { type: 'boolean'; default?: boolean }
  | {
      type: 'enum'
      values: string[]
      required?: boolean
      default?: string
    }

/**
 * A slot of a component: `default` is what's between its tags, the others are
 * `<template #name>`.
 */
export type CompositionComponentSlot = {
  /**
   * `flow`: any markup. `trigger`: it renders inside a `<button>`, so only
   * phrasing elements and placed paragraphs that aren't interactive, nothing
   * that is a link or has a trigger itself.
   */
  content: 'flow' | 'trigger'
  /** A prop the slot replaces: either the prop or the slot, not both. */
  replaces?: string
  /**
   * A boolean prop the slot needs (`unstyled`): without it, the slot is left
   * out (`#prev` shows only on a mechanic whose controls aren't the site's).
   */
  requires?: string
  /**
   * A named slot whose content isn't shown while editing (`#ended` before its
   * date): a placed paragraph there couldn't be edited, so the compiler
   * refuses one.
   */
  paragraphs?: false
}

/**
 * A component a composition can use: one of blökkli's mechanics (`<Tabs>`), or
 * a primitive of the project's (`<Icon>`). What the compiler and the renderer
 * check. Its text for the agent is the `guide.md` beside the definition.
 */
export type CompositionComponentDefinition = {
  props: Record<string, CompositionComponentProp>
  /** Without slots, nothing goes between its tags. */
  slots?: Record<string, CompositionComponentSlot>
  /**
   * Only directly inside this component (`Tab` in `Tabs`). It has no render
   * component: its parent renders it, from its `items`.
   */
  parent?: string
  /**
   * Only somewhere inside this component, at any depth (`Step` in `Steps`).
   * It renders itself: the renderer gives it its `index` among those inside
   * the same container, and the container their `count`.
   */
  inside?: string
  /**
   * The only components directly inside it (whitespace aside). Its render
   * component gets them as its `items`.
   */
  children?: string[]
  /** The element it renders as its root, for the agent's checks and guide. */
  root: string
  /**
   * Its class goes on a panel that the module hides while inactive (`Tab`):
   * the compiler warns about a `display` on that class.
   */
  panel?: true
}

export type CompositionComponent = CompositionComponentDefinition & {
  /** Its tag in a composition's markup: `Tabs`. */
  tag: string
}

/** A prop's value, as the compiler stores it. */
export type CompositionPropValue = string | number | boolean

/**
 * A text prop's value, as its render component gets it: the words, and for a
 * text of the paragraph its field name
 * (`field_blokkli_composition_texts:label`), for `v-blokkli-editable` on the
 * element that shows it. A literal has no name.
 */
export type CompositionText = { name?: string; value: string }

/**
 * A component that its parent renders (a `<Tab>` of `<Tabs>`): what the parent's
 * render component gets in its `items` prop, one per child.
 */
export type CompositionComponentItem = {
  tag: string
  /** Its props, with the definition's defaults; a text prop as a `CompositionText`. */
  props: Record<string, CompositionPropValue | CompositionText>
  class?: string
  id?: string
  style?: Record<string, string>
  /**
   * Its slots, rendered by the composition's renderer: render one with
   * `<ItemSlot :render="item.slots.trigger" />`.
   */
  slots: Partial<Record<string, () => VNodeChild[]>>
}

/**
 * A text prop's value as an item's props hold it (`item.props.label`): the
 * text, or undefined for anything else.
 */
export function asText(value: unknown): CompositionText | undefined {
  return value &&
    typeof value === 'object' &&
    typeof (value as CompositionText).value === 'string'
    ? (value as CompositionText)
    : undefined
}

export function defineCompositionComponent(
  tag: string,
  definition: CompositionComponentDefinition,
): CompositionComponent {
  return { tag, ...definition }
}

export function defineCompositionTokens(
  tokens: CompositionTokens,
): CompositionTokens {
  return tokens
}

/**
 * The project's icons (`blokkli/composition/icons.ts`): the names `<Icon>`
 * and the controls take. The server's compiler loads it too: import only what
 * Nitro resolves (a list, a JSON file, a module's runtime export).
 */
export type CompositionIcons<N extends string = string> = {
  names: readonly N[]
}

export function defineCompositionIcons<const N extends string>(
  icons: CompositionIcons<N>,
): CompositionIcons<N> {
  return icons
}
