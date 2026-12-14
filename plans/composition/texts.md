# Texts of compositions and fragments

Editors and translators edit the texts of compositions and fragments like any
other text field: inline on the canvas, in the block's overlay, in the translate
workbench, and through the agent's text tools. The texts live in a translatable
key-value field on the paragraph; the structure (a composition's signed output,
a fragment's code) only refers to them by key.

Decided with the user on 2026-12-09 and 2026-12-10, reviewed against the code on
2026-12-11 (three reviews: Drupal, editor and agent, compositions and security).
Phases 1 to 3 are built (2026-12-11); "Implementation" says how each turned out.
It replaces "Plain text in the markup, not translatable for now" in `README.md`
for the texts, and the hard-coded texts of fragments. The review's questions
were decided with the user the same day.

## Decisions

### Storage

- **A key-value field type of `paragraphs_blokkli`.** Items `{ key, value }`, a
  translatable field on `blokkli_composition`
  (`field_blokkli_composition_texts`, shipped by
  `paragraphs_blokkli_composition`) and `blokkli_fragment`. The paragraph types
  become translatable; their other fields stay untranslatable, and
  `behavior_settings` (the composition's structure) isn't translatable anyway.
  Drupal's own forms, search and translation features see the texts (the user:
  that's a reason for it). Not chosen: contrib `key_value_field` (its
  description and widget don't help, a dependency of a drupal.org module costs
  every site); a JSON map per language in a field or in the behavior settings;
  child paragraphs again (`<Title>`, `<Text>`).

### Plain and markup

- **The structure decides.** Attributes and props are plain. An element's
  content is plain, or one markup text that fills its container. Not chosen:
  plain only; markup for every element's content; a format per item, as
  `text_long` does.
- **Markup texts are block content in one of the site's formats.** A field
  setting names an existing format (`basic_html` in the sandbox); it's empty by
  default, and a field without one takes no markup texts (the user, 2026-12-11).
  A markup text fills a container with its own `<p>`s and lists, like a text
  paragraph, and is edited with CKEditor like one. Headings, a `<p>` used as
  structure, labels, attributes and props stay plain.
  - `<a>` is fine where the format allows it. The format's filter decides which
    markup and URLs render; the agent could link anywhere through a text or link
    paragraph anyway (the user, 2026-12-09).
  - The format is the only barrier against markup that runs (see "Security").
  - Not chosen: an inline-only format each project creates (emphasis in headings
    and labels, which none of the seeded compositions has); both formats.

### Translations

- **Delete when writing, fall back when reading.** A key removed from the
  structure is deleted from every language in the same save. A key added to the
  structure after a translation exists isn't copied into it: the GraphQL
  resolver falls back to the source language's text. Not chosen: only the
  fallback, with removed keys dropped the next time a language is written;
  syncing the key set into every translation on write.
- **A new translation copies every stored key** (the user, 2026-12-11), as
  Drupal does for every field: the module's paths
  (`addTranslation($langcode, $paragraph->toArray())`, e.g.
  `UpdateFieldValueTrait.php:55`) and Paragraphs' widget
  (`ParagraphsWidget.php:499`) stay as they are. A copy equals the source, so
  the translate workbench counts it as untranslated (`isMissingTranslation`). A
  copy that goes stale after a later change in the source looks translated; only
  the outdated flag shows it, as for every field. Not chosen: dropping the
  copies in `hook_paragraph_translation_create` (unlike Drupal and every other
  field; a fragment's default in the target language may translate an older
  text, yet counts as translated).
- **Outdated per text, from a hash of the source** (the user, 2026-12-11). Each
  translated item stores a hash of the source text it translates. The field's
  presave sets it whenever a translation's value changes, so every path sets it:
  the mutations, Drupal's forms, the import, the seeder. A copy gets the
  source's own hash. A text is outdated when its hash differs from the current
  source text's hash: nothing to clear by hand, and a stale copy shows.
  - `textFieldValue` gets `isOutdated`; the translate workbench marks and
    preselects per text, and "Only outdated" filters per text
    (`TranslateDialog/index.vue:287-314, 494-498` select per block today).
  - "Mark as up to date" (`clear_outdated_translation`) refreshes the hashes of
    the paragraph's texts in that language.
  - The paragraph's flag (`content_translation_outdated`) stays for Drupal's UI
    and the block's marker: set on a change in the source as today
    (`ParagraphMutationContext.php:371-390`), cleared only when none of its
    texts is outdated (`BulkTranslateFieldValues.php:115` clears it on any write
    today).
  - Not chosen: per paragraph, as every other field (with 30 texts, one change
    preselects all 30, and auto-translation would overwrite the others); per
    text by comparing revisions (revisions are per paragraph, every read would
    walk them).
- **Empty means missing** (the user, 2026-12-11). An item with an empty value is
  no item (the field's `isEmpty()`; `FieldItemList::preSave` drops empty items),
  so saving `''` deletes it:
  - a fragment's text goes back to its code default;
  - a composition's translation falls back to the source;
  - a composition's text in the source language can't be cleared: the agent
    removes the reference instead.
  - The overlay shows what appears instead as the input's placeholder, so
    clearing the input is the reset; no delete API. A fragment's text that
    editors may remove has the default `''`, and the component hides it when
    empty. A component's required props refuse `''`. A fragment's texts have no
    `required` (removed on 2026-12-14, see 6.6): each has a default, so clearing
    one never leaves it empty.
  - Not chosen: blank as a value of its own, with a reset action and a delete
    path (two empty states, a new API, and adapters omit empty fields,
    `fieldValue.ts:310-315`).
- **Fragments: the visitor's language first.** A language shows its stored text
  (a copy included), else the code default in that language. Changing the source
  text marks the other languages outdated (`content_translation_outdated`, per
  paragraph and language), as Drupal does for an existing translation. Unchanged
  instances keep following the code. Not chosen: the source's stored text before
  the own language's code default; copying the defaults into the field when a
  fragment is placed.
  - Only texts an editor changed are stored, so only those are copied: until
    translated, they show the source language, as a text paragraph does, and the
    workbench lists them as untranslated. Texts nobody edited keep their code
    default.
  - **In the translate workbench and auto-translation, every key takes part, and
    a default translates a default** (the user, 2026-12-11). The per-block hook
    lists all of the definition's keys with their effective texts (stored, else
    the default); today both list only stored texts
    (`loadTextFieldValuesForLanguage`). A target counts as translated when it's
    stored, or when the source and the target are both defaults; a language
    missing from the defaults counts as untranslated. Outdated comes from the
    hash: for a translation written while the source is a default, Drupal hashes
    the default from the schema file. Auto-translation fills only untranslated
    and outdated texts and never replaces a default that counts as translated,
    so untouched fragments keep following the code. Not chosen: only stored
    texts, as today (a stale default after an edit and a missing language go
    unnoticed); every key like any field (every text untranslated everywhere,
    and auto-translation would overwrite the developer's translations).
  - A paragraph without a translation in the visitor's language is served in the
    source language, so every item carries its language: a fragment ignores
    items of another language and shows its code default.

### Addressing

- **Each text is a field to the editor, named `<field>:<key>`**
  (`field_texts:title`). Drupal's field names are `[a-z0-9_]`, so the `:` can't
  collide.
  - Drupal emits one `textFieldValue` per key (`TextFieldValues` producer), and
    its mutations accept the name: `updateFieldValue`,
    `updateFieldValueBatched`, the translation imports.
    `markTranslationUpToDate` takes uuids and a language, no field: outdated
    texts are tracked per text (see "Translations").
  - Everything that handles text fields then handles these texts: double click,
    the translate workbench, auto-translation, the agent's text tools, diffs,
    history. Already fine with the name (reviewed): the directive's name and
    dataset, the registry, hover, the translation keys, the CSV and PO formats,
    the agent's Zod schemas (`z.string()`), the history labels.
  - Not chosen: a key next to the field name in every contract
    (`{ uuid, fieldName, key? }`); a texts feature of its own, with its own
    editor, translations and agent tool.
- **Keys:** `^[a-z][a-zA-Z0-9_]{0,63}$`, one pattern in the compiler, the build,
  the renderer and Drupal. No `.` (a property path, `field_link.title`) and no
  `:`.
- **Lookups are per block, not per bundle.** `editableFieldConfig.forName()`
  takes entity type, bundle and name (`types.ts:149`), but every fragment shares
  the bundle `blokkli_fragment` and each composition has keys of its own. A
  key's config (label, `plain` or `frame`) comes from a lookup by the block's
  uuid and the name: the fragment's definition, or the composition's structure.
  It rejects a key the block doesn't have. Listing a block's fields
  (`forEntityTypeAndBundle`: `fieldValue.ts`'s fallback, the agent's page
  structure, `get_content_fields`, the tools' helpers) adds the block's keys the
  same way.
- **The bare field is hidden and refused as a text.** `field_texts` itself is in
  no list of editable fields, and a write of it as one text fails on both sides:
  the trait would write item 0, some other key. Whole-field writes (pastes, the
  import, duplicates) still write it as a list.
- **One helper splits the name,** used wherever a field name is a key: the
  read-only set (`canEditFieldValue`), the lookups, and `addBehaviour`. The
  fields of texts come from `getTextsFieldConfig()` with the bare name, so the
  Drupal adapter's `withReadOnly` marks them like any field. Without the helper,
  a read-only `field_texts` would still let `field_texts:title` be edited in the
  editor (Drupal refuses the write).

### Fragments: declared in the definition, used through handles

A developer writes fragments, so the form is the one that's easiest to reason
about (the user, 2026-12-09: fragments and compositions are two use cases with
two authors, and may differ).

```vue
<template>
  <section :aria-label="texts.label.value">
    <h2 v-blokkli-editable="texts.title">{{ texts.title.value }}</h2>
    <p class="date">{{ date }}</p>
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
</script>
```

- **The key is written once, in the definition.** Each text has its defaults per
  language, optionally `markup: true` and a `label` (else the key). The build
  reads the definition statically, so the editor, the translate workbench and
  the agent know every key, type, label and default before anything is stored.
  The values are literals: no `$texts()`, variables or imports (the definitions
  are evaluated without scope, `Blocks.ts:271`). Keys follow the key pattern,
  and `__proto__` and its kind are refused.
- **`texts.<key>` is a handle `{ name, value }`** (the user, 2026-12-10). `name`
  is the editor's field name (`field_texts:title`; the developer never writes
  the field's name). `value` is a getter for the current text: the stored one in
  the language, else the default. Typed from the definition, so `texts.titel`
  fails in the script and the template.
  - The handle goes to the directive, `.value` everywhere else: templates,
    computeds, text attributes, props.
  - The handle is a stable object: `const { title } = texts` keeps working;
    `const t = texts.title.value` in setup is a snapshot, like a destructured
    prop.
  - A component that receives the handle (not `.value`) can mark its own
    element, so a label rendered by a child component stays on the canvas.
  - SSR: the values come from the paragraph's props and the defaults, the same
    on the server and the client; nothing renders through the directive.
  - A forgotten `.value` in a mustache prints the object as JSON: mustaches
    aren't type-checked, but it shows on the page.
- **A marked element shows exactly its text,** as in compositions. The
  plain-text overlay starts from the stored value (or the default), and while
  typing it writes into the element's `textContent`
  (`useEditableFieldOverride.ts:268-271`): anything else in the element, a date
  or an icon, disappears while editing. Decorations go next to the element. In
  dev, the directive warns when the element's text isn't the value.
- **Markup handles give Drupal's filtered value only.** A markup key's `.value`
  is the item's filtered HTML, or the developer's default; without a filtered
  value it's empty, never the raw one. A plain key's `.value` is the raw text:
  for mustaches, text attributes and props, never for `v-html`, URL or style
  attributes (the docs say so; `vue/no-v-html` flags `v-html`).
- **The existing `v-blokkli-editable`** marks the element (the user,
  2026-12-10). It already takes an object with a `name`
  (`binding.value?.name || binding.arg`,
  `runtime/plugins/blokkliDirectives.ts`). blökkli declares its directives in
  Vue's `GlobalDirectives`, so the value is type-checked (it isn't today). One
  handle marks one element: the registry holds one element per field and block
  (`directive.ts:358-396`), and unmounting either of two would unregister both.
- **The defaults ship with the component.** The build replaces the definition
  with its id (`RuntimeDefinition.ts:146`), and the definitions module is only
  imported by the editor. The build keeps `texts` in the component's code, so
  public pages and SSR have the defaults, and each fragment's chunk carries only
  its own.
- **Data path:** the fragment paragraph's props reach `<BlokkliFragment>`
  (`BlokkliItem.vue` binds them all). It declares a `texts` prop (else the value
  falls through to the root element as an attribute, in SSR too) and provides it
  to the fragment through its context, reactively. A site adds
  `texts: fieldTexts { key value processed langcode }` to its GraphQL fragment
  of `blokkli_fragment`. The language for the defaults is `BlokkliProvider`'s
  `language`; without it, the first default. A fragment rendered standalone (no
  context) shows its defaults; the stub in `defineBlokkliFragment.ts` gets
  `texts`.
- **The editor reads the default for a key never stored.** `readRawValue`
  returns `''` for a block without a row (`fieldValue.ts:358-364`); the overlay
  would then start from the element's `textContent`, the frame would open empty,
  and the agent and diffs would compare against `''`. The per-block read returns
  the default in the current language instead.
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
  content is `{{ texts.<key> }}`, a markup container `v-html`, a text attribute
  or a component's text prop a binding. Keys are identifiers the agent picks
  (`note1930`); they read well in the field list and the workbench.
- **A reference is exactly `texts.<key>`,** matched in the syntax before
  constants are resolved. `texts` is a reserved name for constants
  (`readConstants` accepts any name today, `constants.ts:168-180`): otherwise
  `const texts = { title: 'Hallo' }` would be literal text that looks like a
  reference.
- **Literal text is allowed, without a warning** (the user, 2026-12-11), as
  today: text nodes, string constants and literals (`{{ name }}`, as `README.md`
  allows), literal values in text attributes and text props, CSS strings. It's
  part of the signed structure: the same in every language, not editable by
  editors, not indexed (Drupal doesn't read the signed output). An editor who
  finds a text that can't be translated asks the agent to make it a reference;
  that's a change of the structure, so it needs "write compositions" and editing
  mode. The guide explains references as the way to translatable, editable
  texts. Text split into a `<span>` per word or letter stays possible as literal
  text. Not chosen: a list of the fixed texts in the composition's overlay,
  read-only (the user, 2026-12-11); a warning in the tool's result for each
  literal text with a letter (like raw CSS values); refusing literal text (round
  trips, and exact rules for years, units, symbols and CSS strings); turning
  literal text into references with generated keys (`t1`).
- **Where a reference may stand:**
  - as the whole content of an element (the renderer marks the element for
    inline editing): `<p>Rund {{ texts.people }} Einwohner</p>` is an error, and
    so is a reference as the direct content of a slot, a trigger template or the
    top level;
  - in the text attributes `title` and `aria-label` (`alt` is on no allowed
    element);
  - in a component's props marked `type: 'text'` in its definition (`label` of
    Range, Compare, Choice, Option, Tab, Popover, Dialog; not `value`, `default`
    or other identifiers);
  - `v-html` only on a container (`div`, `section`, `article`, `aside`,
    `header`, `footer`, `li`, `dd`, `blockquote`, `td`, `th`, `figcaption`)
    without other children, and not inside a phrasing element, `a`, `summary`,
    `caption` or a trigger: a translator's `<p>` inside a `<p>` or `<button>`
    would be restructured by the parser, and hydration would fail;
  - nowhere else: not in `href`, `src`, `class`, `id`, `name`, `style`, `lang`,
    `datetime`, `data-*`, an event or anything the renderer turns into a DOM
    property (`innerHTML`, `textContent`); not inside a placed paragraph's tag
    or its attributes (those are the paragraph's fields).
- **Each key once, in one role.** A key used twice would leave one element
  without inline editing; a key that changes between plain and markup needs its
  text given again, or the tool refuses.
- **The tree stores references as nodes of their own,** a text reference and a
  markup reference, never as strings with a prefix: a string is a text node
  (`compact.ts:92-93`), and literal text must never turn into a reference. The
  stored format's version goes up (`format.ts:5`, `convert.ts`).
- **The tools:**
  - `get_composition` returns `{ source, texts }`, the texts in the current
    language;
  - `create_composition` and `update_composition` take both; `edit_composition`
    takes `old_string`/`new_string` and `texts` for new keys;
  - a reference without a text, or a text no reference uses, is an error;
  - a removed key that has translations: a warning in the tool's result (they go
    in the same save); the tool loads the other languages
    (`loadTextFieldValuesForLanguage`), since the edit state holds one;
  - wording alone changes through `update_text_fields` on `field_texts:<key>`,
    like any field: diff approval, history, outdated flags, auto-translation;
  - the composition tools stay editing-mode only: the structure is shared by
    every language;
  - the guide (`guide.ts:236-237`, "Texts are plain text … not translated") and
    the skill are rewritten for references.
- **The stored source and the signed output hold the references, not their
  words.** A wording change doesn't recompile or re-sign.
- **The key set comes from the compiler.** The compile route returns it, as it
  returns `children`, and the composition mutation sends it; it isn't taken from
  the agent's `texts`.
- **A required text prop is checked on the reference,** at compile time. At
  render time a missing text renders as `''`: `checkTree` drops a component
  whose required prop fails, with its slots and placed images
  (`check.ts:212-218`).
- **The components with visible text props** (the triggers of Tab, Popover and
  Dialog, Choice's options) receive a handle and mark their element;
  `aria-label` props stay off the canvas.
- Not chosen: the values written back into the source on read, as the placed
  paragraphs' values are (two ways to change wording, a special case in
  translating mode, a key syntax of our own); keys hidden, matched by position
  (a moved or split paragraph loses or swaps its translations);
  `$blokkliText('title')` as the syntax; values inline as a call's argument
  (HTML inside JS strings).

### Editing

- **On the canvas:** a plain text opens the plain-text overlay, a markup text
  Drupal's frame. The frame needs a form for one key of the field (CKEditor with
  the field's format, taken from the field setting, never from the request),
  next to `EditParagraphRichTextFieldForm`. It checks field access itself
  (`canEditField`): the existing form relies on the widget for it.
- **The block's overlay lists its texts** (the user, 2026-12-10). Edit on a
  composition opens the overlay it opens today (the complex option's
  `NestedEditorOverlay`), which now holds a form with every text of the block
  and its label, on the canvas or not: an input per plain text; a markup text
  shows its content, with a button that opens the frame. It reaches what has no
  element: attributes, texts shown only in some state (an empty message, "Show
  less", a closed dialog), props of other components.
  - Closing saves the changed texts in one `updateFieldValueBatched`, and not
    the option: the complex option overlay sends `updateOptions` on every close
    today, changed or not (`complex-options/index.vue:13, 96`).
  - Fragments with texts: Edit opens the same overlay with the same form. Today
    Edit refuses every fragment ("This fragment cannot be edited.",
    `edit/index.vue:102-105`), and `disableEdit` is fixed for the whole bundle
    (`Fragment/index.vue:24`); whether a fragment can be edited comes from its
    definition. A fragment provided by a feature keeps its own edit
    (`fragment:edit`).
  - In translating mode the overlay edits the current language and shows only
    the texts, without the source, "Compile again" or any option save. Edit is
    `edit-only` today and hidden there (`ItemAction:192`), while its
    double-click handler has no mode check (`edit/index.vue:216`): both are
    gated by mode.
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
- **The composition mutation requires "write blokkli compositions".** Today
  `UpdateComposition` checks only the paragraph's and the host's update access
  (`UpdateComposition.php:99-104`); the permission only gates the compile token
  (`AuthTokenHooks.php:22`). Every public page carries signed outputs, so any
  editor could send one, and with the key set it could delete every language's
  texts. The mutation also checks field access on `field_texts` and translation
  access for each language it deletes keys in.

### Placeholders

- **None** (the user, 2026-12-11). Texts are whole strings. A fragment's
  sentence with a value keeps using `$texts()`, a site-wide string translated in
  Drupal's text UI (`Today/index.vue:114`, `'Open again on @day'`). A
  composition puts a value in an element of its own, as the seeds do
  (`<span class="value"><CountTo to="800" /></span>` next to its label).
  Placeholders can come later without a migration: the storage stays the same.
  Not chosen: placeholders in fragments' plain texts, filled by the code
  (validation in every writer, DeepL protection, inline editing showing `@day`);
  placeholders in both, with components inside a composition's text (a new
  primitive; no seeded composition needs it).

## Security

What keeps unsigned texts from becoming code, markup, URLs or CSS.

- **Plain texts are only ever text:** text nodes, and the values of `title`,
  `aria-label` and text props. Texts never go through a compiler or template.
- **Markup texts are only ever Drupal's filtered value.** The renderer sets the
  item's filtered HTML on its container, and renders nothing when it's missing
  (a site's GraphQL fragment without it, a `processed ?? value` fallback). Plain
  references use the raw value as text (the filtered one would show `&amp;`).
  The renderer doesn't sanitize again: the editor's `sanitize` falls back to
  escaping without a DOM (`html/index.ts`), so the server and the client would
  differ.
- **The format is the barrier,** and nothing else catches what it lets through:
  Vue's Trusted Types policy `vue` passes `v-html` as it is
  (`runtime-dom.cjs.js:17-24, 603`), and on server-rendered pages nuxt-security
  puts the nonce on every `<script>`, `<style>` and `<link>` in the body.
  - The field's settings accept only an enabled format with `filter_html` that
    allows none of `<script>`, `<style>`, `<link>`, `<base>`, `<meta>`,
    `<iframe>`, `<object>` or `<embed>` (the user, 2026-12-11). `filter_html`
    strips `style`, `srcdoc`, event attributes and bad URL protocols in every
    case, and balances the markup, which hydration needs. Ids and headings are
    the project's choice.
  - Every write of a markup text checks `use` access to the field's format, as
    Drupal does for text fields (`ParagraphsBlokkliTexts::checkTextAccess()`,
    `checkValueAccess()`).
- **One parser for `<field>:<key>` in Drupal,** used by the access check and the
  write, with the key pattern and no `.`. `checkFieldUpdateAccess` returns
  silently for a name that isn't a field
  (`ParagraphsBlokkliHelper.php:1212-1217`), and
  `CompositionMutationTrait::updateChild` skips such names (`:172`): if the
  writes learned `:` and the check didn't, every write would skip field access.
  Both throw for a name with a `:` that isn't a valid address.
- **Keys are looked up safely:** a `Map` or a null-prototype object with
  `Object.hasOwn`, in the renderer, the fragments and the tools. `toString`,
  `constructor` and the like are valid identifiers, and a plain object returns
  `Object.prototype`'s members for them.
- **Limits are constraints on the field type,** since the import (`Import.php`
  `setValidFieldValue`), Drupal's forms and the seeder never pass the mutations'
  parser: the key pattern, unique keys per translation, a maximum number of
  items and a maximum length per value; for a composition, a translation's keys
  exist in the source. A violation's path (`field_texts.<delta>.value`) is
  mapped back to its key: `getFieldViolationKey` ignores the delta.
- **Texts reach the agent** through `get_composition` and `get_content_fields`,
  written by editors and translators, in a session that may write compositions.
  That's true of every text field today; the tools return them as data, and the
  guide says so.

## Drupal

- **The field item extends neither `StringItemBase` nor `TextItemBase`.**
  `getTextFieldType` (`ParagraphsBlokkliHelper.php:104`) would call it one text
  field and use item 0: `TextFieldValues` would emit `field_texts` with the
  first item's value, the editable field config would offer it, `AddText` would
  paste into it. Explicit branches instead:
  - `TextFieldValues`: one row per key, with its language, the raw and the
    filtered value, and the fallback per field (compositions fall back to the
    source language, fragments don't);
  - the playground's search processor (`ParagraphsText.php`, a `TEXT_TYPES`
    list), `SearchAndReplace` (only `field_text` and `field_title` today), the
    seeder's `convert()`.
- **Drupal knows the keys and their roles** (the user, 2026-12-11).
  - Compositions: the composition mutation stores `{ key: role }` beside the
    source, the way it stores the source (`CompositionMutationTrait.php:69`),
    from the key set the compiler returns. Only that mutation writes it, and it
    needs the permission. The name parser refuses a key that isn't in the set.
  - Fragments: the options schema file gets a section of fragments, written by
    the build (`src/build/templates/definitions/optionsSchema.ts`): per fragment
    name, its keys with role, label, `required` and defaults. The file's layout
    becomes `{ version: 2, bundles, fragments }` (the user, 2026-12-13; a
    top-level key beside the bundles was the alternative). It's advice: Drupal
    neither refuses nor deletes keys by it, since the file lags behind when the
    frontend deploys before Drupal. A second hook carries it,
    `hook_paragraphs_blokkli_texts_info` (role, label, default per key); the
    restricting `hook_paragraphs_blokkli_texts_keys` stays for compositions (the
    user, 2026-12-13). Not chosen as the source: generated Drupal config, a
    runtime fetch from the frontend, the role stored per paragraph.
  - A key removed from a fragment's code keeps its values in every language. The
    page doesn't render it, the editor's lookup hides it, Drupal's form marks it
    unused and search skips it. Nothing deletes such values as a side effect of
    an edit (a rolled-back deploy would lose translations); clearing one in
    Drupal's form deletes it. No drush command (the user, 2026-12-13): its only
    source of truth, the file, can be stale or missing, and it would only tidy
    up. Renaming a key is a removal plus a new key: the edits stay with the old
    one unless an update hook moves them. Changing a key between plain and
    markup is treated the same way: stored markup would show its tags as text.
  - Not chosen: compositions only (fragment markup as raw HTML in Drupal's form,
    removed keys unnoticed); neither (Drupal's form can't pick a control per
    text, orphans indexed); the role stored per item (every write path, the CSV
    import and auto-translation included, would have to send it, and a
    fragment's first write in a translation has no source item to copy it from).
- **A widget with fixed keys** for Drupal's node, paragraph and translation
  forms: it edits values and can't add, rename or delete keys. Per item,
  CKEditor with the field's format or a plain text area, by role, with the key's
  label; unused keys are marked.
- **entity_usage:** `HtmlLink` tracks only `text`, `text_long` and
  `text_with_summary`, and reads the format per item. A subclass that reads the
  field's format setting (`TextsHtmlLink`, built in 3d). It parses markup items;
  a plain text holding literal `<a href>` isn't a use.
- **Copies into a page of another source language merge the source's items:**
  `createDuplicateFromData` makes the target language's values the copy's source
  (`ParagraphsBlokkliHelper.php:926-960`; copies from another page, templates
  and the library), and keys missing in that language would be lost. The same
  for the transfer serializer's values per language.
- **An update hook** enables translation for both bundles on existing sites
  (`blokkli_fragment` ships in `paragraphs_blokkli_fragments/config/install`;
  the sandbox has `enabled: false` for both).

## Details for the implementation

- **Seed content:** the `.composition` files hold references, and the texts per
  language come with the node's YAML. The jubilee is rewritten and baked again;
  nothing outside the sandbox stores compositions yet.
- **Labels:** a fragment's text has its definition's `label`, else the key. A
  composition's text has its key.
- **Search:** the field is indexed like any other, which ends "Drupal doesn't
  index them" from "Plain text in the markup".

## Implementation

In phases, each leaving everything working (the user, 2026-12-11: compositions
first). Literal text stays allowed and the reference nodes only add to the
stored format, so existing compositions keep rendering at every step. Every
phase ends with `bun run verify`, E2E for what it delivers and Kernel tests in
the module; commits in the `paragraphs_blokkli` submodule only when the user
asks. Not chosen: fragments first (they would prove the foundation without the
compiler, but put the main need after the largest phase); by layer (nothing
usable or testable end to end until the end).

### 1. Field and plumbing

Nothing visible yet. Built on 2026-12-11.

- Drupal: the field type `paragraphs_blokkli_texts` (key, value, source hash
  empty until phase 5; `isEmpty()` on an empty value; extends neither
  `StringItemBase` nor `TextItemBase`; no widget yet), its constraint (key
  pattern, unique keys per translation, at most 200 texts of at most 20,000
  characters), the field on `composition` in the sandbox, translation enabled
  for it.
- GraphQL: `TextFieldValues` emits one plain row per key, named `<field>:<key>`;
  `pbGetTextsFieldConfig` lists the fields of texts (name, label, maximum
  length).
- One parser for `<field>:<key>`, used by the access check and the writes: a
  name with a `:` that isn't a valid address throws (an unknown field, a field
  that isn't one of texts, a key against the pattern); names without a `:`
  behave as before, since `AddMultiple` passes payload fields the bundle may not
  have, which are dropped. The single-text writes refuse the bare field and its
  properties; whole-field writes (pastes, the import, duplicates) write it as a
  list, with field access on it.
- Editor: the helper that splits the name (`src/global/helpers`; the read-only
  set, `addBehaviour`), the adapter's optional `getTextsFieldConfig()`, and the
  types provider's per-block lookups (`getEditableField()`,
  `getEditableFields()`, `addBlockTextsResolver()`); every caller that knows its
  block uses them. No resolver is registered yet.
- Tests: Kernel (parser, access, constraints, a new translation copies every
  key, empty means missing), unit (the helper, the lookups, read-only texts).
- Moved to the phase that first uses them: the filtered value, the format
  setting and the format's `use` access (3); a row's language, the field on
  `blokkli_fragment` and the update hook (6); the field in the frontend's
  GraphQL schema (2).

### 2. Composition plain texts

Editors edit composition texts inline; translators translate them in the
workbench, with the paragraph's outdated flag. Built on 2026-12-11, in three
steps: references render and edit, the agent writes texts, the jubilee in
references.

- Compiler: `{{ texts.<key> }}` as an element's whole content, in `title` and
  `aria-label`, in props marked `type: 'text'`; `texts` reserved; each key once;
  the key set with roles returned by the compile route; reference nodes and the
  format's version 2. The key pattern has a copy in `shared/` (which imports
  nothing from outside), compared with `TEXT_KEY_PATTERN` by a unit test.
- Renderer: the reference nodes, lookups with `Object.hasOwn`, the raw value as
  text, a missing text as `''`, the element marked for inline editing; the
  components' visible text props (Tab, Popover, Dialog, Choice) marked through
  handles. The editor's `BlockTextsResolver` for compositions lists the
  references of the stored tree.
- The texts on the page: `Paragraph.paragraphsBlokkliTexts { key value }`
  (beside `paragraphsBlokkliOptions`), the paragraph's items in the resolved
  language plus the source's for missing keys; `TextFieldValues` falls back the
  same way, so the editor reads what the page shows. Every field of texts falls
  back in this phase; the switch per field comes with fragments (6).
- The composition mutations (`update_composition`, `add_composition`): optional
  `textKeys` (`{ key: role }`) and `texts` (`{ key: value }`, the mutation's
  language), so a stored mutation from before replays and leaves the texts
  alone. They store the key set beside the source, delete removed keys in every
  language, write the texts with field access on `<field>:<key>`, and require
  "write blokkli compositions". No update access per language: no other mutation
  checks one.
- The key set is enforced by the field's constraint, not the name parser: it
  asks `hook_paragraphs_blokkli_texts_keys`, which the composition module
  answers from the stored set, so every path (mutations, import, forms, the
  seeder) refuses a key outside it. Paragraphs keeps behavior settings per
  translation object until the save, so the set is read from the default
  translation.
- Tools: `get_composition` returns `{ source, texts }`; create, update and edit
  take `texts`; a reference without a text and a text without a reference are
  errors. The warning for removed keys names every existing translation of the
  page: a row of another language may be the source's fallback, with no flag to
  tell. The guide explains references only when compositions have a field of
  texts; the components' `guide.md` keep literal labels, as they serve every
  site.
- Seeds: a fixture for the tests (`texts.composition`,
  `nodes/texts-composition.yml`, English with a German translation missing a
  key); the jubilee's eight compositions in references, their German texts in
  `nodes/jubilee.yml` (German; English followed on 2026-12-13, French is still
  open). The bake fails on a key without a text in the source language and a
  text without a reference. The other seeded compositions keep literal text.
- Copies into a page of another source language merge the source's items
  (`createDuplicateFromData`, the transfer serializer). Only for compositions: a
  fragment's missing key shows its default.
- Tests: compiler, renderer and tool units; Kernel for the mutations, the
  constraint and the copies; E2E (the page in both languages, inline edit, a
  translation in the workbench, the agent's tools). The E2E bake hash covers the
  modules' `src/Hook`.
- A label in a clickable button (a Tab's, a Choice's) opens on a double click:
  the clickables renderer gives the first click to the button and opens the text
  on the second.
- Known limits:
  - The workbench shows a missing translation's fallback as its value.
  - A reference is its element's whole content, so a sentence around an inline
    component is split into texts (the jubilee's Festpass: `arrival_before`,
    `pass`, `arrival_after`); the translator sees fragments.

### 3. Markup texts

A composition fills a container with a markup text (`v-html="texts.intro"`):
HTML in the format of its field, which pages show as Drupal filtered it and
editors edit in Drupal's frame. Built on 2026-12-11, in five steps: the shipped
type (0), Drupal (3a), compiler, renderer and editor (3b), the agent (3c),
entity_usage (3d).

- **0. The shipped type.** `paragraphs_blokkli_composition` ships
  `blokkli_composition` in `config/install`, as `paragraphs_blokkli_fragments`
  ships `blokkli_fragment` (the user, 2026-12-11): the fields
  `field_blokkli_composition_parts` (every type but compositions, `negate: 1`;
  `field_blokkli_composition_paragraphs` would exceed Drupal's 32 characters)
  and `field_blokkli_composition_texts` (translatable, `format: ''`), the
  translation settings in `config/optional`. The sandbox moved to it and lost
  its own type. No update hook: no site but the sandbox runs compositions yet.
  The frontend needs no default names: it finds the type by its option's
  `dataType: 'composition'` and the fields by the field config.
- **3a. Drupal.**
  - The field setting `format` (empty: plain texts only), its form, schema,
    dependency and removal. One service, `ParagraphsBlokkliTexts`
    (`paragraphs_blokkli.texts`), holds the format rule, the roles from
    `hook_paragraphs_blokkli_texts_keys` (a key without a known role is plain)
    and the access checks. The rule is checked by a config constraint, the
    settings form, `processed` (NULL and a log once the format stops passing)
    and the config's `markup` flag.
  - `processed`, computed on the item: the format applied to a markup key's
    value, NULL for a plain key or a field without a usable format. GraphQL:
    `ParagraphsBlokkliText.processed`,
    `ParagraphsBlokkliTextsFieldConfig.markup`, the role as `TextFieldValues`'
    `fieldType`.
  - `use` access to the format: `updateText()` for one key; whole-field writes
    (`resolveTextFieldValue()`: new children, the import, bulk translation,
    edit, pasted text) with the entity's roles, and without an entity (a new
    paragraph) for any text of a field that has a format. The import leaves such
    a field out and reports it dropped. Removing a markup text takes no `use`.
  - The composition mutations refuse markup keys on a field without a usable
    format (first run only, so stored mutations replay) and delete a key whose
    role changes in every language before writing the given texts.
  - Drupal's frame form takes `<field>:<key>`: a markup key of the paragraph,
    field access, `use` access (404/403, not 500), CKEditor in the field's
    format, the key's text in the current language or the source's.
  - The German strings of phases 1 to 3, with «» quotes. A test module,
    `paragraphs_blokkli_texts_test`, answers the hook with roles from the state.
- **3b. Compiler, renderer and editor.**
  - The node `{ kind: 'markup', key }` (compact `['$h', key]`), the only child
    of one of `MARKUP_CONTAINERS`. `formatVersionOf()` writes version 3 only for
    a tree with one; `readCompiled` lifts version 2 to 3 as it is.
  - The compiler reads `v-html` in `readHtml()`, which replaced the old
    refusal's message. A container inside an element that can't hold one (the
    phrasing elements, `p`, headings, `dt`, `a`, `summary`, `caption`) or in a
    trigger is an error at compile time; `checkTree` drops such a node again.
  - The texts prop is a map of `{ value, processed }`. A markup node sets the
    container's `innerHTML` to `processed`, or `''`; Vue's `vue` Trusted Types
    policy covers it, and server rendering emits it. The live preview sanitizes
    what the frame sends.
  - The resolver marks a markup text `markup: true`, so it's a `frame` field;
    it's read-only where the field's config has no `markup`. No unit test for
    the resolver: it needs a `BlokkliApp`; the E2E test covers it.
  - The fixture's `intro` carries a `<script>`, an `onclick`, a `javascript:`
    link and a stray `</section>`; E2E checks the page in both languages, the
    hydration and the frame.
- **3c. The agent.** `CompositionTarget.textsField` is
  `{ name, markup } | null`, and the guide explains `v-html` only where `markup`
  is set. `checkTexts` reads the stored roles (`StoredTexts`, from the stored
  tree's `collectTexts`): a markup text on a field without markup is an error; a
  key whose role changes needs its text again ("The role of texts.intro changes
  from markup to plain: give its text in texts again, as plain text"), with no
  fallback to the stored one; the warning names the languages whose text that
  switch deletes. Messages start with a word, since the tool's formatter
  capitalizes their first letter.
- **3d. entity_usage.** `TextsHtmlLink` (`paragraphs_blokkli_texts_html_link`,
  in `src/Plugin/EntityUsage/Track/`) extends `HtmlLink` and only overrides
  `getTextFromField()`: a markup item's value with the field's format
  (`filter_url` applied as `HtmlLink` does), nothing for a plain item or a field
  without a format. entity_usage enables every tracker until its settings form
  is saved; the README says to enable it where the list was saved before.
  `drupal/entity_usage` `^2.3` in `require-dev`. Its Kernel test extends
  `KernelTestBase`: `AllowedTypesTestBase` saves a node before entity_usage's
  table exists.
- Refinements of the reviewed plan:

  | Item                                      | Planned                                                                               | Built                                                                                                          | Why                                                                                                                               |
  | ----------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
  | The format rule                           | `filter_html` or another restrictor; no `<script>`, `<style>`, `<link>`, events, `id` | `filter_html` enabled, allowing none of `script`, `style`, `link`, `base`, `meta`, `iframe`, `object`, `embed` | only `filter_html` balances the markup and always strips `style`, `srcdoc`, `on…` and bad protocols; ids are the project's choice |
  | Enforcement of the rule                   | config constraint and settings form                                                   | those, plus `processed` and the `markup` flag                                                                  | Field UI and config import don't validate typed config, and a format can change later                                             |
  | A key switching plain ↔ markup            | its text given again                                                                  | Drupal deletes it in every language, the tool needs the text and warns                                         | stored markup would show its tags as text, plain text would run through the format                                                |
  | The stored format                         | version 3                                                                             | version 3 only with a markup node                                                                              | tabs opened before a deploy keep rendering trees without one                                                                      |
  | The helpers                               | a rule class and a hook helper                                                        | one service, `ParagraphsBlokkliTexts`                                                                          | the rule, the roles and the access checks are used together                                                                       |
  | Writes of a whole field without an entity | not said                                                                              | `use` of the format for any text, if the field has one                                                         | a new paragraph has no roles yet                                                                                                  |

- Known limits:
  - A markup text's links count for entity_usage only where its tracker is
    enabled; a plain text's literal `<a>` never does.
  - Updating the module's test site (`ddev poser`, 2026-12-11) brought Drupal
    11.5, coder 9, paragraphs 1.23 and scheduler 2.3.1. coder 9 needed the
    ruleset's `DataTypeNamespace` line removed and four `match (` fixes; the
    suite under 11.5 was fixed in a commit of its own (the deprecation filter in
    `DRUPAL_DEPRECATION_FILTER_CONFIG` and phpunit.xml's extension, core's new
    link messages, scheduling enabled in the scheduler test, contrib's
    `drupal_static()` calls ignored).

### 4. The overlay and Drupal's form

Texts without an element on the canvas (`title` attributes, a component's props,
a closed tab) are edited in the composition's overlay, translators translate
them there, Drupal's forms show them and the sandbox's search finds them. Built
on 2026-12-11 and 12, in three steps: the overlay (4a), translating mode (4b),
Drupal's widget and the search (4c).

- **4a. The overlay.**
  - A row's language: `ParagraphsBlokkliTextFieldValue.langcode`, an item's
    `getLangcode()` for texts (a fallback has the source's), the field's
    otherwise; in the edit state and `loadTextFieldValuesForLanguage()`, as
    `TextFieldValue.langcode`.
  - `NestedEditorOverlay` awaits `beforeClose`, and `false` keeps it open.
    `complex-options` passes its `save()`: the editor's own `save()` if it
    exposes one, otherwise `updateOptions` only when `getData()` changed. A
    complex option type's `translatable` lets the overlay open outside editing
    mode, for a translatable bundle only. The docs describe the editor's
    contract.
  - `CompositionEditor/`: the texts (`Text/`), the source in a collapsed
    `<details>` for `write_compositions` in editing mode (`Source/`), and
    `textChanges.ts` (start values, changed texts, problems). A plain text is a
    `FlexTextarea`; a markup text is shown sanitized and edited in Drupal's
    frame, one at a time ("Done", "Cancel"). A text is read-only where the
    field, the permissions or the adapter don't allow writing it. On close one
    `updateFieldValueBatched`; an empty text in the source language, or one over
    `maxLength`, keeps the overlay open. "Compile again" saves at once.
- **4b. Translating mode.** `getComplexOption()` moved to
  `helpers/complexOption`, with the type's `translatable`. "Edit translation…"
  and its double-click open the overlay of a block whose complex option type is
  translatable (the composition's is); Edit no longer opens a complex option
  outside editing mode. In a translation, a fallback text starts empty, with the
  source's as its placeholder.
- **4c. Drupal.**
  - `ParagraphsBlokkliTextsWidget` (`paragraphs_blokkli_texts`, the field type's
    default widget): an element per key of the roles (the stored keys without
    them), labelled with the key. A plain text is a textarea, a markup text a
    `text_format` in the field's format, disabled without a format, and by core
    without `use`. In a translation, the source's text is a plain text's
    placeholder and, without its markup, a markup text's description.
  - The widget sets the submitted texts in the stored items, in their order and
    with their other values, so a form submitted unchanged writes nothing; the
    field drops an emptied text.
  - `checkValueAccess()` takes `use` only for a markup text that differs from
    the stored one; `translate_multiple` compares with the translation's texts.
  - The composition's form display shows the texts, in the module and the
    sandbox. The sandbox's search processor indexes `getTexts()`.
- Refinements of the reviewed plan:

  | Item                                            | Planned                         | Built                                                                                         | Why                                                                                                                          |
  | ----------------------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
  | An open frame on close                          | counts as changed               | counts once the frame reported a change; `setValue()` on load only for a value changed before | CKEditor normalises HTML on load: an untouched frame would write, and in the source language mark every translation outdated |
  | Edit's double-click                             | only in editing mode            | no `option:edit-complex` outside editing mode; reusable blocks keep it in translating mode    | it's their only way there; translations refuses library blocks                                                               |
  | The translating-mode guard                      | in the translations feature     | in `complex-options`' event handler                                                           | the Edit command reaches `option:edit-complex` in any mode                                                                   |
  | `use` on whole-field writes                     | every non-empty markup value    | every markup value that differs from the stored one, in the translation that is written       | Drupal's forms submit an unchanged markup text from core's disabled element                                                  |
  | A row's language                                | phase 6                         | phase 4                                                                                       | the placeholder needs it first                                                                                               |
  | Clearing a text in the source language          | refused                         | refused by the overlay for every text                                                         | Drupal deletes `''` and has no `required`                                                                                    |
  | The widget's values                             | flattened, empty values dropped | the stored items with the submitted texts                                                     | an unchanged form would write the field (another order, no `source_hash`) and mark every translation outdated                |
  | A unit test of the template with `translatable` | planned                         | dropped                                                                                       | no harness for the build's templates; the translating-mode E2E test needs the flag                                           |

- Known limits:
  - Inline editing lets an editor clear a text that isn't required in the source
    language; the overlay refuses it.
  - After a German save the block stays marked outdated:
    `bulk_update_field_values` never clears the flag (phase 5).
  - Drupal's form of a translation that doesn't exist yet starts with copies of
    the source's texts, as every field does (`addTranslation()` with the
    source's values); saving it makes them the translation's own.
  - The widget labels a text with its key; fragments' labels come with phase 6.

### 5. Outdated per text

- The hash in presave, `isOutdated` per row, `clear_outdated_translation`
  refreshing the hashes, the paragraph's flag cleared only when no text is
  outdated.
- The workbench: marks, preselection and "Only outdated" per text;
  auto-translation fills only untranslated and outdated texts.
- Tests: Kernel (hash on every path, the flag), E2E (one changed text of many is
  the only one preselected).

As built (2026-12-13):

- **The hash** (`ParagraphsBlokkliTextsFieldItemList`): `sourceHash()` is sha256
  of the source text (`''` for a key the source lacks); `getSourceText()` is the
  one place that reads the source, for phase 6's defaults. `isOutdated()`: an
  own item with a hash that differs from the source text's; no hash, a fallback
  or a key the source lacks is not outdated.
- **Set when written, not at save:** mutations never save, so the hash is set
  where they write. `updateText()` hashes the written key even with its text
  unchanged (DeepL returns the current German after a typo fix); `applyTexts()`
  writes an unchanged text when it is outdated. Edit and `translate_multiple`
  hash only changed keys and ignore the hashes a form submits (they may come
  from an undone "Mark as up to date"). A new translation's texts get the
  source's hash in `entity_translation_create` (`TextsHooks`); copies rebase
  theirs onto the new source (`ParagraphsBlokkliHelper::rebaseSourceHashes()`:
  duplicates, copies, detach, import, templates, conversion). Presave covers
  writes outside blökkli: an item without a hash gets one; a changed text with
  an unchanged hash gets the source's, unless its source text changed in the
  same save.
- **The flag:** a paragraph with a translatable field of texts is outdated in a
  language exactly while one of its texts is
  (`ParagraphsBlokkliHelper::getOutdatedTextsLangcodes()`, where the edit state
  collects the map for the editor and publish). The stored flag is ignored for
  it, so a source change saved outside blökkli shows too.
  `ParagraphMutationContext::clearTranslationOutdated()` refreshes the
  translation's hashes; `clearOutdated` of `bulk_translate_field_values` marks
  nothing it didn't write.
- **GraphQL:** `ParagraphsBlokkliTextFieldValue.isOutdated`; any other value of
  a paragraph follows the paragraph's flag.
- **The editor:** `TextFieldValue.isOutdated`; `getValueTranslationState()` and
  `needsAutoTranslation()` (`helpers/translations`) decide for the workbench
  (preselection, "Only outdated", a pill), the CSV export's filter, the item
  action and the agent's `auto_translate_paragraphs`. Other fields translate as
  before. The workbench no longer shows a fallback as the current value (phase
  2's limit); the phase 4 limit (the block stays outdated after a German save)
  is gone with the derived flag.
- Tests: `TextsOutdatedTest` (11), `CompositionTextsTest::testOutdatedTexts`,
  `TextsFieldDataProducerTest::testOutdated`, the helpers' unit tests,
  `features/composition/outdated.test.ts` (4). Red checks: without the write
  hash, the presave guard, the rebase, the derived flag (Kernel) and per-row
  preselection (E2E).
- Known limits:
  - Writing a translation's text makes it up to date on every path, also a
    search and replace in the translation.
- Finished on 2026-12-13 (the two other limits):
  - **The overlay is a table** in both modes (`SelectionTable`, the
    workbench's): the key, the source's text in translating mode, the value. A
    markup text's rendered text (its links as text) opens Drupal's frame in its
    cell. In translating mode it loads the translation's texts too and marks an
    outdated one; "Mark as still correct" saves it unchanged on close
    (`textsToSave()`), which refreshes its hash.
  - **Seeded outdated texts:** `outdated_texts: { en: [lead] }` on a composition
    gives those texts the hash of an empty source; a node's `outdated:` makes
    every text of its compositions outdated in that language. The jubilee's
    English hero lead is outdated.
  - Tests: `textChanges.spec.ts`, `features/composition/outdated.test.ts` (the
    overlay's mark and "still correct"; red without the mark); the bake fails on
    an unknown key and on the source language.

### 6. Fragments

In steps (decided on 2026-12-13): render and edit in the source language, then
Drupal's knowledge of the texts, then Edit for fragments, then translations.

#### 6.1 Render and edit plain texts

As built (2026-12-13), plan `dreamy-jumping-yao` in `~/.claude/plans/`:

- **Drupal:** `paragraphs_blokkli_fragments` ships the translatable field
  `field_blokkli_fragment_texts` (format `''`, the texts widget, hidden in the
  view display) and turns translation on for `blokkli_fragment`
  (`config/optional`). `paragraphs_blokkli_fragments_update_10001()` adds both
  to existing sites, translation only where another paragraph type is
  translated; it is idempotent.
- **The fallback is a field setting,** `source_fallback`, read as `!== FALSE`: a
  stored field config without it keeps falling back (`FieldConfigBase` adds
  default settings only on create). The fragment's field ships it off, the
  composition's on; the settings form keeps it (`#type => 'value'`).
  `getTextItems()`, `withMissingTexts()` and `TextFieldValues` (which skips the
  rows of another language, e.g. a paragraph without the translation served from
  its default translation) follow it. `ParagraphsBlokkliText.langcode` is new.
- **The definition's `texts`** (`default`, `label`, `required`; no `markup`
  yet), checked by `validateFragmentTexts()` (key pattern, a real object, a
  default that is text, `required` with a non-empty default, unknown properties,
  200 texts, 20,000 characters). The build passes `{ key: { default } }` as the
  second argument of `defineBlokkliFragment()` (`generateRuntimeArgs()`).
- **Handles** `{ name, value }` (`createFragmentTexts()`,
  `helpers/fragmentTexts`): the stored item in the provider's language, else
  `resolveTextDefault()` in it (the language's default, else the first). An
  empty item is no item. `<BlokkliFragment>` takes the `texts` prop and provides
  it (`INJECT_FRAGMENT_TEXTS`); the standalone stub gives the first default. The
  module option `fragmentTextsField` names the field.
- **`GlobalDirectives`** (`directives.d.ts` template) types the directives'
  values; the dev warning compares the element's trimmed text with the text.
- **The editor:** `fragmentTextsResolver()` (`editor/helpers/fragmentTexts`),
  registered in `EditProvider.vue` after `typesProvider`; `BlockText.default`;
  `types.getBlockText()`; `readRawValue` gives the default for a text without a
  row.
- **Sandbox:** Today's texts moved into its definition (en/de/fr); "Open again
  on @day" stays a site-wide text (placeholder). The test fragment `texts_test`
  (ignored outside the test seams). The seed's README has fragments.
- Tests: Kernel (`TextsFieldTest::testSourceFallback`,
  `TextsFieldDataProducerTest::testWithoutFallback`, the fragments module's
  `ShippedConfigTest` and `UpdateTest`), unit (checks, the transform, handles,
  the resolver, `getBlockText`, the default read), E2E
  `features/fragments/texts.test.ts` (4). Red checks: the setting ignored in
  `getTextItems()`, no language skip in `TextFieldValues` (Kernel), no texts
  argument from the transform, no default in `readRawValue` (E2E and unit).

#### 6.2a Drupal knows a fragment's texts

Split from 6.2 on 2026-12-13. As built, plan `dreamy-jumping-yao` in
`~/.claude/plans/`:

- **The schema file** is `{ version: 2, bundles, fragments }`
  (`buildOptionsSchema()`); a fragment's texts have `role`, `label` (per
  language), `required` and `default` (a string stays a string), in the
  definition's order (Drupal's form shows them so; fragments are sorted).
  `BlokkliOptionsSchemaHelper` reads version 2, a file without `version` as
  bundles only (a newer module with an older frontend), and nothing of another
  version; it logs a warning once per problem and file state (State), since page
  requests read it too. `getFragmentTexts()` skips malformed entries.
- **`hook_paragraphs_blokkli_texts_info`:** `getInfo()`, `getRoles()` (the keys'
  roles, then the info's), `getRole()` (the keys, else the info),
  `resolveText()`; `checkValueAccess()` reads both. The constraint reads only
  the keys. `paragraphs_blokkli_fragments` implements it (`TextsInfoHooks`) for
  any texts field of a `blokkli_fragment`.
- **The widget:** labels in the interface language; the info's keys, then the
  stored ones it lacks, marked "The page no longer shows this text. Clearing it
  deletes it."; a field that doesn't fall back shows the default where a text is
  empty. **The frame** starts from the default in the language for a text that
  isn't stored, and for a paragraph without the translation.
- **Markup texts:** `markup: true` in the definition (checked, passed to the
  code); the handle has `markup` and gives `processed` for a stored text (never
  the raw value), else the default; a dev warning for a stored one without
  `processed`. The directive's warning skips markup handles.
- **The editor** leaves out the rows of a fragment's texts that its definition
  lacks (`getTextFieldValues()`): the scores and checks don't count them.
- **Sandbox:** `field_blokkli_fragment_texts` has `basic_html`; the search
  indexes what a fragment's page shows; `texts_test` has a markup intro.
- Tests: Kernel (`TextsInfoTest` in core and in the fragments module,
  `OptionsSchemaFormTest`'s layouts,
  `TextsFieldDataProducerTest:: testAdvisedMarkup`), unit (the file, checks,
  transform, handles, resolver, the row filter), E2E
  `features/fragments/texts.test.ts` (7). Red checks: `getRole()` without the
  info, the frame without the default (Kernel), the row filter off, a markup
  handle giving the raw value (unit).

#### 6.2b Edit for fragments

As built (2026-12-13), plan `dreamy-jumping-yao` in `~/.claude/plans/`:

- **The texts table is core:** `components/BlockTexts` (with `Text/`) and
  `helpers/blockTexts` (moved from the composition's `textChanges.ts`). The
  composition's overlay wraps it with its source. `data-test` and translation
  keys went from `composition-text*` / `compositionText*` to `block-text*` /
  `blockText*`; the header is "Text".
- **Empty:** `TextInput.allowEmpty` (a translation's text; a text with a default
  that isn't `required`) replaces the translation flag in `textProblems()`. A
  text that isn't stored starts empty, its default as the placeholder (in
  editing mode; a translation's placeholder stays the source's).
- **Edit:** a fragment whose definition has texts (and an adapter with
  `updateFieldValueBatched`) emits `fragment:edit-texts`; the feature
  `fragment-texts` opens `NestedEditorOverlay` with the table, in editing mode
  only. A feature's fragment keeps `fragment:edit`; one without texts can't be
  edited.
- **Sandbox:** `texts_test` has a required `heading` that no element shows;
  `fragment-texts.yml` stores it and adds `hydrate_default`, a fragment without
  texts.
- Tests: unit (`allowEmpty`), E2E `features/fragments/texts.test.ts` (4 new: the
  rows by label and order, a text without an element saved and cleared, a
  required one refused, a fragment without texts). Red checks: `allowEmpty`
  ignored (unit), Edit without the texts check (E2E, 4 fail).
- Not built: a "restore the default" action (clearing does it; a required text
  has no way back but typing it). QuickLinks stays on site-wide texts: its only
  text is an editor-only hint.

#### 6.3 Translations

As built (2026-12-13):

- **Default rows from the editor.** `TextFieldValue.isDefault`; its `langcode`
  is the default's language (the requested one, else the first).
  `withFragmentDefaults()` (`helpers/fragmentTexts`) adds a row per text of a
  fragment's definition that has none, leaves out empty defaults and the keys
  the definition lacks. `fieldValue.withDefaultTexts(rows, langcode)` applies it
  to the page's fragments; every caller of `loadTextFieldValuesForLanguage()`
  passes its rows through it (workbench, AutoTranslate, CSV export and import,
  `BlockTexts`, the agent's `auto_translate_paragraphs`). A one-string default
  is every language's.
- **State rule** (`getValueTranslationState()`): a target that is a default in
  the target language is translated when the source is a default too, else
  missing; a default in another language is missing. Auto-translation follows
  from it.
- **Overlay in translating mode:** "Edit translation…" opens `fragment-texts`
  for a fragment with texts (`opensFragmentTexts()`, shared with Edit). The
  source column shows the source's text or default; a text with a default shows
  the default in the current language as placeholder, and may be emptied unless
  required, in every mode.
- **Drupal:** `getSourceText()` of a field that doesn't fall back gives the
  stored text, else the info hook's default in the source language
  (`getShownText()`); `preSave()` compares the source's shown texts. A
  translation of a default carries the default's hash, and is outdated once the
  source stores a text or its default changes.
- **Tests:** Kernel `TextsInfoTest::testSourceHashOfDefault`; unit specs of
  `withFragmentDefaults()`, `resolveDefaultIn()` and the state rule; E2E
  `features/fragments/translations.test.ts` (fixture
  `nodes/fragment-translations.yml`, the fragment's new `closing` without a
  German default). The workbench helpers moved to `support/translations.ts`.

#### 6.4 The agent

As built (2026-12-13), after a review of the agent's tools: every reader goes
through `readAgentFieldValue()`, which already gave the stored text or the
default in the current language, and `update_text_fields` already took the
texts. What was missing:

- The fragments prompt said fragments have no content users edit. It now names
  `get_content_fields` and `update_text_fields`.
- `get_content_fields` gives every plain and markup field its `label`, and
  `isDefault` where the value is a fragment's default
  (`fieldValue.isDefaultText()`).
- Tests: `fieldValue.spec.ts`, E2E `features/agent/tools/fragment-texts.test.ts`
  (red without the marker).
- Not built: refusing an empty value for a required text. Dropped with
  `required` itself (6.6).

#### 6.5 The fragment's name

As built (2026-12-14). The agent listed `field_blokkli_fragment_name` as a plain
field: Drupal's editable field config has every string field, and a mutation
could change the name, rendering another fragment than the field allowed.

- The editor: `types` leaves the fragment bundle's fields out of the editable
  field config, so a fragment edits only its texts (`types.spec.ts`; E2E
  `fragment-texts.test.ts` lists every field, red without the filter).
- Drupal: `NameAccessHooks` in the fragments module denies `edit` of the name
  unless the paragraph is new and has none. A fragment added in the edit state
  is still new, hence "has none". `AddFragment` checks access before it sets the
  name; a pasted fragment is checked on an empty paragraph. Kernel
  `NameAccessTest` (red without the hook and with `isNew()` alone).

#### 6.6 No required fragment texts

Removed on 2026-12-14 (the user). The build gives every text a default, and a
required one a non-empty default; clearing a text shows its default. So
`required: true` never kept a text from being empty: it only kept editors from
the reset.

- The build refuses `required` as an unknown property; the schema file and
  `BlokkliOptionsSchemaHelper::getFragmentTexts()` no longer have it, and the
  fragment resolver doesn't set `BlockText.required`. A composition's texts keep
  it: a component's required text prop, which inline editing doesn't clear. The
  overlay lets every text with a default be emptied.
- `texts_test`'s `heading` isn't required; the E2E "a required text keeps the
  overlay open when emptied" is gone ("a text without an element is saved, and
  cleared shows its default" covers clearing).

## Open

Nothing: every question of the review on 2026-12-11 is decided.
