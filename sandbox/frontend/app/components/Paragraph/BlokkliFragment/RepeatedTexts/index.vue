<template>
  <section class="container-wide py-4">
    <!-- As for another width of the window: the first place in the document
    isn't displayed. -->
    <p
      v-blokkli-editable="texts.title"
      class="hidden"
      data-test="repeated-title"
      data-test-place="hidden"
    >
      {{ texts.title.value }}
    </p>
    <div class="grid grid-cols-2 gap-6">
      <h2
        v-blokkli-editable="texts.title"
        data-test="repeated-title"
        data-test-place="left"
      >
        {{ texts.title.value }}
      </h2>
      <p
        v-if="showsRight"
        v-blokkli-editable="texts.title"
        data-test="repeated-title"
        data-test-place="right"
      >
        {{ texts.title.value }}
      </p>
    </div>
    <div class="grid grid-cols-2 gap-6">
      <div
        v-blokkli-editable="texts.intro"
        data-test="repeated-intro"
        v-html="texts.intro.value"
      />
      <div
        v-blokkli-editable="texts.intro"
        data-test="repeated-intro"
        v-html="texts.intro.value"
      />
    </div>
    <!-- Further down: an editor above it isn't above the others. -->
    <BlokkliEditable
      v-slot="{ value }"
      :name="texts.title.name"
      :value="texts.title.value"
      tag="p"
      class="mt-40"
      data-test="repeated-title"
      data-test-place="component"
    >
      <em>{{ value }}</em>
    </BlokkliEditable>
    <button data-test="repeated-toggle" @click="showsRight = !showsRight">
      Toggle
    </button>
  </section>
</template>

<script lang="ts" setup>
// For the E2E tests of a text that is shown in several places
// (test/e2e-drupal/features/editable-field/places).
const { texts } = defineBlokkliFragment({
  name: 'repeated_texts',
  label: 'Repeated texts',
  description: 'For the E2E tests only.',
  texts: {
    title: { label: 'Title', default: 'The default title' },
    intro: {
      label: 'Intro',
      markup: true,
      default: '<p>The default intro</p>',
    },
  },
})

const showsRight = ref(true)
</script>
