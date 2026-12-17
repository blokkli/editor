<template>
  <a v-blokkli-droppable:field_link :href="target.href" @click="navigate">
    <span v-blokkli-editable:field_title>{{ label }}</span>
  </a>
</template>

<script lang="ts" setup>
import type { ParagraphLinkFragment } from '#graphql-operations'

// A link in a composition: a single <a>, phrasing content, so it can stand
// inside a sentence or a heading. It has no style of its own: the class on
// this element gives it one, the site's (`button`, `link`) or the
// composition's. The label is
// the paragraph's field, edited inline and translated. As SiteLink does, the
// router follows the site's own pages; other sites, files and Drupal's pages
// load as a whole.
const props = defineProps<ParagraphLinkFragment>()

defineBlokkli({
  bundle: 'link',
  renderFor: [{ parentBundle: 'blokkli_composition' }],
  // Only inside a composition: it loads with it.
  chunkName: 'composition',
  editor: {
    icon: 'bk_mdi_link',
    editTitle: (el) => el.textContent,
  },
})

const { $texts } = useEasyTexts()

const target = computed(() => linkTarget(props.link))

const label = computed(
  () => props.title || target.value.label || $texts('link.label', 'Link'),
)

function navigate(e: MouseEvent) {
  const href = target.value.href
  if (
    !href?.startsWith('/') ||
    isDrupalPath(href) ||
    e.defaultPrevented ||
    e.button !== 0 ||
    e.metaKey ||
    e.ctrlKey ||
    e.shiftKey ||
    e.altKey
  ) {
    return
  }
  e.preventDefault()
  navigateTo(href)
}
</script>
