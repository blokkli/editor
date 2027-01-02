import { describe, expect, test } from 'vitest'
import type { CompositionComponent } from '../../../types'

const definitions = import.meta.glob<{ default: CompositionComponent }>(
  './*/definition.ts',
  { eager: true },
)

describe("blökkli's components", () => {
  test('a slot that needs a prop names a boolean prop of its own', () => {
    for (const { default: definition } of Object.values(definitions)) {
      for (const [name, slot] of Object.entries(definition.slots ?? {})) {
        if (!slot.requires) continue
        expect(
          definition.props[slot.requires]?.type,
          `${definition.tag} #${name}`,
        ).toBe('boolean')
      }
    }
  })

  test('a mechanic with site controls can leave them to the agent', () => {
    for (const tag of ['Slides', 'Dialog', 'Compare']) {
      const definition = Object.values(definitions).find(
        (d) => d.default.tag === tag,
      )!.default
      expect(definition.props.unstyled?.type).toBe('boolean')
    }
  })
})
