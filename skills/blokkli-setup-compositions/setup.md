# Setting up compositions

Once per project, in this order: Drupal, Nuxt, the composition paragraph's
component, the environments, then the check in the editor. Placed paragraphs
come after: [placeable-types.md](placeable-types.md).

## 1. Drupal

1. Update `paragraphs_blokkli` and run its updates (`drush updb`, then
   `drush cex`), then `drush en paragraphs_blokkli_composition`. It brings the
   paragraph type `blokkli_composition` with `field_blokkli_composition_parts`
   (the placed paragraphs) and `field_blokkli_composition_texts` (the words, by
   key).
2. Allow `blokkli_composition` in the paragraphs fields where compositions may
   go.
3. Restrict `field_blokkli_composition_parts` to the placeable paragraph types
   ([placeable-types.md](placeable-types.md)), e.g. `image` and `link`, before
   step 5. Installed, it allows every type but compositions (`negate`), which
   graphql_core_schema doesn't read: it types the field
   `[ParagraphBlokkliComposition]`, and the fragments of placed paragraphs fail
   validation.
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
   With `paragraphs_type_permissions`, `blokkli_composition` gets the
   permissions the other types have: "view" for every role that sees pages
   (anonymous too), "create", "update" and "delete" for the editing roles.
   Without "view", visitors see no composition.
7. `auth_secret` is set from the environment, as for the agent
   (blokkli-setup-agent). Without it Drupal makes no tokens, and the agent is
   hidden.
8. With `content_translation`, the module's optional config makes the type
   translatable: the texts field per language, the parts field and the option
   (the structure) shared. Leave it that way.
9. `drush cex`, `drush cr` (the GraphQL schema's cache doesn't notice a changed
   field), then update the schema the Nuxt app reads.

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

2. `npx blokkli composition keys` prints a key pair as two `.env` lines:
   `NUXT_BLOKKLI_COMPOSITION_PRIVATE_KEY` and
   `NUXT_PUBLIC_BLOKKLI_COMPOSITION_PUBLIC_KEYS`. One pair per environment
   (section 4), never in the repository. They fill
   `runtimeConfig.blokkli.composition.privateKey` and
   `runtimeConfig.public.blokkli.composition.publicKeys` (Nuxt's `NUXT_` and
   `NUXT_PUBLIC_` rule): `nuxt.config.ts` needs nothing.
3. `NUXT_BLOKKLI_AUTH_SECRET` (`runtimeConfig.blokkli.authSecret`) is the
   agent's, the same value as Drupal's `auth_secret`. Drupal may read a variable
   of another name; the values must match. `keys` doesn't make it.
4. The Content-Security-Policy, if the project sends one with any of
   `default-src`, `style-src`, `style-src-elem` or `style-src-attr` (without
   them, nothing to change):
   - `'style-src-attr': ["'unsafe-inline'"]`, a directive of its own;
   - `style-src` allows the renderer's `<style>` elements: with nuxt-security's
     nonce (`'nonce-{{nonce}}'`) nothing more is needed; without a nonce,
     `'unsafe-inline'`;
   - with nuxt-security, a route rule:
     `'/api/blokkli/composition/**': { security: { xssValidator: false } }`.

**Done when** the CLI signs a source against the running app (SKILL.md, "The
check"). It makes its own token, so whether Drupal's `auth_secret` matches only
shows in section 5.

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
- **The frame:** the element around the renderer is the container `frame` in
  `tokens.ts` describes (styling.md). When an option picks it (a global
  `width`), add it to `globalOptions`, render the container for its value and
  pass the value: `:frame="options.width"`.
- **`:at-top`:** the composition is the first paragraph of the page's field. The
  images in its first screen load with the page, the largest with
  `fetchpriority="high"`; without it, all load lazily.
- **Measuring:** when the agent writes a composition, the editor measures its
  images' boxes on the entity's own page (`?blokkliMeasure=<uuid>`, rendered in
  the browser), in the field the composition sits in. That `<BlokkliField>`
  renders even when the field is empty: no `v-if` around it. A composition
  inside another paragraph isn't measured.
- **`chunkName: 'composition'`** (optional) with
  `blokkli: { chunkNames: ['global', 'composition'] }` in `nuxt.config.ts`: only
  pages with a composition load the renderer.
- **`props`** spreads the fragment of each placeable type; until there are any,
  leave `props` out.

## 4. The environments

- **One key pair each.** A key leaked from staging then signs nothing that
  production renders.
- **The public keys are a JSON list.** A `.env` file takes the line as printed.
  In a shell, quote the value in single quotes:
  `export NUXT_PUBLIC_…=[{"kid":…}]` loses the double quotes, and nothing
  verifies.
- **Rotate:** make a new pair, replace the private key, add the new public key
  to the list and keep the old one: what it signed still verifies.
- **Revoke:** put the key's `kid` in
  `runtimeConfig.public.blokkli.composition.revokedKeys`. Its compositions
  render without their CSS until someone with "Write blökkli compositions" opens
  each one's source and clicks "Compile again".
- **Content copied between environments** (production's database to staging)
  doesn't verify there. Add production's public key to staging's list (every key
  in it verifies), or compile each composition again, one at a time.

## 5. The check in the editor

As a user with "Write blökkli compositions":

1. No banner at the start: a banner means an http origin or a policy that blocks
   style attributes ([troubleshooting.md](troubleshooting.md)).
2. Ask the agent for a section with tabs. It appears; its texts edit inline.
   This proves Drupal's `auth_secret` matches Nuxt's secret: otherwise the
   compile gets a 401.
3. Publish, then load the page logged out: the composition shows, the browser's
   console has no Content-Security-Policy violation, and where Nuxt renders the
   page on the server, its HTML has an element with `data-bkc`.
4. With translations: translate the page; the words change, the structure stays.

**Done when** all four hold. Next: [placeable-types.md](placeable-types.md) for
images and links, [styling.md](styling.md) for the site's look.

## Several sites

One Nuxt app for several Drupal sites, each with a database of its own:

- **Section 1 on each site:** the updates, the module, the config and the
  permissions, on every site's database (`drush --uri=<site> …`). **Done when**
  each site's schema passes section 1's check.
- **One secret:** every site's `auth_secret` equals the app's
  `NUXT_BLOKKLI_AUTH_SECRET`. On a site with another one, the editor's compile
  gets a 401.
- **One `tokens.ts`** for every site:
  - a token's `property` must be a custom property every site's theme sets; its
    value then differs per site. Where a theme inlines its value (`rounded-box`
    compiled to `var(--theme-radius-box, 0)`, with no `--radius-box`), name the
    site's property in `propertyValue`: `'var(--theme-radius-box, 0)'`;
  - `cssValue` is one site's value: the compiler's warnings about raw values
    compare with it only.
  - `site.md` says what differs per site (corners rounded on some).
- **Section 5 on each site,** and the loop's comparison (styling.md, "The
  loop"): what differs per site (corners, a font scale) only shows there.
