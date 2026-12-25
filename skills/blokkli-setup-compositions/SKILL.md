---
name: blokkli-setup-compositions
description: >-
  Set up compositions in a blökkli 2.x + Drupal project and keep them working:
  one-off sections the agent writes, which Nuxt's server compiles and signs. Use
  when setting up compositions, when making a paragraph type placeable in them,
  when compositions look out of place on the site, when writing or changing a
  composition component, or when a composition shows nothing or no styles, the
  agent has no composition tools or says that the user may not write
  compositions, or the compile route answers 401, 400 or 503.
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
`<ParagraphImage key="hero" />` with their fields beside it, components such as
`<Tabs>`). Nuxt's server compiles it, refuses what isn't allowed, and signs the
output with a private key. Drupal stores the output as a block option, the words
in a translatable field and the placed paragraphs in a paragraphs field. The
page verifies the signature and checks the tree again before it renders. Editors
edit the words and the placed paragraphs in place; the structure changes only
through the agent.

## Tasks

Each task has its own file. Read only the file of the task at hand.

| Task                                    | File                                     | Done when                                                                                                                 |
| --------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Set up compositions                     | [setup.md](setup.md)                     | the CLI signs a source, and the agent builds a composition in the editor without a banner                                 |
| Make a paragraph type placeable         | [placeable-types.md](placeable-types.md) | a source with its tag compiles; in the editor, the placed paragraph renders and its text edits inline                     |
| Make compositions look like the site    | [styling.md](styling.md)                 | the test sources compile with `--strict` without warnings, and a person has compared the agent's sections with the site's |
| Write or change a composition component | [components.md](components.md)           | a source using it compiles and renders; a paragraph on a hidden part shows when selected while editing                    |
| A composition or its compile misbehaves | [troubleshooting.md](troubleshooting.md) | the symptom is gone                                                                                                       |

## What the project owns

| What                                                                    | Where                                                     |
| ----------------------------------------------------------------------- | --------------------------------------------------------- |
| The module `paragraphs_blokkli_composition`, its fields, the permission | Drupal's config                                           |
| The key pair, the auth secret                                           | each environment's variables                              |
| The module, the Content-Security-Policy                                 | `nuxt.config.ts`                                          |
| The composition paragraph's component and fragment                      | `components/Paragraph/BlokkliComposition/`                |
| The placeable paragraph types                                           | per type: Drupal's parts field, the fragment, a component |
| Tokens, site classes, `site.md`, icons, the adapter, own components     | `blokkli/composition/` next to `nuxt.config.ts`           |

## The check

Every task ends with a source that compiles against the running app. Write
`check.composition` (any source the task touches, e.g.
`<div class="check"><p>Hello</p></div>`) and run:

```sh
npx blokkli composition compile --url <the app's URL> --strict check.composition
```

- Run it where the app's `.env` is (or pass that directory as `--cwd`); `--url`
  is how that machine reaches the running app. In DDEV, both are in the web
  container:
  `ddev exec -d <the app's directory> npx blokkli composition compile --url http://localhost:<Nuxt's port> …`.
- It reads `NUXT_BLOKKLI_AUTH_SECRET` from the environment or the project's
  `.env`, and makes its own token from it: it passes even when Drupal's
  `auth_secret` differs.
- It prints a JSON object with an entry per file, named after it: `check.value`
  is the signed value, a JSON string with `compiled`, `signature` and `kid`.
- A refused source prints its errors with their line, and exits 1. `--strict`
  also fails on warnings: a raw value where a token fits, a token that doesn't
  exist.
- A 401, 400, 404, 413 or 503 comes with its cause: see
  [troubleshooting.md](troubleshooting.md).

Then, as a user with "Write blökkli compositions", ask the agent in the editor
for what the task changed. That proves Drupal's secret matches Nuxt's: without a
match, the editor's compile gets a 401.

## Stored compositions follow the code

A page checks a stored composition against the current definitions each time it
renders, and drops what no longer fits, without a notice:

- A removed component or placeable paragraph type, or a component's new required
  prop: the component or paragraph is dropped with everything inside it, texts
  and placed paragraphs included. Whole sections vanish after a deploy.
- A removed prop or slot: its value or content is dropped.
- `render.vue`, the site's CSS and token values apply to every stored
  composition at once. A renamed `data-part` or `data-state` leaves the stored
  CSS matching nothing.

**"Compile again"** compiles a stored source anew with the current definitions,
site classes and key, and measures its images: a user with "Write blökkli
compositions" edits the composition in the editor and clicks it. The overlay
also says whether its signature verifies and its images are measured. One
composition at a time; there's no bulk way.

Definitions only grow. How to change one anyway: [components.md](components.md),
"Changing a component".

## Docs

[Setup](https://docs.blokk.li/modules/composition/setup),
[the site's files](https://docs.blokk.li/modules/composition/site),
[components](https://docs.blokk.li/modules/composition/components),
[CLI](https://docs.blokk.li/cli).
