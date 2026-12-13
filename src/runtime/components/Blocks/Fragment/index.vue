<template>
  <component :is="component" v-if="component" />
</template>

<script lang="ts" setup>
import { getComponent } from '#blokkli/helpers/imports'
import { provide, defineBlokkli, inject, computed } from '#imports'
import {
  INJECT_ALL_COMPONENTS_CHUNK,
  INJECT_FRAGMENT_CONTEXT,
  INJECT_FRAGMENT_TEXTS,
} from '#blokkli/helpers/injections'
import type { BlokkliFragmentName } from '#blokkli-build/definitions'
import type { FragmentTextItem } from '#blokkli/helpers/fragmentTexts'

export type Props = {
  name: BlokkliFragmentName

  /**
   * The texts that editors changed, by key, in the page's language. The
   * fragment's code has the defaults.
   */
  texts?: (FragmentTextItem | null)[] | null
}

const componentProps = defineProps<Props>()

const ctx = defineBlokkli({
  bundle: 'BK_BUNDLE_FRAGMENT',
  editor: {
    icon: 'bk_mdi_newspaper',
    disableEdit: true,
  },
})

const providerType = ctx.provider.value?.providerType

const allComponentsChunk = inject(INJECT_ALL_COMPONENTS_CHUNK, null)
const component = getComponent(
  'fragment',
  componentProps.name,
  {
    fieldListType: undefined,
    parentBundle: undefined,
    providerType,
  },
  allComponentsChunk,
)

provide(INJECT_FRAGMENT_CONTEXT, ctx)
provide(
  INJECT_FRAGMENT_TEXTS,
  computed(() => componentProps.texts ?? []),
)
</script>
