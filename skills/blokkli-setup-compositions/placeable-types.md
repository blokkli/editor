# Making a paragraph type placeable

A composition places real paragraphs of the project's types: an image, a link, a
video. The agent writes one as a tag (`<ParagraphImage key="hero" media="42">`);
Drupal stores it in `field_blokkli_composition_parts`; editors edit it in place
like any paragraph.

## Which types fit

The agent sets a placed paragraph's **reference and link fields** as attributes
and **one text field**, the one its component edits, as what's between the tags.
The attribute is the field's name without `field_`, with `-` for `_`
(`field_media` → `media`, `field_link_items` → `link-items`). A reference takes
the entity's ID (`media="42"`), a link a link URI (`entity:node/12`,
`https://…`). Types whose content is that fit: an image, a link, a video, a
teaser of a page. The agent never fills a type's other fields.

## Three places, in step

| Where   | What                                                                                                                                              |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Drupal  | `field_blokkli_composition_parts` allows the type. `drush cex`.                                                                                   |
| GraphQL | The composition's fragment spreads the type's fragment in `props`.                                                                                |
| Nuxt    | A component for the type with `renderFor: [{ parentBundle: 'blokkli_composition' }]`, e.g. `Link/Composition.vue` next to the type's `index.vue`. |

Without the Nuxt component the compiler refuses the agent's tag; without the
fragment the paragraph renders empty.

```vue [components/Paragraph/Link/Composition.vue]
<template>
  <a :href="link?.url?.path">
    <span v-blokkli-editable:field_title>{{ title }}</span>
  </a>
</template>

<script lang="ts" setup>
import type { ParagraphLinkFragment } from '#graphql-operations'

defineProps<ParagraphLinkFragment>()

defineBlokkli({
  bundle: 'link',
  renderFor: [{ parentBundle: 'blokkli_composition' }],
  chunkName: 'composition',
})
</script>
```

## The component's rules

- **One root element, no look of its own.** The composition's class, id and key
  arrive on the root; the agent's CSS styles it. The agent's guide shows the
  component's elements and static classes, so keep both plain. The one look an
  image has: it fills its root (below).
- **A root that is a component** (`<NuxtLink>`, the site's link component, such
  as `VuepalLink`): reuse it, and name the element it renders with
  `rootTag: 'a'` in `defineBlokkli()`. Without it, the build warns, the compiler
  can't keep the paragraph out of triggers, and the guide doesn't name the root.
- **The tag** is `Paragraph` plus the type in PascalCase: `call_to_action` →
  `<ParagraphCallToAction>`.
- **Its text** is the one field it marks with `v-blokkli-editable`: what the
  agent writes between the tags. Without one, the tag is self-closing; with more
  than one, the build warns and it takes no text.
- **A root `<a>` or `<button>`** keeps the type out of triggers (a tab's, a
  dialog's), which render inside a `<button>`: intended, since a link inside a
  button is invalid HTML.
- **Images:** `useCompositionChild()` from `#blokkli/composition/child` returns
  a computed `{ key, placement }`. `placement` has `sizes` for the `<img>`,
  `widths` per window width, `maxWidth`, the crop's `ratio`, and `priority` for
  an image above the fold. It's null when the agent wrote no `:image-style`: the
  image is then as wide as the composition, so the component loads the site's
  full-width image style (what a full-width image paragraph loads).

  The agent's guide promises the agent: its CSS sizes the root (a grid cell, a
  height, an `aspect-ratio`), the image covers it, cropped around the media's
  focal point, and in a box without a height the image shows the crop's ratio.
  The component keeps that promise:
  - the `<img>` fills its root:
    `display: block; width: 100%; height: 100%; object-fit: cover`. As utility
    classes, or in a cascade layer (`@layer components`), so the composition's
    CSS outweighs them: the agent sets `contain` for a logo;
  - `object-position` at the focal point, where the site's media have one (or
    the image service crops around it);
  - `width` and `height` from `placement.ratio`, so a box without a height shows
    the crop's ratio and its space is reserved before the image loads.

  ```vue
  <template>
    <div>
      <img
        :src
        :srcset
        :sizes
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

  const props = defineProps<ParagraphImageFragment>()

  const child = useCompositionChild()
  const placement = computed(() => child.value?.placement ?? null)

  // The crop's ratio if the agent chose one, else the image's own.
  const dimensions = computed(() => {
    const image = props.media?.image
    if (!image?.width || !image.height) return undefined
    const ratio = placement.value?.ratio
    return ratio
      ? { width: image.width, height: Math.round(image.width / ratio) }
      : { width: image.width, height: image.height }
  })

  const objectPosition = computed(() => {
    const point = props.media?.image?.focalPoint
    return point ? { objectPosition: `${point.x}% ${point.y}%` } : undefined
  })

  // src, srcset and sizes: below.
  </script>
  ```

  The sizes come from the agent's widths and the `width` in `tokens.ts`
  ([styling.md](styling.md)).

  `src`, `srcset` and `sizes`, in one of two ways. **The site's image styles**
  (fixed widths, Drupal's derivatives): every derivative with its width, and the
  browser picks with `sizes`.

  ```ts
  // The derivatives the image's fragment has: { url, width }[].
  const srcset = computed(() =>
    derivatives.value.map((d) => `${d.url} ${d.width}w`).join(', '),
  )
  const src = computed(() => derivatives.value.at(-1)?.url)
  // Without a placement: the full-width image style's sizes.
  const sizes = computed(() => placement.value?.sizes ?? FULL_WIDTH_SIZES)
  ```

  **An image service** that scales to any width: a URL per width the image is
  shown at and per density, cropped to `ratio` when there is one. With Rokka,
  `imageUrl` is `buildRokkaUrl()` of `@rokka-io/nuxt`, with a stack that crops
  when there's a height.

  ```ts
  // Without a placement: the full-width image style's widths and sizes.
  const widths = computed(() => placement.value?.widths ?? FULL_WIDTH_WIDTHS)
  const sizes = computed(() => placement.value?.sizes ?? FULL_WIDTH_SIZES)

  function url(width: number, density: number) {
    const ratio = placement.value?.ratio
    const height = ratio ? Math.round(width / ratio) : undefined
    return imageUrl(width * density, height && height * density)
  }

  const srcset = computed(() =>
    [...new Set(widths.value.map((w) => w.width))]
      .flatMap((width) => [1, 2].map((d) => `${url(width, d)} ${width * d}w`))
      .join(', '),
  )
  const src = computed(() =>
    url(Math.max(...widths.value.map((w) => w.width)), 1),
  )
  ```

## Removing a type later

A type that's no longer placeable (its component for compositions removed, or
its `renderFor` changed) is dropped from every stored composition when the page
renders, without a notice. Have the agent rewrite the compositions that place it
first: their sources are in Drupal's database
(`SELECT DISTINCT id FROM paragraphs_item_field_data WHERE type = 'blokkli_composition' AND behavior_settings LIKE '%<ParagraphVideo%'`).

**Done when** a source with the type's tag compiles (SKILL.md, "The check"), and
in the editor a composition the agent builds with it shows the paragraph, whose
text edits inline. An image, placed in a box with a height, covers it, cropped
around its focal point; in a box without a height, it shows the crop's ratio.
