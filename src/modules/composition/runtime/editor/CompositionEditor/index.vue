<template>
  <div
    class="h-full overflow-auto bk-scrollbar-light bg-mono-100 border-t border-t-mono-400"
    data-test="composition-editor"
    @wheel.passive.stop
  >
    <div
      class="grid gap-20 p-20 items-start"
      :class="showState ? 'grid-cols-2' : 'grid-cols-1'"
    >
      <div>
        <PanelSection :title="$t('compositionTexts', 'Texts')">
          <BlockTexts ref="texts" :uuid>
            <template #empty>
              <p class="p-panel-gap text-sm text-mono-700">
                {{ $t('compositionNoTexts', 'This composition has no texts.') }}
              </p>
            </template>
          </BlockTexts>
        </PanelSection>
      </div>
      <div v-if="showState" data-test="composition-state">
        <State :data :uuid :option-key />
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, useBlokkli, useTemplateRef } from '#imports'
import BlockTexts from '#blokkli/editor/components/BlockTexts/index.vue'
import PanelSection from '#blokkli/editor/components/Panel/Section/index.vue'
import type { StoredComposition } from '../../shared/format'
import State from './State/index.vue'

// A composition's texts, as a table that saves the changed ones on close.
// Beside them, in editing mode, its state and source, for who may write
// compositions.
const props = defineProps<{
  data: StoredComposition | null
  uuid: string
  optionKey: string
}>()

const { $t, state, permissions } = useBlokkli()

const texts = useTemplateRef('texts')

const showState = computed(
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
