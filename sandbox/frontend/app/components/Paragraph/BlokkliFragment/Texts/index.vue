<template>
  <section
    class="container-wide py-4"
    :aria-label="texts.label.value"
    data-test="fragment-texts"
  >
    <h2 v-blokkli-editable="texts.title" data-test="fragment-texts-title">
      {{ texts.title.value }}
    </h2>
    <p v-blokkli-editable="texts.subtitle" data-test="fragment-texts-subtitle">
      {{ texts.subtitle.value }}
    </p>
    <p
      v-if="texts.note.value"
      v-blokkli-editable="texts.note"
      data-test="fragment-texts-note"
    >
      {{ texts.note.value }}
    </p>
    <!-- Drupal's filtered HTML, or the default. -->
    <div
      v-blokkli-editable="texts.intro"
      class="rich-text"
      data-test="fragment-texts-intro"
      v-html="texts.intro.value"
    />
  </section>
</template>

<script lang="ts" setup>
// For the E2E tests of a fragment's texts (test/e2e-drupal/features/fragments).
const { texts } = defineBlokkliFragment({
  name: 'texts_test',
  label: 'Texts',
  description: 'For the E2E tests only.',
  texts: {
    title: {
      label: 'Title',
      default: { en: 'The default title', de: 'Der vorgegebene Titel' },
    },
    // Never stored in the fixture: it shows its default.
    subtitle: {
      label: 'Subtitle',
      default: { en: 'The default subtitle', de: 'Der vorgegebene Untertitel' },
    },
    // Empty by default: the fragment leaves it out.
    note: { label: 'Note', default: '' },
    label: { label: 'Name for screen readers', default: 'Texts' },
    // Edited in Drupal's rich text form.
    intro: {
      label: 'Intro',
      markup: true,
      default: {
        en: '<p>The default <strong>intro</strong></p>',
        de: '<p>Die vorgegebene <strong>Einleitung</strong></p>',
      },
    },
    // Shown nowhere: editors reach it in the overlay of Edit only.
    heading: {
      label: 'Heading',
      required: true,
      default: { en: 'The default heading', de: 'Die vorgegebene Überschrift' },
    },
    // A default without German: German shows the English one, untranslated.
    closing: { label: 'Closing', default: { en: 'Only in English' } },
  },
})
</script>
