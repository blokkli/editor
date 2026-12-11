# Texts of compositions and fragments

Editors and translators edit the texts of compositions and fragments like any
other text field: inline on the canvas, in the block's overlay, in the translate
workbench, and through the agent's text tools. The texts live in a translatable
key-value field on the paragraph; the structure (a composition's signed output,
a fragment's code) only refers to them by key.

Decided with the user on 2026-12-09 and 2026-12-10. Nothing is built yet. It
replaces "Plain text in the markup, not translatable for now" in `README.md` for
the texts, and the hard-coded texts of fragments.

## Decisions

### Storage

- **A key-value field type of `paragraphs_blokkli`.** Items `{ key, value }`, a
  translatable field on `composition` and `blokkli_fragment` (`field_texts` in
  the sandbox). The paragraph types become translatable; their other fields stay
  untranslatable, and `behavior_settings` (the composition's structure) isn't
  translatable anyway. Drupal's own forms, search and translation features see
  the texts (the user: that's a reason for it). Not chosen: contrib
  `key_value_field` (its description and widget don't help, a dependency of a
  drupal.org module costs every site); a JSON map per language in a field or in
  the behavior settings; child paragraphs again (`<Title>`, `<Text>`).

### Plain and markup

- **The structure decides.** Attributes and props are plain. An element's
  content is plain, or one markup text that fills its container. Not chosen:
  plain only; markup for every element's content; a format per item, as
  `text_long` does.
- **Markup texts are block content in one of the site's formats.** A field
  setting names an existing format (`basic_html` in the sandbox). A markup text
  fills a container (`div`, `li`, `blockquote`, `td`, …) with its own `<p>`s and
  lists, like a text paragraph, and is edited with CKEditor like one. Headings,
  a `<p>` used as structure, labels, attributes and props stay plain.
  - `<a>` is fine where the format allows it. The format's filter decides which
    markup and URLs render; the agent could link anywhere through a text or link
    paragraph anyway (the user, 2026-12-09).
  - The field type needs an entity_usage tracker plugin: `HtmlLink` only tracks
    `text`, `text_long` and `text_with_summary`.
  - Not chosen: an inline-only format each project creates (emphasis in headings
    and labels, which none of the seeded compositions has); both formats.

### Translations

- **Delete when writing, fall back when reading.** A key removed from the
  structure is deleted from every language in the same save. A key missing in a
  language isn't copied: the GraphQL resolver falls back to the source
  language's text. Neither the page, Drupal's form nor search sees a text that
  doesn't belong to the structure, or a copy posing as a translation. Not
  chosen: only the fallback, with removed keys dropped the next time a language
  is written; syncing the key set into every translation on write.
- **Fragments: the visitor's language first.** A language shows its stored text,
  else the code default in that language. Changing the source text marks the
  other languages outdated (`content_translation_outdated`, per paragraph and
  language), as Drupal does for an existing translation. Unchanged instances
  keep following the code. The translate workbench counts a code default in the
  target language as a translation (it differs from the source). Not chosen: the
  source's stored text before the own language's code default; copying the
  defaults into the field when a fragment is placed.

### Addressing

- **Each text is a field to the editor, named `<field>:<key>`**
  (`field_texts:title`). Drupal's field names are `[a-z0-9_]`, so the `:` can't
  collide.
  - Drupal emits one `textFieldValue` per key (`TextFieldValues` producer), and
    its mutations accept the name: `updateFieldValue`,
    `updateFieldValueBatched`, the translation imports,
    `markTranslationUpToDate`.
  - `editableFieldConfig.forName()` resolves the name to the field's config,
    with the key's own label and type (`plain`, or `frame` for markup).
  - Listing a block's fields (`forEntityTypeAndBundle`: `fieldValue.ts`'s
    fallback, the agent's page structure, `get_content_fields`, the tools'
    helpers) gets a per-block hook that adds the block's keys: from the
    composition's structure, or from the fragment's definition.
  - Everything that handles text fields then handles these texts: double click,
    the translate workbench, auto-translation, the agent's text tools, diffs,
    history.
  - Not chosen: a key next to the field name in every contract
    (`{ uuid, fieldName, key? }`); a texts feature of its own, with its own
    editor, translations and agent tool.

### Fragments: declared in the definition, used through handles

A developer writes fragments, so the form is the one that's easiest to reason
about (the user, 2026-12-09: fragments and compositions are two use cases with
two authors, and may differ).

```vue
<template>
  <section :aria-label="texts.label.value">
    <h2 v-blokkli-editable="texts.title">{{ heading }}</h2>
    <div v-blokkli-editable="texts.intro" v-html="texts.intro.value" />
  </section>
</template>

<script setup lang="ts">
const { texts } = defineBlokkliFragment({
  name: 'today',
  texts: {
    label: { default: { en: 'Today', de: 'Heute', fr: "Aujourd'hui" } },
    title: {
      label: { en: 'Title', de: 'Titel', fr: 'Titre' },
      default: {
        en: 'Open today',
        de: 'Heute geöffnet',
        fr: "Ouvert aujourd'hui",
      },
    },
    intro: {
      markup: true,
      default: { en: '<p>…</p>', de: '<p>…</p>', fr: '<p>…</p>' },
    },
  },
})
const heading = computed(() => `${texts.title.value} · 10 Dec`)
</script>
```

- **The key is written once, in the definition.** Each text has its defaults per
  language, optionally `markup: true` and a `label` (else the key). The build
  reads the definition statically, so the editor, the translate workbench and
  the agent know every key, type, label and default before anything is stored.
- **`texts.<key>` is a handle `{ name, value }`** (the user, 2026-12-10). `name`
  is the editor's field name (`field_texts:title`; the developer never writes
  the field's name). `value` is a getter for the current text: the stored one in
  the language, else the default. Typed from the definition, so `texts.titel`
  fails in the script and the template.
  - The handle goes to the directive, `.value` everywhere else: templates,
    computeds, attributes, props.
  - The handle is a stable object: `const { title } = texts` keeps working;
    `const t = texts.title.value` in setup is a snapshot, like a destructured
    prop.
  - A component that receives the handle (not `.value`) can mark its own
    element, so a label rendered by a child component stays on the canvas.
  - Markup: `v-html` of `.value`, Drupal's filtered HTML for a stored text, the
    developer's HTML for a default.
  - SSR: the values come from the paragraph's props and the definition, the same
    on the server and the client; nothing renders through the directive.
  - A forgotten `.value` in a mustache prints the object as JSON: mustaches
    aren't type-checked, but it shows on the page.
- **The existing `v-blokkli-editable`** marks the element (the user,
  2026-12-10). It already takes an object with a `name`
  (`binding.value?.name || binding.arg`,
  `runtime/plugins/blokkliDirectives.ts`). blökkli declares its directives in
  Vue's `GlobalDirectives`, so the value is type-checked (it isn't today).
- **Data path:** the fragment paragraph's props already reach
  `<BlokkliFragment>` (`BlokkliItem.vue` reads `name` from them); a site adds
  the texts to its GraphQL fragment of `blokkli_fragment`. The language for the
  defaults is `BlokkliProvider`'s `language`; without it, the first default. A
  fragment rendered standalone (no context) shows its defaults.
- Not chosen:
  - the key on the directive (`v-blokkli-editable:title`, the key twice);
  - texts as props, like a block's fields;
  - an option type (options are configuration, stored untranslatable);
  - a directive with the defaults inline (no attributes, props or computeds);
  - a `<BlokkliText>` component;
  - a `$blokkliText()` call, with a build transform marking its element, or with
    a directive (computeds lose inline editing, or the key twice);
  - the editor finding the element by its text;
  - a ref with a name (a top-level destructure gets unwrapped in the template,
    and the directive silently gets a string); a string-like object with its own
    `toString()` (props typed `string` reject it);
  - a new `v-blokkli-text` directive.

### Compositions: references in the source, texts beside it

The agent writes compositions, so the form may be more explicit.

```vue
<h2 class="title">{{ texts.title }}</h2>
<Range :label="texts.year" min="1930" max="2025" step="5" value="1930">
<div class="intro" v-html="texts.intro" />
```

- **The source refers, the field holds the words** (the user, 2026-12-10). Plain
  content is `{{ texts.<key> }}`, a markup container `v-html`, an attribute or a
  component's text prop a binding. Keys are identifiers the agent picks
  (`note1930`); they read well in the field list and the workbench.
- **A reference is its element's whole content:** the renderer marks the element
  for inline editing. `<p>Rund {{ texts.people }} Einwohner</p>` is an error.
- **Literal text is an error** naming each one: a text node, or a literal value
  in a text attribute (`aria-label`, `alt`, `title`) or a component's text prop.
  The composition components' definitions mark their text props. Not chosen:
  turning literal text into references with generated keys (`t1`).
- **The tools:**
  - `get_composition` returns `{ source, texts }`, the texts in the current
    language;
  - `create_composition` and `update_composition` take both; `edit_composition`
    takes `old_string`/`new_string` and `texts` for new keys;
  - a reference without a text, or a text no reference uses, is an error;
  - a removed key that has translations: a warning in the tool's result (they go
    in the same save);
  - wording alone changes through `update_text_fields` on `field_texts:<key>`,
    like any field: diff approval, history, outdated flags, auto-translation;
  - the composition tools stay editing-mode only: the structure is shared by
    every language.
- **The stored source and the signed output hold references only.** A wording
  change doesn't recompile or re-sign.
- **The components with visible text props** (Tab's trigger, Choice's options)
  receive a handle and mark their element; `aria-label` props stay off the
  canvas.
- Not chosen: the values written back into the source on read, as the placed
  paragraphs' values are (two ways to change wording, a special case in
  translating mode, a key syntax of our own); keys hidden, matched by position
  (a moved or split paragraph loses or swaps its translations);
  `$blokkliText('title')` as the syntax; values inline as a call's argument
  (HTML inside JS strings).

### Editing

- **On the canvas:** a plain text opens the plain-text overlay, a markup text
  Drupal's frame. The frame needs a form for one key of the field (CKEditor with
  the field's format), next to `EditParagraphRichTextFieldForm`.
- **The block's overlay lists its texts** (the user, 2026-12-10). Edit on a
  composition opens the overlay it opens today (the complex option's
  `NestedEditorOverlay`), which now holds a form with every text of the block
  and its label, on the canvas or not: an input per plain text; a markup text
  shows its content, with a button that opens the frame. It reaches what has no
  element: attributes, texts shown only in some state (an empty message, "Show
  less", a closed dialog), props of other components.
  - Closing saves the changed texts in one `updateFieldValueBatched`, and not
    the option: the complex option overlay sends `updateOptions` on every close
    today, changed or not.
  - Fragments with texts: Edit opens the same overlay with the same form (today
    "This fragment cannot be edited.").
  - In translating mode the overlay edits the current language and shows only
    the texts. The translate workbench lists every text already, through the
    `<field>:<key>` names.
  - Not chosen: a texts dialog with an item action of its own; the editable
    overlay anchored to the block, from the selection's commands (only in the
    command palette, the hidden texts unseen); Drupal's paragraph form (it knows
    no defaults, labels or types per key); the options controls (compact, and
    saved on deselect).
- **The source stays, read-only and collapsed under the texts** (the user,
  2026-12-10), for who may write compositions. The signature notices and
  "Compile again" stay; "Compile again" saves at once, as an interaction of its
  own. Not chosen: removing the source view.

### Permissions

- **Like any field** (the user, 2026-12-10). Who may edit the composition or
  fragment paragraph, and has access to its `field_texts`, edits its texts;
  translators in translating mode. `canEditFieldValue` and Drupal's mutations
  already check both; a site restricts texts with field access (the whole field,
  all keys). The structure keeps "write compositions". Not chosen: "write
  compositions" for the texts too (no typo fixes, no translators); a permission
  of its own.

## Details for the implementation

Not discussed with the user yet; they follow from the decisions.

- **The fallback is per field.** Compositions fall back to the source language's
  text. Fragments don't: their fallback is the code default, which only the
  frontend knows. A field setting, or the item's language in the response.
- **Drupal doesn't read the signed structure** (README, "Plain text in the
  markup"), so it knows neither the keys nor which are markup:
  - the composition tools' write sends the key set, and Drupal deletes the other
    keys in every language;
  - every item comes with its filtered value next to the raw one, and the
    renderer uses the filtered one for `v-html` references;
  - `textFieldValues` lists the stored keys; the per-block hook adds a
    fragment's keys that were never stored, with their defaults.
- **Seed content:** the `.composition` files hold references, and the texts per
  language come with the node's YAML (or beside the file). The seeded
  compositions are rewritten and baked again; nothing outside the sandbox stores
  compositions yet.
- **Labels:** a fragment's text has its definition's `label`, else the key. A
  composition's text has its key.
- **Search and entity usage:** the field is indexed like any other, which ends
  "Drupal doesn't index them" from "Plain text in the markup"; links in markup
  texts count through the tracker plugin.
