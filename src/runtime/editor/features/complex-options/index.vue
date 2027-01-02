<template>
  <NestedEditorOverlay
    v-if="uuid"
    :id="'complex-option-' + dataType"
    :uuid
    :title="
      getText(config!.editTitle.key, config!.editTitle.defaultTranslation)
    "
    :icon="config!.editorIcon"
    theme="accent"
    :element
    :before-close="save"
    @submit="onClosed"
    @close="onClosed"
  >
    <component
      :is="config!.editorComponent"
      ref="editorRef"
      :data
      :uuid
      :option-key="optionKey"
    />
  </NestedEditorOverlay>
</template>

<script setup lang="ts">
import { onBlokkliEvent } from '#blokkli/editor/composables'
import {
  defineBlokkliFeature,
  ref,
  useTemplateRef,
  useBlokkli,
  computed,
} from '#imports'
import { NestedEditorOverlay } from '#blokkli/editor/components'
import { COMPLEX_OPTION_TYPES } from '#blokkli-build/complex-option-types'

defineBlokkliFeature({
  id: 'complex-options',
  icon: 'bk_mdi_edit',
  label: 'Complex Options',
  description: 'Edit complex option types such as charts.',
  requiredAdapterMethods: ['updateOptions'],
})

const { $t, state, adapter, dom, blocks, permissions, types } = useBlokkli()
const getText = $t

const uuid = ref<string | null>(null)
const optionKey = ref('')
const dataType = ref('')

const config = computed(() => {
  if (!dataType.value) {
    return null
  }
  return COMPLEX_OPTION_TYPES[
    dataType.value as keyof typeof COMPLEX_OPTION_TYPES
  ]
})

const element = computed(() => {
  if (!uuid.value) {
    return null
  }
  const block = blocks.getBlock(uuid.value)
  if (!block) {
    return null
  }
  return dom.getDragElement(block)
})

const data = computed(() => {
  if (!uuid.value || !optionKey.value) {
    return null
  }
  const rawData =
    state.mutatedOptions[uuid.value]?.[optionKey.value] ||
    state.getFieldListItem(uuid.value)?.options?.[optionKey.value]
  if (rawData) {
    try {
      return JSON.parse(rawData)
    } catch {
      return null
    }
  }
  return null
})

/**
 * What the editor component of a complex option type exposes.
 */
type ComplexOptionEditor = {
  /** The value of the option, as the editor has it. */
  getData: () => unknown

  /**
   * Saves what the editor changed itself, instead of the option's value.
   * Resolves to `false` to keep the overlay open.
   */
  save?: () => Promise<boolean>
}

const editorRef = useTemplateRef<ComplexOptionEditor>('editorRef')

/**
 * Saves on close, before the overlay hides: a refused save keeps it open.
 */
async function save(): Promise<boolean> {
  const editor = editorRef.value
  if (!uuid.value || !editor) {
    return true
  }
  if (editor.save) {
    return editor.save()
  }

  const value = JSON.stringify(editor.getData())
  if (value === JSON.stringify(data.value)) {
    return true
  }
  const blockUuid = uuid.value
  return state.mutateWithLoadingState(
    () =>
      adapter.updateOptions!([
        { uuid: blockUuid, key: optionKey.value, value },
      ]),
    $t('complexOptionsSaveError', 'The data could not be saved.'),
  )
}

function onClosed() {
  uuid.value = null
}

/**
 * Outside of editing mode, only a type whose editor edits translations
 * opens, on a block whose translations differ: an untranslatable block's
 * values are the same in every language.
 */
function canOpenInMode(blockUuid: string, type: string): boolean {
  if (state.editMode.value === 'editing') {
    return true
  }
  if (state.editMode.value !== 'translating') {
    return false
  }
  if (!COMPLEX_OPTION_TYPES[type]?.translatable) {
    return false
  }
  const bundle = blocks.getBlock(blockUuid)?.bundle
  return !!bundle && !!types.getBlockBundleDefinition(bundle)?.isTranslatable
}

onBlokkliEvent('option:edit-complex', (e) => {
  if (
    !(e.dataType in COMPLEX_OPTION_TYPES) ||
    !permissions.canEditBlock(e.uuid) ||
    !canOpenInMode(e.uuid, e.dataType)
  ) {
    return
  }
  uuid.value = e.uuid
  optionKey.value = e.key
  dataType.value = e.dataType
})
</script>
