# Compositions Overview

A composition is a one-off section of a page that no block type fits: a campaign
hero, a timeline, a calculator, a programme with tabs. The
[agent](/modules/agent/overview) builds it from HTML, the site's design tokens,
a set of components (tabs, slides, dialogs, steps, …) and real blocks it places
(images, links). Editors then edit its texts and the blocks it placed, like
anywhere else on the page.

## Who does what

| Who                     | What                                                                                                                                                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The agent               | Writes the composition's **source**: markup, a `<style>`, and <span v-pre>`{{ texts.key }}`</span> where words go. It reads the site's guide first: its tokens, classes, components and placeable types.                        |
| Nuxt's server           | Compiles the source, refuses what isn't allowed (with the line), and signs the **output**.                                                                                                                                      |
| The backend             | Stores the output as a block option, the texts in a translatable field, and the placed blocks in a field of their own. It never parses the output.                                                                              |
| The page                | Verifies the signature, checks the tree again, and renders it.                                                                                                                                                                  |
| Editors and translators | Edit the texts and the placed blocks in place. A text shown in several places (a tab's label that is also its column's heading) is one text: an edit changes them all. The structure and the CSS change only through the agent. |
| Your project (optional) | Defines the tokens, the site's guide, icons, the look of the controls, and components of its own.                                                                                                                               |

## The security model

A composition is markup that a language model wrote. It never becomes code:

- **No scripts, no expressions.** The source has no event handlers, no `v-if` or
  `v-for`, and a `<script setup>` of literal constants only. Interactivity comes
  from the components (a tab list, a slider) and CSS.
- **Confined CSS.** Every selector is prefixed with the composition's scope, and
  its class names are renamed. No `url()`, `@import` or `@font-face`: a
  composition loads nothing.
- **Signed.** Only Nuxt's server can sign, with a private key per environment,
  and only for a user the backend gave a token for compositions.
- **Checked twice.** The page verifies the signature in the browser or on the
  server (WebCrypto), and checks the tree against the same rules as the compiler
  before it renders it. A leaked key or a hole in the compiler still can't put a
  script or an event handler on a page.

What a page rendered once keeps rendering: newer versions of blökkli read every
older output.

## Requirements

- The [Drupal module](/modules/drupal/overview) and its submodule
  `paragraphs_blokkli_composition`, which store compositions. Another adapter
  needs the methods `addComposition`, `updateComposition` and
  `getCompositionSource`, and tokens for the purpose `composition`.
- The [agent module](/modules/agent/overview): it writes the compositions. Pages
  render them without it.
- An https origin: browsers offer WebCrypto only there, and without it they
  can't verify a signature.

## Next steps

- [Setup](/modules/composition/setup): enable the module, the keys, the
  Content-Security-Policy, Drupal, the composition block
- [The Site's Files](/modules/composition/site): tokens, the site's guide,
  icons, the controls' look
- [Components](/modules/composition/components): blökkli's components and your
  own
- [CLI](/cli): make keys, compile sources
