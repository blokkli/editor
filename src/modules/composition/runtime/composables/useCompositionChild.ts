import { computed, inject } from '#imports'
import type { ComputedRef, InjectionKey } from 'vue'
import type { CompositionImagePlacement } from '../shared/placement'

export type CompositionChildContext = {
  /** The child's key in the composition's markup. */
  key: string
  /**
   * How its image is shown: its sizes, crops and loading, from its box as the
   * editor measured it when the composition was written, in the frame around
   * the composition (`frame` in tokens.ts). Without a measurement, the
   * agent's widths of an older composition, else the frame's width.
   */
  placement: CompositionImagePlacement
}

export const INJECT_COMPOSITION_CHILD = Symbol(
  'blokkli_composition_child',
) as InjectionKey<ComputedRef<CompositionChildContext>>

/**
 * In a paragraph type's component for compositions: where the composition
 * placed it. The image's placement turns into the site's image style.
 *
 * The component's root is the element the markup placed: the composition's
 * class and id and the child's key arrive on it as attributes, so it has a
 * single root.
 */
export function useCompositionChild(): ComputedRef<CompositionChildContext | null> {
  const context = inject(INJECT_COMPOSITION_CHILD, null)
  return computed(() => context?.value ?? null)
}
