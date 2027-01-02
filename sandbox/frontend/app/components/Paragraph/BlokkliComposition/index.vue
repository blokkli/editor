<template>
  <div :class="[spacing, width && WIDTH_CLASSES[width]]">
    <CompositionRenderer
      v-if="hasValue"
      :value="options.document"
      :children="paragraphs"
      :texts
      :frame="width ?? undefined"
      :at-top
      field-name="field_blokkli_composition_parts"
      texts-field="field_blokkli_composition_texts"
    />
    <p v-else-if="isEditing" class="bg-surface p-4 text-muted">
      {{
        $texts(
          'composition.empty',
          'An empty composition: ask the assistant to design one.',
        )
      }}
    </p>
  </div>
</template>

<script lang="ts" setup>
import type { ParagraphBlokkliCompositionFragment } from '#graphql-operations'
import { CompositionRenderer } from '#blokkli/composition/components'

// A bespoke section: markup with HTML elements, the primitives and mechanics
// of blokkli/composition and the paragraphs it places, and its CSS. The block
// option holds what Nuxt's server compiled and signed; the renderer verifies
// the signature. The paragraph type and its fields come with Drupal's
// paragraphs_blokkli_composition. The paragraphs it places (images, links)
// are in field_blokkli_composition_parts; the markup places each by its key.
// The texts it refers to ({{ texts.title }}) are in
// field_blokkli_composition_texts, by key; editors edit them where they are.
// The global option `width` picks its container, the frame its images are
// sized for (`frame` in blokkli/composition/tokens.ts).
defineProps<ParagraphBlokkliCompositionFragment>()

const block = defineBlokkli({
  bundle: 'blokkli_composition',
  chunkName: 'composition',
  globalOptions: ['width'],
  options: {
    document: {
      type: 'json',
      label: { en: 'Composition', de: 'Komposition', fr: 'Composition' },
      default: '{}',
      dataType: 'composition',
    },
  },
  propsFieldMapping: {
    paragraphs: { type: 'field', name: 'field_blokkli_composition_parts' },
    // Each text is a field of its own, `field_blokkli_composition_texts:<key>`,
    // which the renderer marks where it shows it.
    texts: null,
  },
  editor: {
    icon: 'bk_mdi_dashboard',
    previewWidth: 1200,
    addBehaviour: 'no-form',
    disableEdit: true,
    // The width only where it has an effect (useBlockWidth).
    determineVisibleOptions: (ctx) =>
      ctx.parentType || ctx.entity.entityBundle === 'page'
        ? ['document']
        : ['document', 'width'],
  },
})
const { options } = block
const isEditing = import.meta.blokkliEditing
const spacing = useBlockSpacing(block)
const width = useBlockWidth(block)

const hasValue = computed(() => !!options.value.document?.compiled)

// The first paragraph of the page: its images in the first screen load with
// the page.
const atTop = computed(() => block.index.value === 0 && !block.parentType.value)
</script>
