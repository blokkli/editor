# Fragments

Fragments are reusable content sections that can be placed into a
`<BlokkliField>` using the `allowedFragments` prop. Unlike regular blocks,
fragments don't have a backend entity — they are defined entirely in the
frontend.

A fragment is a Vue component that uses `defineBlokkliFragment()` instead of
`defineBlokkli()`. It inherits the block context (UUID, options, index, etc.)
from its parent fragment block.

## Defining a Fragment

Fragment components are placed in a dedicated directory (e.g.,
`~/components/Blokkli/Fragment/`) and use the `defineBlokkliFragment()`
composable. The directory must be covered by the module's `pattern` option, like
block components. With the Drupal module's default patterns, use e.g.
`~/components/Paragraph/BlokkliFragment/<Name>/index.vue`.

```vue
<template>
  <div class="cta-section">
    <h2>Call to Action</h2>
    <p>Subscribe to our newsletter.</p>
  </div>
</template>

<script lang="ts" setup>
defineBlokkliFragment({
  name: 'cta',
  label: 'CTA',
  description: 'Provides a large CTA section.',
  editor: {
    previewWidth: 1200,
  },
})
</script>
```

## Configuration

### name

**Type:** `string` (required)

The unique name of this fragment. Used to reference it in the `allowedFragments`
prop on `<BlokkliField>`.

### label

**Type:** `string | Record<string, string>` (required)

The human-readable label displayed in the editor. Like an option's label, it can
have
[one text per language](/define-blokkli/options#labels-in-several-languages):

```typescript
label: { en: 'Opening hours', de: 'Öffnungszeiten', fr: 'Horaires' },
```

### description

**Type:** `string | Record<string, string>`

A short description of what the fragment renders, as a string or one text per
language.

### chunkName

**Type:** `string`

The chunk group for code splitting, same as in `defineBlokkli()`.

### hydrate

**Type:** `'never' | 'visible' | 'idle'`

When the fragment's component hydrates on a page that Nuxt renders on the
server, same as in `defineBlokkli()`: see
[Hydration](/define-blokkli/hydration). The `blokkli_fragment` block that
renders it hydrates with the page.

### options

**Type:** [type.BlockDefinitionOptionsInput]

Define options for this fragment. Works the same as block options.

```vue
<script lang="ts" setup>
const { options } = defineBlokkliFragment({
  name: 'hero',
  label: 'Hero',
  options: {
    variant: {
      type: 'radios',
      label: 'Variant',
      default: 'default',
      options: {
        default: 'Default',
        large: 'Large',
      },
    },
  },
})
</script>
```

### globalOptions

**Type:** `GlobalOptionsKey[]`

Reference global options defined in `nuxt.config.ts`, same as in
`defineBlokkli()`.

### texts

**Type:** `Record<string, { default, label?, required? }>`

The fragment's texts that editors change, by key. See
[Texts](#texts-that-editors-change).

### editor

**Type:** [type.BlokkliDefinitionInputEditorBase]

Editor behaviour settings (e.g., `previewWidth`, `icon`). Unlike blocks,
fragments don't pick up an `icon.svg` next to the component: set `editor.icon`.

The argument of `defineBlokkliFragment()` must be a static object literal, as
for `defineBlokkli()`.

## Texts that editors change

A fragment declares its texts with a default each. Editors change a text on the
page, like a block's field, and the backend stores only the changed texts.

```vue
<template>
  <section :aria-label="texts.label.value">
    <h2 v-blokkli-editable="texts.title">{{ texts.title.value }}</h2>
  </section>
</template>

<script lang="ts" setup>
const { texts } = defineBlokkliFragment({
  name: 'today',
  label: 'Today',
  texts: {
    title: {
      label: { en: 'Title', de: 'Titel' },
      default: { en: 'Next collection', de: 'Nächste Abfuhr' },
    },
    label: { default: { en: 'Today', de: 'Heute' } },
  },
})
</script>
```

- **A key** starts with a lowercase letter, followed by at most 63 letters,
  digits or underscores.
- **`default`** is a string, or one per language. A language without one shows
  the first. `''` is a text that editors may leave out: hide its element while
  the text is empty.
- **`label`** is the label in the editor, a string or one per language. Without
  it, the key.
- **`required`**: the text can't be empty. Clearing a text that isn't required
  shows its default again.
- **`markup: true`**: the text is HTML, see [Markup texts](#markup-texts).

`texts.<key>` is a handle with three properties: `name`, the text's field name
in the editor, `value`, the text in the page's language, and `markup`. Mark the
element that shows the text with the handle
(`v-blokkli-editable="texts.title"`), and use `.value` everywhere else. The
value of a plain text is plain text: never pass it to `v-html`.

- **The page's language first:** the text an editor stored in it, else the
  default in it. A translation that lacks a text shows the default in its
  language, never the source's text.
- **Editing replaces the element's content.** Put only the text in it: the
  editor warns in development when the element shows anything else (a date, an
  icon).
- **Edit opens all of a fragment's texts** in an overlay, by label and in the
  order of the definition: also those without an element, such as an attribute's
  or a text hidden while it's empty. A text that isn't stored is empty there,
  with its default as the placeholder. Closing the overlay saves the changed
  texts. A fragment without texts can't be edited.
- **Every text takes part in translation,** also one that shows its default. A
  default translates a default: a translation that shows the default in its
  language is up to date while the source shows its default too. A language that
  the default lacks, or a source text that editors stored, makes it
  untranslated, and auto-translation fills it. A text whose default is the same
  in every language (one string) is translated everywhere. "Edit translation…"
  opens the overlay with the source's texts beside the translation's.
- **The agent reads and changes the texts** like other text fields
  (`get_content_fields`, `update_text_fields`): each with its label, and a text
  that shows its default marked as such.
- **The backend stores the texts in a field of the fragment block,** by default
  `field_blokkli_fragment_texts` (`fragmentTextsField`). The block gets them in
  its `texts` prop, a list of `{ key, value, processed, langcode }`: a text in
  another language than the page's is left out.
- **A key that the code no longer has** keeps its stored texts, so a key that
  comes back gets them again. The page, the editor's scores and checks, and the
  backend's search leave it out; Drupal's own form marks it, and clearing it
  there deletes it.
- **The build checks the texts** and fails on a key the backend can't store, a
  missing default, or more than 200 texts. `texts` must be a literal like the
  rest of the definition.
- **The backend learns the texts from the schema file**
  ([`schemaOptionsPath`](/configuration#schemaoptionspath)): which are markup,
  their labels and defaults. After changing a fragment's texts, deploy the
  regenerated file and clear the backend's caches.

### Markup texts

A text with `markup: true` is HTML in the format of the field of texts. Editors
edit it in the backend's rich text form, and its value is what the backend
filtered from it: render it with `v-html`.

```vue
<template>
  <div v-blokkli-editable="texts.intro" v-html="texts.intro.value" />
</template>

<script lang="ts" setup>
const { texts } = defineBlokkliFragment({
  name: 'banner',
  label: 'Banner',
  texts: {
    intro: {
      markup: true,
      default: { en: '<p>Welcome</p>', de: '<p>Willkommen</p>' },
    },
  },
})
</script>
```

- **The value is never the stored HTML,** only what the backend filtered
  (`processed`): query it in the fragment block's GraphQL fragment. A stored
  text without it shows nothing, and the editor warns in development.
- **The default is the developer's** and is rendered as it is.
- **The field of texts needs a text format** in the backend; without one, the
  editor shows markup texts but can't edit them.

## Using Fragments in a Field

To allow a fragment to be placed in a `<BlokkliField>`, use the
`allowedFragments` prop:

```vue
<template>
  <BlokkliField name="content" :list="blocks" allowed-fragments="cta" />
</template>
```

The default is an empty list: without the prop, editors can't add fragments to
the field.

You can allow multiple fragments:

```vue
<BlokkliField
  name="content"
  :list="blocks"
  :allowed-fragments="['cta', 'hero']"
/>
```

The field must also allow the fragment block bundle (`blokkli_fragment` by
default) in the backend. Fragments that are already in a field keep rendering
even if the prop doesn't list them.

## Fragments that load data

A fragment can load its own data, e.g. the latest news, in an async setup:

```vue
<script lang="ts" setup>
// Before the first await.
defineBlokkliFragment({
  name: 'latest_news',
  label: 'Latest news',
  editor: {
    icon: 'bk_mdi_news',
    previewWidth: 800,
  },
})

const { data } = await useAsyncData('latest-news', () => fetchLatestNews())
</script>
```

- **Call `defineBlokkliFragment()` first, before any `await`.** It registers the
  block with the editor.
- **It works in every mode:** on the server, while editing, and in the preview
  of the add dialog, which renders the real component at `previewWidth` (default
  400). The preview runs the query too; `editor.noPreview` turns it off.
- **Render one root element, always.** While editing, show a placeholder when
  there's no data: the editor needs an element to select and drag.
- **Don't throw on a failed request.** An error in an async setup takes the page
  down with it. Render nothing instead.
- **Make the key depend on everything the data depends on,** e.g. the language
  of the page.

## Return Value

`defineBlokkliFragment()` returns the same context object as `defineBlokkli()`:

- `uuid` — The block UUID
- `index` — Reactive index in the field
- `options` — Reactive computed options
- `parentType` — Parent block bundle if nested
- `fieldListType` — The field list type
- `siblings` — All blocks in the same field
- `rootBlocks` — Root-level blocks
- `provider` — Provider entity context
- `texts` — The handles of the fragment's texts, by key (see
  [Texts](#texts-that-editors-change))

See [Block Context](/define-blokkli/block-context) for details.

## The Fragment Block Bundle

In the backend, a fragment is a block of the bundle set by the
`fragmentBlockBundle` option, which stores the fragment's name. The default is
`blokkli_fragment`, which the Drupal module uses. Only set it if your backend
uses another bundle:

```typescript
export default defineNuxtConfig({
  blokkli: {
    fragmentBlockBundle: 'my_fragment',
  },
})
```

Its field of texts is set by the `fragmentTextsField` option, by default
`field_blokkli_fragment_texts`.

The editor changes only the texts of a fragment block, none of its fields: its
name says which fragment it is, and stays the one it was added as. The Drupal
module refuses a mutation that changes the name.
