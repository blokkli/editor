---
name: blokkli-setup-compositions
description: >-
  Set up compositions in a blökkli 2.x + Drupal project: one-off sections that
  the agent designs from HTML, the site's tokens and placed paragraphs, which
  Nuxt's server compiles and signs. Covers Drupal's
  paragraphs_blokkli_composition, the keys and the auth secret, the
  Content-Security-Policy, the composition paragraph's component, the paragraph
  types a composition places, and the site's tokens, icons and components. Use
  when editors should get bespoke sections from the agent, when the agent offers
  no composition tools, when a composition shows nothing or shows without its
  styles, when the compile route answers 401, 400 or 503, or when compositions
  look out of place on the site.
license: MIT
compatibility: >-
  Requires a working blökkli + Drupal setup with the agent (see the
  blokkli-setup-drupal and blokkli-setup-agent skills): @blokkli/editor 2.x with
  the drupal, agent and composition modules and paragraphs_blokkli 2.x, plus
  access to the Drupal backend (drush, config export, settings.php) and the Nuxt
  project. The site must be served over https.
metadata:
  author: blokkli
  version: '1.0.0'
  targets: '@blokkli/editor 2.x, paragraphs_blokkli 2.x'
  docs: https://docs.blokk.li/modules/composition/
---

# Compositions

A composition is one paragraph of the type `blokkli_composition` that holds a
section no paragraph type fits. The agent writes its source (markup, a
`<style>`, `{{ texts.key }}` where words go, placed paragraphs as
`<ParagraphImage key="hero" media="42">`). Nuxt's server compiles it, refuses
what isn't allowed, and signs the output with a private key. Drupal stores the
output as a block option, the words in a translatable field and the placed
paragraphs in a paragraphs field. The page verifies the signature and checks the
tree again before it renders. Editors edit the words and the placed paragraphs
in place; the structure changes only through the agent.

The docs: [setup](https://docs.blokk.li/modules/composition/setup),
[the site's files](https://docs.blokk.li/modules/composition/site),
[components](https://docs.blokk.li/modules/composition/components),
[CLI](https://docs.blokk.li/cli). This skill is the procedure and the traps.

## 1. Drupal

1. `drush en paragraphs_blokkli_composition`. It brings the paragraph type
   `blokkli_composition` with `field_blokkli_composition_parts` (the placed
   paragraphs) and `field_blokkli_composition_texts` (the words, by key).
2. Allow `blokkli_composition` in the paragraphs fields where compositions may
   go.
3. Restrict `field_blokkli_composition_parts` to the paragraph types that get a
   component for compositions (section 4), e.g. `image` and `link`. Installed,
   it allows every type but compositions.
4. For markup texts (`v-html="texts.intro"`): choose a text format in the texts
   field's settings ("Text format of markup texts"), e.g. `basic_html`. The
   format must use "Limit allowed HTML tags and correct faulty HTML" and allow
   none of `<script>`, `<style>`, `<link>`, `<base>`, `<meta>`, `<iframe>`,
   `<object>`, `<embed>`. Without a format, compositions have plain texts only.
5. The GraphQL server: enable the extension "Paragraphs Blokkli Composition",
   the paragraph type `blokkli_composition` and the field
   `field_blokkli_composition_parts`. The texts come through the main module's
   `paragraphsBlokkliTexts`; their field needs no exposing.
6. The permission "Write blökkli compositions" (`write blokkli compositions`)
   for the roles that may build compositions, next to "Use blökkli AI agent".
7. `auth_secret` is set from the environment, as for the agent
   (blokkli-setup-agent). Without it Drupal makes no tokens, and the agent is
   hidden.
8. With `content_translation`, the module's optional config makes the type
   translatable: the texts field per language, the parts field and the option
   (the structure) shared. Leave it that way.
9. `drush cex`, then update the schema the Nuxt app reads.

**Done when** the schema has `ParagraphBlokkliComposition` with
`fieldBlokkliCompositionParts` and `paragraphsBlokkliTexts`, the mutations
`add_composition` and `update_composition` on `ParagraphsEditMutationState`, and
`compositionSource(uuid: String!)` on `ParagraphsBlokkliEditState`. blökkli's
Drupal module registers the adapter methods from these; the agent's composition
tools need them.

## 2. Nuxt

1. Add the module:

   ```ts [nuxt.config.ts]
   import drupal from '@blokkli/editor/drupal'
   import agent from '@blokkli/editor/agent'
   import composition from '@blokkli/editor/composition'

   export default defineNuxtConfig({
     blokkli: {
       modules: [
         drupal(),
         agent({
           /* … */
         }),
         composition(),
       ],
     },
   })
   ```

2. Make a key pair per environment with `npx blokkli composition keys`. It
   prints `NUXT_BLOKKLI_COMPOSITION_PRIVATE_KEY` and
   `NUXT_PUBLIC_BLOKKLI_COMPOSITION_PUBLIC_KEYS` as `.env` lines. Put each
   environment's pair into its environment, never into the repository.
3. `NUXT_BLOKKLI_AUTH_SECRET` is the agent's, the same value as Drupal's
   `auth_secret`. `keys` doesn't make it.
4. The Content-Security-Policy, if the project sends one:
   - `'style-src-attr': ["'unsafe-inline'"]`, a directive of its own;
   - `style-src` allows the renderer's `<style>` elements: with nuxt-security's
     nonce (`'nonce-{{nonce}}'`) nothing more is needed; without a nonce,
     `'unsafe-inline'`;
   - with nuxt-security, a route rule:
     `'/api/blokkli/composition/**': { security: { xssValidator: false } }`.

**Done when** the running app signs a source. Write `check.composition` with
`<div class="check"><p>Hello</p></div>` and run
`npx blokkli composition compile --url <the app's URL> check.composition`: it
prints a JSON object with an entry per file, named after it: `check.value` is
the signed value, a JSON string with `compiled`, `signature` and `kid`. A source
the compiler refuses prints its errors with the line, not a status code. The
command reads `NUXT_BLOKKLI_AUTH_SECRET` from the environment or the project's
`.env`, and names the cause of a 401, 400, 404 or 503.

## 3. The composition paragraph's component

`components/Paragraph/BlokkliComposition/index.vue` (wherever the project's
paragraph components live):

```vue
<template>
  <div>
    <CompositionRenderer
      v-if="hasValue"
      :value="options.document"
      :children="paragraphs"
      :texts
      field-name="field_blokkli_composition_parts"
      texts-field="field_blokkli_composition_texts"
    />
    <p v-else-if="isEditing">
      An empty composition: ask the assistant to design one.
    </p>
  </div>
</template>

<script lang="ts" setup>
import type { ParagraphBlokkliCompositionFragment } from '#graphql-operations'
import { CompositionRenderer } from '#blokkli/composition/components'

defineProps<ParagraphBlokkliCompositionFragment>()

const { options } = defineBlokkli({
  bundle: 'blokkli_composition',
  chunkName: 'composition',
  options: {
    document: {
      type: 'json',
      label: 'Composition',
      default: '{}',
      dataType: 'composition',
    },
  },
  propsFieldMapping: {
    paragraphs: { type: 'field', name: 'field_blokkli_composition_parts' },
    texts: null,
  },
  editor: {
    previewWidth: 1200,
    addBehaviour: 'no-form',
    disableEdit: true,
  },
})

const isEditing = import.meta.blokkliEditing
const hasValue = computed(() => !!options.value.document?.compiled)
</script>
```

`fragment.graphql` beside it, spread in the project's `paragraph` fragment:

```graphql
fragment paragraphBlokkliComposition on ParagraphBlokkliComposition {
  texts: paragraphsBlokkliTexts {
    key
    value
    processed
  }
  paragraphs: fieldBlokkliCompositionParts {
    ...paragraphsFieldItem
    props {
      ...paragraphImage
      ...paragraphLink
    }
  }
}
```

- **`dataType: 'composition'`** makes the option the composition's: its editor,
  its type, and the paragraph type the placeable types render for.
- **`texts: null`:** each text is a field of its own
  (`field_blokkli_composition_texts:<key>`), which the renderer marks.
- **`processed`** is a markup text's HTML, filtered by Drupal. Without it, a
  markup text renders empty.
- **The source is read-only for editors.** `disableEdit` and
  `addBehaviour: 'no-form'` keep the option form away; the agent writes the
  source.
- **`chunkName: 'composition'`** (optional) with
  `blokkli: { chunkNames: ['global', 'composition'] }` in `nuxt.config.ts`: only
  pages with a composition load the renderer.

## 4. The paragraph types a composition places

A paragraph type is placeable when it's set up in three places; keep them in
step. Without the Nuxt component the compiler refuses the agent's tag; without
the fragment the paragraph renders empty:

| Where   | What                                                                                                                                                    |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Drupal  | `field_blokkli_composition_parts` allows the type.                                                                                                      |
| GraphQL | The composition's fragment spreads the type's fragment in `props`.                                                                                      |
| Nuxt    | A component for the type with `renderFor: [{ parentBundle: 'blokkli_composition' }]`, e.g. `CallToAction/Composition.vue` next to the type's component. |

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

- **One root element, no look of its own.** The composition's class, id and key
  go on the root; the agent's CSS styles it.
- **The tag** is `Paragraph` plus the type in PascalCase: `call_to_action` →
  `<ParagraphCallToAction>`.
- **Its text** is the field of `v-blokkli-editable:<field>`: what the agent
  writes between the tags.
- **Images:** `useCompositionChild()` from `#blokkli/composition/child` gives
  `placement`: `sizes`, the widths per breakpoint, the crop's `ratio`, and
  `priority` for an image above the fold. Pick the image style from it.
- **A root `<a>` or `<button>`** keeps the type out of triggers (a tab's, a
  dialog's), which render inside a `<button>`: intended, since a link inside a
  button is invalid HTML.

## 5. The site's files

`blokkli/composition/` next to `nuxt.config.ts`, all optional, described in
[the site's files](https://docs.blokk.li/modules/composition/site):

- `tokens.ts`: the design tokens as custom properties, the breakpoints for
  `@container`, the `layout` for image sizes, the site's classes (a button, a
  link, rich text). Take the values from the site's CSS; give each token a
  `description` that says what it's for.
- `site.md`: the agent's guide to the site: base styles, where a section sits on
  the page, below which heading level, an example.
- `icons.ts`: the icon names `<Icon>` takes.
- `adapter.ts`: how icons render, the look of the controls of `Slides`, `Dialog`
  and `Compare`, the time zone.
- `components/`: the project's own components
  ([components](https://docs.blokk.li/modules/composition/components)).

## 6. Check

As a user with "Write blökkli compositions", in the editor:

1. No banner at the start: a banner means an http origin or a policy that blocks
   style attributes.
2. Ask the agent for a section with tabs, an image and a link. It appears; its
   texts and the link's label edit inline.
3. Publish, then load the page logged out: the composition shows, the browser's
   console has no Content-Security-Policy violation, and where Nuxt renders the
   page on the server, its HTML has an element with `data-bkc`.
4. With translations: translate the page; the words change, the structure stays.

## Traps

- **http:** browsers verify signatures with WebCrypto, which exists only on
  https (and `localhost`). On http, compositions render nothing.
- **Keys shared between environments:** then a key leaked from staging signs for
  production. One pair each.
- **Content copied between environments** (a database from production to
  staging) doesn't verify there. Either add production's public key to staging's
  `NUXT_PUBLIC_BLOKKLI_COMPOSITION_PUBLIC_KEYS` (a list: every key in it
  verifies), or compile each composition again: its option's editor, the source,
  "Compile again", one at a time, by a user with "Write blökkli compositions".
- **The public keys in a shell:** `export NUXT_PUBLIC_…=[{"kid":…}]` loses the
  double quotes and nothing verifies. Quote the value in single quotes, or use a
  `.env` file.
- **Two CSP symptoms:** blocked style attributes (`style-src-attr`) show a
  banner when the editor starts; blocked `<style>` elements (`style-src`) leave
  the composition without its styles and without a notice: only the console says
  so.
- **400 from the compile route:** nuxt-security's XSS validator (section 2).
- **401:** the token's secret isn't the app's `NUXT_BLOKKLI_AUTH_SECRET`: in the
  editor, Drupal's `auth_secret` differs; with the CLI, its environment or
  `.env` does.
- **404:** the app has no composition module, or the CLI's `--url` is wrong.
- **503:** no private key in this environment.
- **Site classes outside a cascade layer:** their rules then outweigh the
  composition's own. Put them in any named layer (`@layer components { … }`): a
  composition's CSS is unlayered, and unlayered rules win.
- **`icons.ts` imports what Nitro can't resolve:** the compile route loads it on
  the server too. A list, a JSON file or a module's runtime export.
- **A changed list of site classes** needs the compositions that use them to be
  compiled again; changed token values and controls apply at once.
