<template>
  <NestedEditorOverlay
    v-if="uuid"
    id="fragment-texts"
    :uuid
    :title="$t('fragmentTextsTitle', 'Edit texts')"
    icon="bk_mdi_newspaper"
    theme="accent"
    :element
    :before-close="save"
    @submit="onClosed"
    @close="onClosed"
  >
    <div
      class="h-full overflow-auto"
      data-test="fragment-texts"
      @wheel.passive.stop
    >
      <div class="p-20">
        <BlockTexts ref="texts" :uuid />
      </div>
    </div>
  </NestedEditorOverlay>
</template>

<script setup lang="ts">
import { onBlokkliEvent } from '#blokkli/editor/composables'
import {
  computed,
  defineBlokkliFeature,
  ref,
  useBlokkli,
  useTemplateRef,
} from '#imports'
import { NestedEditorOverlay } from '#blokkli/editor/components'
import BlockTexts from '#blokkli/editor/components/BlockTexts/index.vue'

defineBlokkliFeature({
  id: 'fragment-texts',
  icon: 'bk_mdi_newspaper',
  label: 'Fragment Texts',
  description: 'Edit the texts of a fragment in an overlay.',
  requiredAdapterMethods: ['updateFieldValueBatched'],
})

const { $t, state, dom, blocks, permissions } = useBlokkli()

const uuid = ref<string | null>(null)

const element = computed(() => {
  const block = uuid.value ? blocks.getBlock(uuid.value) : null
  return block ? dom.getDragElement(block) : null
})

const texts = useTemplateRef('texts')

/**
 * Saves the changed texts on close, before the overlay hides: a refused save
 * keeps it open.
 */
function save(): Promise<boolean> {
  return texts.value?.save() ?? Promise.resolve(true)
}

function onClosed() {
  uuid.value = null
}

// Edit opens it in editing mode, "Edit translation…" in translating mode.
onBlokkliEvent('fragment:edit-texts', (e) => {
  const mode = state.editMode.value
  if (
    (mode !== 'editing' && mode !== 'translating') ||
    !permissions.canEditBlock(e.uuid)
  ) {
    return
  }
  uuid.value = e.uuid
})
</script>
