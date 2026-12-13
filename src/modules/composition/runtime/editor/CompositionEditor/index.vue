<template>
  <div
    class="h-full overflow-auto"
    data-test="composition-editor"
    @wheel.passive.stop
  >
    <div class="flex flex-col gap-20 p-20">
      <BlockTexts ref="texts" :uuid>
        <template #empty>
          <p class="text-sm text-mono-700">
            {{ $t('compositionNoTexts', 'This composition has no texts.') }}
          </p>
        </template>
      </BlockTexts>

      <details
        v-if="showSource"
        class="border-t border-mono-300 pt-20"
        data-test="composition-source"
      >
        <summary class="cursor-pointer font-semibold text-sm">
          {{ $t('compositionSource', 'Source') }}
        </summary>
        <div class="pt-10">
          <Source :data :uuid :option-key />
        </div>
      </details>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, useBlokkli, useTemplateRef } from '#imports'
import BlockTexts from '#blokkli/editor/components/BlockTexts/index.vue'
import type { StoredComposition } from '../../shared/format'
import Source from './Source/index.vue'

// A composition's texts, as a table that saves the changed ones on close. In
// editing mode, the source follows, for who may write compositions.
const props = defineProps<{
  data: StoredComposition | null
  uuid: string
  optionKey: string
}>()

const { $t, state, permissions } = useBlokkli()

const texts = useTemplateRef('texts')

const showSource = computed(
  () =>
    state.editMode.value === 'editing' &&
    permissions.hasPermission('write_compositions'),
)

defineExpose({
  /** The option's value: the editor changes texts, not the option. */
  getData(): StoredComposition | null {
    return props.data
  },
  save(): Promise<boolean> {
    return texts.value?.save() ?? Promise.resolve(true)
  },
})
</script>
