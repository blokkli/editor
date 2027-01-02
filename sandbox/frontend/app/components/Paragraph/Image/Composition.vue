<template>
  <div v-blokkli-droppable:field_media>
    <img
      v-if="src"
      :src
      :srcset
      :sizes
      :width="file?.width"
      :height="file?.height"
      :alt="media?.image?.alt ?? ''"
      :loading="placement?.eager ? 'eager' : 'lazy'"
      :fetchpriority="placement?.priority ? 'high' : undefined"
      class="block h-full w-full object-cover"
      :style="objectPosition"
    />
  </div>
</template>

<script lang="ts" setup>
import type { ParagraphImageFragment } from '#graphql-operations'
import { useCompositionChild } from '#blokkli/composition/child'

// An image in a composition. The root is its box: the composition's CSS sizes
// it (a grid cell, a height, an aspect ratio), and the image covers it, at the
// media's focal point; a box without a height takes the image's. The
// composition says how wide the box is shown, measured when it was written.
// The site's image styles only scale: where the box is narrower than the
// file, the image covers it wider than the box, so `sizesFor` widens the
// sizes there. The srcset offers the image styles, and the browser picks the
// smallest that's enough.
const props = defineProps<ParagraphImageFragment>()

defineBlokkli({
  bundle: 'image',
  renderFor: [{ parentBundle: 'blokkli_composition' }],
  hydrate: 'never',
  editor: {
    icon: 'bk_mdi_image',
    editTitle: (el) => el.querySelector('img')?.alt,
  },
})

const child = useCompositionChild()
const placement = computed(() => child.value?.placement ?? null)

const derivatives = computed(() =>
  [
    props.sources?.image?.medium,
    props.sources?.image?.large,
    props.sources?.image?.content,
  ].filter(
    (d): d is { urlPath: string; width: number; height: number } =>
      !!d?.urlPath && !!d.width,
  ),
)

const src = computed(() => derivatives.value.at(-1)?.urlPath)

const srcset = computed(() => {
  const seen = new Set<number>()
  return derivatives.value
    .filter((d) => !seen.has(d.width) && seen.add(d.width))
    .map((d) => `${d.urlPath} ${d.width}w`)
    .join(', ')
})

// The largest file: its shape, uncropped.
const file = computed(() => {
  const largest = props.sources?.image?.content
  return largest?.width && largest.height
    ? { width: largest.width, height: largest.height }
    : undefined
})

const sizes = computed(() => {
  if (!placement.value) return undefined
  return file.value
    ? placement.value.sizesFor(file.value.width / file.value.height)
    : placement.value.sizes
})

const objectPosition = computed(() => {
  const point = props.media?.image?.focalPoint
  return point ? { objectPosition: `${point.x}% ${point.y}%` } : undefined
})
</script>
