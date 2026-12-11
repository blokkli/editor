<template>
  <div v-blokkli-droppable:field_media>
    <img
      v-if="src"
      :src
      :srcset
      :sizes="placement?.sizes"
      :width="dimensions?.width"
      :height="dimensions?.height"
      :alt="media?.image?.alt ?? ''"
      :loading="placement?.priority ? 'eager' : 'lazy'"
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
// media's focal point. The image carries the ratio of the crop the composition
// asked for (`:image-style`), so a box without a height shows that ratio, its
// space reserved before the image loads. The composition says how wide it's
// shown (`sizes`); the srcset offers the site's image styles, and the browser
// picks the smallest that's enough.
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

// The crop's ratio if the composition chose one, else the image's own.
const dimensions = computed(() => {
  const largest = props.sources?.image?.content
  const ratio = placement.value?.ratio
  if (ratio) {
    const width = largest?.width ?? placement.value?.maxWidth ?? 1200
    return { width, height: Math.round(width / ratio) }
  }
  return largest?.width && largest.height
    ? { width: largest.width, height: largest.height }
    : undefined
})

const objectPosition = computed(() => {
  const point = props.media?.image?.focalPoint
  return point ? { objectPosition: `${point.x}% ${point.y}%` } : undefined
})
</script>
