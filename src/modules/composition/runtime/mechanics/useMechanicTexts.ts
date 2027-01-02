import { computed, inject } from '#imports'
import type { ComputedRef } from 'vue'
import { INJECT_PROVIDER_CONTEXT } from '#blokkli/helpers/injections'
import { useCompositionAdapter } from '../composables/useCompositionAdapter'
import { mergeTexts } from './texts'
import type { MechanicTexts } from './texts'

/** In the page's language: the project's texts over the built-in ones. */
export function useMechanicTexts(): ComputedRef<MechanicTexts> {
  const provider = inject(INJECT_PROVIDER_CONTEXT, null)
  const adapter = useCompositionAdapter()
  return computed(() =>
    mergeTexts(provider?.value.language ?? '', adapter.texts),
  )
}
