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
  a computed `{ key, placement }`. `placement` says how wide the image is shown:
  from its box as the editor measured it when the agent wrote the composition,
  in the frame around it (`frame` in `tokens.ts`, [styling.md](styling.md)). A
  composition without a measurement (compiled by the CLI, or inside another
  paragraph) gets the frame's width, and its images load lazily.
  - `sources`: a crop each, the widest windows first: `media` (none on the
    last), `sizes`, `ratio` (width over height of the crop; none where the box
    takes the image's height), and `minWidth` and `maxWidth`, the narrowest and
    widest it's shown at.
  - `sizes`: every window width, for an `<img>` without crops.
    `sizesFor(fileRatio)`: the same for an uncropped file of that shape. Where
    the box is narrower than the file, `object-fit: cover` shows the file wider
    than the box, so it loads wider.
  - `eager`, `priority`: the image is in the first screen of a composition at
    the top of the page (`:at-top`, [setup.md](setup.md)). It loads with the
    page; the largest gets `fetchpriority="high"`.

  The agent's guide promises the agent: its CSS sizes the root (a grid cell, a
  height, an `aspect-ratio`), the image covers it, cropped around the media's
  focal point, and a box without a height takes the image's. The component keeps
  that promise:
  - the `<img>` fills its root:
    `display: block; width: 100%; height: 100%; object-fit: cover`. As utility
    classes, or in a cascade layer (`@layer components`), so the composition's
    CSS outweighs them: the agent sets `contain` for a logo;
  - `object-position` at the focal point, where the site's media have one (or
    the image service crops around it);
  - `width` and `height` of the file (on a `<source>`, of its crop), so its
    space is reserved before it loads.

  **The site's image styles** (fixed widths, Drupal's derivatives, which only
  scale): an `<img>` with every derivative in `srcset`, and `sizesFor()` with
  the file's shape, since the file isn't cropped.

  ```vue
  <template>
    <div>
      <img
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

  const props = defineProps<ParagraphImageFragment>()

  const child = useCompositionChild()
  const placement = computed(() => child.value?.placement ?? null)

  // The file's own shape: it isn't cropped.
  const file = computed(() => {
    const image = props.media?.image
    return image?.width && image.height
      ? { width: image.width, height: image.height }
      : undefined
  })

  // The derivatives the image's fragment has: { url, width }[].
  const srcset = computed(() =>
    derivatives.value.map((d) => `${d.url} ${d.width}w`).join(', '),
  )
  const src = computed(() => derivatives.value.at(-1)?.url)
  const sizes = computed(() =>
    file.value
      ? placement.value?.sizesFor(file.value.width / file.value.height)
      : placement.value?.sizes,
  )

  const objectPosition = computed(() => {
    const point = props.media?.image?.focalPoint
    return point ? { objectPosition: `${point.x}% ${point.y}%` } : undefined
  })
  </script>
  ```

  **An image service** that crops and scales to any width: a `<picture>` with a
  `<source>` per `placement.sources`, each with URLs from its `minWidth` to its
  `maxWidth` at 1× and 2×, cropped at its `ratio`; the `<img>` inside takes the
  last. `imageUrl(width, height?)` builds one URL; with Rokka, `buildRokkaUrl()`
  of `@rokka-io/nuxt`, with a stack that crops when there's a height.

  ```vue
  <template>
    <picture v-if="placement">
      <source
        v-for="source in placement.sources.slice(0, -1)"
        :key="source.media"
        :media="source.media"
        :sizes="source.sizes"
        :srcset="srcsetOf(source)"
      />
      <img
        :src="imageUrl(last.maxWidth)"
        :srcset="srcsetOf(last)"
        :sizes="last.sizes"
        :alt="media?.image?.alt ?? ''"
        :loading="placement.eager ? 'eager' : 'lazy'"
        :fetchpriority="placement.priority ? 'high' : undefined"
        class="block h-full w-full object-cover"
      />
    </picture>
  </template>

  <script lang="ts" setup>
  type Source = { minWidth: number; maxWidth: number; ratio?: number }

  const last = computed(() => placement.value!.sources.at(-1)!)

  // Widths every 160 px from the narrowest to the widest, at 1× and 2×.
  function srcsetOf(source: Source): string {
    const widths: number[] = []
    for (let w = source.minWidth; w < source.maxWidth; w += 160) widths.push(w)
    widths.push(source.maxWidth)
    return widths
      .flatMap((width) =>
        [1, 2].map((density) => {
          const w = Math.round(width * density)
          const h = source.ratio ? Math.round(w / source.ratio) : undefined
          return `${imageUrl(w, h)} ${w}w`
        }),
      )
      .join(', ')
  }
  </script>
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
The agent's write reports no images that "weren't measured".
