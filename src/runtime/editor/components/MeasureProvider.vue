<template>
  <slot />
</template>

<script lang="ts" setup>
// The measuring mode (`?blokkliMeasure=<entity uuid>`): the page renders as a
// visitor sees it, but the entity's fields render nothing until the editor,
// in a frame of the same origin, asks for a measuring component in one of
// them (`window.__blokkliMeasure.render()`).
import { onBeforeUnmount, onMounted, provide, shallowRef } from '#imports'
import { COMPLEX_OPTION_TYPES } from '#blokkli-build/complex-option-types'
import { INJECT_MEASURE_TARGET } from '#blokkli/helpers/injections'
import type {
  MeasureApi,
  MeasureRequest,
  MeasureTarget,
} from '#blokkli/types/measure'

const target = shallowRef<MeasureTarget | null>(null)
let count = 0
let rejectPending: ((reason: Error) => void) | null = null

function render(request: MeasureRequest): Promise<HTMLElement> {
  const component = COMPLEX_OPTION_TYPES[request.type]?.measureComponent
  if (!component) {
    return Promise.reject(
      new Error(
        `The option type "${request.type}" has no measuring component.`,
      ),
    )
  }
  rejectPending?.(new Error('A later request replaced it.'))
  return new Promise((resolve, reject) => {
    rejectPending = reject
    target.value = {
      ...request,
      id: ++count,
      component,
      ready: (el) => {
        if (rejectPending !== reject) return
        rejectPending = null
        resolve(el)
      },
    }
  })
}

const api: MeasureApi = { render }

provide(INJECT_MEASURE_TARGET, target)

onMounted(() => {
  window.__blokkliMeasure = api
})

onBeforeUnmount(() => {
  if (window.__blokkliMeasure === api) delete window.__blokkliMeasure
  rejectPending?.(new Error('The page left the measuring mode.'))
  rejectPending = null
})
</script>
