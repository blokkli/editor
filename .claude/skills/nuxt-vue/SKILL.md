---
description: Rules when creating or editing Vue components
---

# Nuxt + Vue Developer

## General

- **blökkli itself (`src/`):** there are NO auto-imports, so all composables
  **MUST** be imported from `#imports`. A module can't rely on them: the apps
  that use it may turn them off.
- **The sandbox's apps (`sandbox/frontend/`, `sandbox/control/`) use Nuxt's
  auto-imports.** Don't import what Nuxt imports: Vue's and Nuxt's APIs, the
  modules' composables, components, `app/composables/`, `app/utils/`,
  `shared/utils/` and, on the server, h3 and `server/utils/`. Types, npm
  packages, Node's modules and blökkli's internal aliases (`#blokkli/...`) are
  still imported, and so is what the control app uses from the frontend. Helpers
  go into `app/utils/`, not next to a component: Nuxt registers every file in
  `app/components/` as a component.
- **ALWAYS** use `useTemplateRef` when referencing elements or components from
  `<template>`!!
- Prefer passing primitives as props for components that deal with exactly one
  type, for example: `defineProps<MyItemType>()` instead of
  `defineProps<{ item: MyItemType }>()` or
  `defineProps<{ title: string; text: string }>()`. The parent can then use
  `<MyComponent v-bind="item" />` to spread the properties of the type as props.

## Component File Structure

- Generally: Components should always be `index.vue` in a folder, e.g.
  `MyComponent/index.vue` instead of `MyComponent.vue`.
- Component can and should be nested. Without auto-imports (see above), the
  components need to be imported as needed. A tag that a template doesn't know
  fails the typecheck (`checkUnknownComponents`): "Property 'Foo' does not exist
  on type '{}'". In the browser, Vue would only warn and render nothing.
- The dynamic component is `<component :is="…">`, in lower case. Vue's compiler
  takes `<Component>` too, but vue-tsc reports it as an unknown component and
  checks neither its props nor its ref. A template ref on one whose `:is` is a
  tag's name needs its type: `useTemplateRef<HTMLElement>('list')`.

## Using watchers

Watchers can create hard to understand code flow and there is almost always a
better way to implement that. You need a very good reason to be using watchers.
If a watcher is really needed, prefer usign `watch` over `watchEffect`.

## Excessive `defineExpose` usage

Exposing component internals via `defineExpose` is often a symptom of an
underlying architecture problem and can be seen as a "dirty workaround". There
are valid use cases, so doing that is not forbidden, but it needs a very good
reason.

## Events on an ancestor

Between two listeners of one event from the user, microtasks run. What a child's
handler does after `await nextTick()` (a render, a `focus()`) has happened by
the time an ancestor's handler for the same click runs, and the clicked element
may no longer be in the document. An ancestor that has to see the state from
before the click listens in the capture phase (`@click.capture`).

## Props

- Prefer using props over `provide`/`inject`. Dependency injection should
  **ONLY** be used for truly "global" objects or state, such as `useBlokkli`.
- **ALWAYS** use the same-name shorthand syntax when the bound variable matches
  the prop name: `<MyComponent :can-submit />` instead of
  `<MyComponent :can-submit="canSubmit" />`. This applies even when the
  attribute is kebab-case and the variable is camelCase (`:insertions-only`
  binds `insertionsOnly`). Only write the explicit `="..."` form when the value
  is an expression or a differently-named variable.

## Styling Components

### Utility classes in templates (preferred)

Use Tailwind utility classes directly in `class="..."` attributes for simple
styles. A build-time mangling system renames them (e.g., `flex` → `_bk_flex`) so
they never collide with host project styles. See the **styles** skill for the
available Tailwind config (custom spacing, colors, etc.).

In a `:class` binding, the mangling only renames string literals: write
`:class="isHidden ? 'invisible' : ''"` or `:class="{ 'invisible': isHidden }"`.
An unquoted object key (`{ invisible: isHidden }`) stays as it is, and the class
silently doesn't apply.

### `<style lang="postcss">` blocks

Use `<style lang="postcss">` for CSS that can't be expressed as utility classes:
complex selectors, container queries, pseudo-elements, styling `v-html` content,
etc. These blocks support full `@apply`, `theme()`, and nesting — they are
pre-processed through blökkli's PostCSS pipeline at build time, so consumers
receive plain CSS.

**When to use `<style>` vs utility classes:**

- Simple layout, spacing, colors → utility classes in template
- Nested selectors, pseudo-elements, container queries, `v-html` styling →
  `<style lang="postcss">`
- Selectors in `<style>` should use `bk-*` class names

### `tw()` marker function

When referencing utility class names in `<script>` sections (e.g.,
`classList.add(...)`, computed class strings), wrap them in `tw()` so the
mangling system can find and rename them:

```ts
import { tw } from '#blokkli/helpers/tw'
element.classList.add(tw('flex pt-5'))
```

### Legacy CSS partials

Some components still have their CSS in separate files under `css/partials/`.
When modifying these components, consider migrating the CSS into the component
using utility classes and `<style lang="postcss">`, then removing the `@import`
from `css/index.css`.
