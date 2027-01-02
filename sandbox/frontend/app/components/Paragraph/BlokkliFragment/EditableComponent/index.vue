<template>
  <section class="container-wide py-4">
    <BlokkliEditable
      v-slot="{ value }"
      :name="texts.title.name"
      :value="texts.title.value"
      tag="h2"
      data-test="editable-component-title"
    >
      <template v-for="(part, i) in parts(value)" :key="i">
        <em v-if="part.emphasized">{{ part.text }}</em>
        <template v-else>{{ part.text }}</template>
      </template>
    </BlokkliEditable>
    <!-- Drupal's filtered HTML, or the default. -->
    <BlokkliEditable
      v-slot="{ value }"
      :name="texts.intro.name"
      :value="texts.intro.value"
      data-test="editable-component-intro"
    >
      <div class="rich-text" v-html="value" />
    </BlokkliEditable>
  </section>
</template>

<script lang="ts" setup>
// For the E2E tests of <BlokkliEditable>
// (test/e2e-drupal/features/editable-field/component): the component renders
// its own markup from the value, also while an editor types.
const { texts } = defineBlokkliFragment({
  name: 'editable_component',
  label: 'Editable component',
  description: 'For the E2E tests only.',
  texts: {
    title: { label: 'Title', default: 'The $default$ title' },
    intro: {
      label: 'Intro',
      markup: true,
      default: '<p>The default intro</p>',
    },
  },
})

/** Words between $ are emphasized. */
function parts(text: string) {
  return text
    .split('$')
    .map((part, i) => ({ text: part, emphasized: i % 2 === 1 }))
    .filter((part) => part.text)
}
</script>
