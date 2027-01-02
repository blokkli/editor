import { effectScope, useNuxtApp } from '#imports'
import factory from '#blokkli-build/composition-adapter'
import type { CompositionAdapter } from '../runtimeAdapter'

const KEY = '__blokkliCompositionAdapter'

/**
 * The project's composition adapter (blokkli/composition/adapter.ts), made
 * once per app (once per request on the server). In a scope of its own: a
 * watcher it starts outlives the component that asked first.
 */
export function useCompositionAdapter(): CompositionAdapter {
  const nuxtApp = useNuxtApp() as ReturnType<typeof useNuxtApp> & {
    [KEY]?: CompositionAdapter
  }
  let adapter = nuxtApp[KEY]
  if (!adapter) {
    let created: CompositionAdapter | undefined
    const make = factory
    if (make) {
      nuxtApp.runWithContext(() => {
        created = effectScope(true).run(make)
      })
    }
    adapter = created ?? {}
    nuxtApp[KEY] = adapter
  }
  return adapter
}
