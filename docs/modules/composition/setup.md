# Setup

Compositions need the [Drupal module](/modules/drupal/overview) and the
[agent](/modules/agent/quick-start), set up first. Then:

1. [Enable the module](#_1-enable-the-module)
2. [Make keys](#_2-make-keys)
3. [Set the auth secret](#_3-set-the-auth-secret)
4. [Allow compositions in the Content-Security-Policy](#_4-the-content-security-policy)
5. [Set up Drupal](#_5-drupal)
6. [Add the composition block](#_6-the-composition-block)
7. [Choose the blocks a composition can place](#_7-blocks-a-composition-places)

## 1. Enable the module

```ts [nuxt.config.ts]
import drupal from '@blokkli/editor/drupal'
import agent from '@blokkli/editor/agent'
import composition from '@blokkli/editor/composition'

export default defineNuxtConfig({
  modules: ['@blokkli/editor'],

  blokkli: {
    modules: [
      drupal(),
      agent({
        // …
      }),
      composition(),
    ],
  },
})
```

The module adds:

- the route `POST /api/blokkli/composition/compile`, which compiles and signs a
  source;
- the block option type `composition` and its editor (the texts, then the
  source);
- the agent's tools and its skill for compositions;
- blökkli's components (`<Tabs>`, `<Slides>`, `<Dialog>`, `<Steps>`, …).

Nothing in your project is required beyond this page. The files in
[`blokkli/composition/`](/modules/composition/site) make compositions look like
your site.

## 2. Make keys

```bash
npx blokkli composition keys
```

It prints a new key pair as two lines for a `.env` file:

```bash
NUXT_BLOKKLI_COMPOSITION_PRIVATE_KEY=MIGHAgEAMBMGByqGSM49…
NUXT_PUBLIC_BLOKKLI_COMPOSITION_PUBLIC_KEYS=[{"kid":"8fc090f6e5b3e88f","spki":"MFkwEwYHKoZIzj0C…"}]
```

- **One pair per environment.** A composition copied from production to staging
  then doesn't verify on staging until it's compiled there, and a key that leaks
  from staging signs nothing that production renders.
- **The private key stays on the server.** Nuxt reads it into the private
  runtime config; only the compile route uses it. Never commit it.
- **Nothing goes in `nuxt.config.ts`.** By Nuxt's `NUXT_` and `NUXT_PUBLIC_`
  rule, the lines fill `runtimeConfig.blokkli.composition.privateKey` and
  `runtimeConfig.public.blokkli.composition.publicKeys`, which the module
  declares.
- **The public keys are a JSON list.** A `.env` file takes the line as printed.
  In a shell, quote it with single quotes: unquoted, the shell removes the
  double quotes, and no signature verifies.

**To rotate a key,** make a new pair, replace the private key, and add the new
public key to the list. Keep the old one in the list: what it signed still
verifies.

**To revoke a key,** put its `kid` in the public runtime config:

```ts [nuxt.config.ts]
export default defineNuxtConfig({
  runtimeConfig: {
    public: {
      blokkli: {
        composition: {
          revokedKeys: ['8fc090f6e5b3e88f'],
        },
      },
    },
  },
})
```

A composition signed with a revoked key renders without its CSS, and the editor
says why. Someone who may write compositions edits it and clicks "Compile
again": it's compiled anew and signed with the current key.

## 3. Set the auth secret

The compile route signs only for a user the backend gave a token for
compositions. The tokens are signed with the secret the agent uses too:

```bash
NUXT_BLOKKLI_AUTH_SECRET=…
```

Any random string, for example from `openssl rand -hex 32`, the same as Drupal's
`auth_secret` (see
[the agent's setup](/modules/agent/quick-start#drupal-adapter)). It fills
`runtimeConfig.blokkli.authSecret`. Drupal may read it from a variable of
another name: the values must match. If the agent works, it's set.

## 4. The Content-Security-Policy

A composition renders style attributes (`style="--i: 3"`, a value per element)
and `<style>` elements (its CSS, one per composition). A policy with none of
`default-src`, `style-src`, `style-src-elem` and `style-src-attr` restricts no
styles: nothing to change. Under a strict policy such as the one in
[Security](/security#content-security-policy):

- **`style-src-attr 'unsafe-inline'`** allows the style attributes. It's a
  directive of its own: next to a nonce in `style-src`, browsers ignore
  `'unsafe-inline'` there. An attribute only styles its own element.
- **`style-src`** must allow the `<style>` elements. With nuxt-security's nonce,
  nothing more is needed: nuxt-security adds the nonce to every `<style>` on the
  server, and in the browser the renderer gives its elements the page's nonce.
  Without a nonce, `style-src` needs `'unsafe-inline'`.
- **nuxt-security's XSS validator** refuses a source (it's markup): turn it off
  for the compile route.

```ts [nuxt.config.ts]
export default defineNuxtConfig({
  security: {
    headers: {
      contentSecurityPolicy: {
        'style-src': ["'self'", "'nonce-{{nonce}}'"],
        'style-src-attr': ["'unsafe-inline'"],
        // …
      },
    },
  },

  routeRules: {
    '/api/blokkli/composition/**': { security: { xssValidator: false } },
  },
})
```

When the editor starts, it checks both conditions it can see. A banner says when
the policy blocks style attributes, or when the origin isn't https (no
WebCrypto, so no signature can be verified).

## 5. Drupal

1. **Enable** `paragraphs_blokkli_composition`
   ([Drupal Submodules](/modules/drupal/configuration#paragraphs-blokkli-composition)),
   after updating `paragraphs_blokkli` and running its updates (`drush updb`,
   then `drush cex`). It adds the paragraph type `blokkli_composition` and its
   fields:
   - `field_blokkli_composition_parts`: the paragraphs a composition places;
   - `field_blokkli_composition_texts`: its words, by key and language.
2. **Allow the type** `blokkli_composition` in the paragraphs fields where
   compositions may go.
3. **Restrict the parts field** to the types your frontend renders inside a
   composition (see [step 7](#_7-blocks-a-composition-places)), before exposing
   it. Installed, it allows every type but compositions (`negate`), which
   graphql_core_schema doesn't read: it types the field as compositions, and the
   fragment of a placed block fails validation.
4. **Markup texts** (`v-html="texts.intro"`) need a text format, chosen in the
   texts field's settings ("Text format of markup texts"), for example
   `basic_html`. The format must use the filter "Limit allowed HTML tags and
   correct faulty HTML" and allow no `<script>`, `<style>`, `<link>`, `<base>`,
   `<meta>`, `<iframe>`, `<object>` or `<embed>`. Without a format, compositions
   have plain texts only.
5. **The GraphQL server:** enable the extension "Paragraphs Blokkli
   Composition", the paragraph type `blokkli_composition` and the field
   `field_blokkli_composition_parts`. Then `drush cr` (the schema's cache
   doesn't notice a changed field) and update the schema your app reads.
   blökkli's Drupal module finds the composition mutations and the
   `compositionSource` query in the schema and registers the adapter methods
   that the agent's tools need.
6. **The permission** "Write blökkli compositions"
   (`write blokkli compositions`), for the roles that may build compositions.
   They need "Use blökkli AI agent" too. Drupal gives a token for compositions
   only to them. The agent has the composition tools for every user: for one
   without the permission, the tools that write refuse, and the agent says that
   it can't build a custom section for them.
7. **With `paragraphs_type_permissions`,** grant `blokkli_composition` the
   permissions your other types have: "View" to every role that sees pages
   (anonymous too), "Create", "Update" and "Delete" to the editing roles.
   Without "View", visitors see no composition.

With `content_translation`, the module's optional config makes the type
translatable: the texts are per language, the structure and the placed
paragraphs are shared.

## 6. The composition block

A block component for the paragraph type `blokkli_composition`, with an option
of the data type `composition` and `CompositionRenderer`:

::: code-group

```vue [components/Paragraph/BlokkliComposition/index.vue]
<template>
  <div>
    <CompositionRenderer
      v-if="hasValue"
      :value="options.document"
      :children="paragraphs"
      :texts
      :at-top="index === 0 && !parentType"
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

const { options, index, parentType } = defineBlokkli({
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
    // Each text is a field of its own (`field_blokkli_composition_texts:<key>`).
    texts: null,
  },
  editor: {
    icon: 'bk_mdi_dashboard',
    previewWidth: 1200,
    addBehaviour: 'no-form',
    disableEdit: true,
  },
})

const isEditing = import.meta.blokkliEditing
const hasValue = computed(() => !!options.value.document?.compiled)
</script>
```

```graphql [components/Paragraph/BlokkliComposition/fragment.graphql]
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

:::

- **Spread the fragment** in your `paragraph` fragment
  ([GraphQL Fragments](/modules/drupal/graphql#_2-the-paragraph-union-fragment)).
- **`texts`:** `value` is a plain text's words; `processed` is a markup text's
  HTML, filtered by Drupal with the field's format. A markup text without
  `processed` renders empty.
- **`props`** spreads the fragment of each type a composition can place.
- **Editors don't edit the source.** `disableEdit` and `addBehaviour: 'no-form'`
  keep the option form away; the agent builds and changes compositions. The
  option's editor shows the texts and the source, read-only.
- **The frame:** the element around the renderer is the container that `frame`
  in `tokens.ts` describes
  ([The Site's Files](/modules/composition/site#tokens-ts)). When an option
  picks it (a global `width`), render the container for its value and pass the
  value: `:frame="options.width"`.
- **At the top of the page:** `:at-top` when the composition is the first block
  of the page's field. The images in its first screen then load with the page,
  the largest with `fetchpriority="high"`; without it, all load lazily.
- **Where its images are measured:** when the agent writes a composition, the
  editor renders it on the entity's own page in the
  [measuring mode](/components/BlokkliProvider#edit-state), in the field it sits
  in. Render that `<BlokkliField>` even when the field is empty: no `v-if`
  around it. A composition inside another block isn't measured.
- **What the editor's checks flag:** once a composition is saved, the agent's
  tool runs the site's [analyzers](/adapter/getAnalyzers) on it and tells the
  agent what they flag in it, such as a text with too little contrast. With
  `axeAnalyzer()`, every axe rule applies inside a composition. Nothing to set
  up: without analyzers, nothing is checked.
- **`chunkName: 'composition'`** is optional: with `'composition'` in
  [`chunkNames`](/configuration#chunknames), the renderer and the signature
  check load only on pages that have a composition.

## 7. Blocks a composition places

A composition places real paragraphs: an image with its media, a link with its
target. The agent places each as a tag, `<ParagraphImage key="hero" />`, and
sets its fields beside the source, by key and field name, the way it adds any
paragraph. The tag is `Paragraph` and the type's name in PascalCase
(`call_to_action` → `<ParagraphCallToAction>`). A type is placeable when it's
set up in three places:

| Where   | What                                                                                                       |
| ------- | ---------------------------------------------------------------------------------------------------------- |
| Drupal  | The parts field `field_blokkli_composition_parts` allows the type.                                         |
| GraphQL | The composition's fragment spreads the type's fragment in `props`.                                         |
| Nuxt    | A component for the type inside compositions, with `renderFor: [{ parentBundle: 'blokkli_composition' }]`. |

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

- **One root element.** The composition's class, id and key go on it: the
  agent's CSS styles it like any element. Give it no look of its own, except
  that an image fills it (below). A root that is a component (`<NuxtLink>`, your
  site's link component) renders an element the template doesn't show: name it
  with `rootTag: 'a'` in `defineBlokkli()`. Without it, the build warns.
- **The fields the agent sets:** the reference and link fields, and the one text
  field the component marks with `v-blokkli-editable` (a link's label). Editors
  edit that text in place, and translators translate it. A component that edits
  more than one field gets no text from the agent, and the build warns.
- **Where it's placed:** `useCompositionChild()` from
  `#blokkli/composition/child` returns its `key` and, for an image, its
  `placement`: how wide it's shown, from its box as the editor measured it when
  the agent wrote the composition, in the frame around the composition in
  `tokens.ts`. A composition without a measurement (one the CLI compiled, or one
  inside another block) gets the frame's width, and its images load lazily.
  - `sources`: a crop each, the widest windows first. Each has `media` (none on
    the last), `sizes`, `ratio` (width over height of the crop; none where the
    box takes the image's height) and `minWidth` and `maxWidth`, the narrowest
    and widest it's shown at.
  - `sizes`: for every window width, for an `<img>` without crops.
    `sizesFor(fileRatio)` is the same for an uncropped file of that shape: where
    the box is narrower than the file, `object-fit: cover` shows the file wider
    than the box, so it loads wider.
  - `eager` and `priority`: the image is in the first screen of a composition at
    the top of the page (`:at-top`). Load it with the page; the largest gets
    `fetchpriority="high"`.
- **Its files,** in one of two ways:
  - Image styles that only scale (Drupal's derivatives): an `<img>` with every
    derivative in `srcset`, and `sizesFor()` with the file's shape as `sizes`.
  - An image service that crops (Rokka, imgix): a `<picture>` with a `<source>`
    per `placement.sources`, each with its `media`, its `sizes` and URLs from
    `minWidth` to `maxWidth` (and per density) cropped at its `ratio`, the
    `<img>` inside it for browsers without `<picture>`.
- **An image fills its root:** the agent's CSS sizes the root, and its guide
  promises that the image covers it, cropped around the media's focal point.
  - The `<img>` gets
    `display: block; width: 100%; height: 100%; object-fit: cover`, as utility
    classes or in a cascade layer, so the composition's CSS can change it
    (`contain` for a logo).
  - `object-position` at the focal point, where the media have one.
  - `width` and `height` of the file (on a `<source>`, of its crop): its space
    is reserved before it loads.
- **A root `<a>` or `<button>`** keeps the type out of a tab's or a dialog's
  trigger: a link can't go inside a button.

The agent learns the placeable types from these components: blökkli reads their
tag, their text field, their root and their template's elements and classes with
Vue's template parser.

## Several sites

One Nuxt app for several Drupal sites, each with a database of its own:

- **[Step 5](#_5-drupal) on each site:** the updates, the module, the config and
  the permissions, on every site's database (`drush --uri=<site> …`).
- **One secret:** every site's `auth_secret` equals the app's
  `NUXT_BLOKKLI_AUTH_SECRET`. On a site with another one, the editor's compile
  gets a 401.
- **One [`tokens.ts`](./site#tokens-ts)** for every site:
  - a token's `property` must be a custom property every site's theme sets; its
    value then differs per site. Where a theme inlines its value (`rounded-box`
    compiled to `var(--theme-radius-box, 0)`, with no `--radius-box`), name the
    site's property in `propertyValue`: `'var(--theme-radius-box, 0)'`;
  - `cssValue` is one site's value: the compiler's warnings about raw values
    compare with it only.
- **Look at each site:** compositions on every site's theme, not only the main
  one. What differs per site (corners, a font scale) only shows there.

## Troubleshooting

| What you see                                                  | Why                                                                                                  | What to do                                                                              |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| The agent says the user may not write compositions            | The user lacks "Write blökkli compositions"                                                          | The permission ([step 5](#_5-drupal))                                                   |
| The agent has no composition tools                            | The schema lacks the module's mutations and query                                                    | The GraphQL extension and the schema ([step 5](#_5-drupal))                             |
| "Its signature doesn't verify" in the editor; nothing renders | No public key of this environment matches: the composition was signed elsewhere, or the keys changed | Add the key to the list, or "Compile again" in its source                               |
| "Signed with a revoked key"; it renders without styles        | Its `kid` is in `revokedKeys`                                                                        | "Compile again" in its source                                                           |
| "Comes from a newer version of the editor"                    | The tab is older than a deploy                                                                       | Reload the page                                                                         |
| "Only shown on an https address"                              | No WebCrypto on an http origin                                                                       | Use https (`localhost` counts as secure)                                                |
| It renders without its styles, without a notice               | `style-src` blocks the `<style>` elements; the browser's console shows the violation                 | A nonce or `'unsafe-inline'` in `style-src` ([step 4](#_4-the-content-security-policy)) |
| Vue warns of a hydration mismatch of its ids                  | A component above it is async on the server only: `<NuxtPageDependency>` before 1.2.1                | Update it                                                                               |
| The compile route answers 401                                 | The token's secret isn't the app's                                                                   | `NUXT_BLOKKLI_AUTH_SECRET` equals Drupal's `auth_secret`                                |
| It answers 400 for every source                               | nuxt-security's XSS validator                                                                        | The route rule ([step 4](#_4-the-content-security-policy))                              |
| It answers 503                                                | No private key                                                                                       | `NUXT_BLOKKLI_COMPOSITION_PRIVATE_KEY` ([step 2](#_2-make-keys))                        |
| The agent says the images "weren't measured"                  | The page's field isn't rendered when it's empty, or the page doesn't load in the measuring mode      | Render the field always ([step 6](#_6-the-composition-block)); then "Compile again"     |
| It answers 500                                                | The app failed: the message names the cause in dev, the server log in production                     | Fix the cause, often a missing package                                                  |
