# The typecheck reports a component that a template doesn't know

Proposed 2026-12-31, undecided. From `agent-follow-ups.md`: the approval's panel
used `ApprovalReason` without importing it, and every gate passed (Vue only
warns at runtime: "Failed to resolve component").

## What vue-tsc offers (3.3.5, `@vue/language-core`'s README)

- `checkUnknownComponents` (default `false`): "Check for unknown components."
  Off, the lookup of a tag that is neither imported nor global is the one error
  the codegen suppresses (`codegen/template/element.js`).
- `strictTemplates`: turns it on together with `checkUnknownProps`,
  `checkUnknownEvents`, `checkUnknownDirectives` and `strictVModel`.

Both are `vueCompilerOptions` of a tsconfig. Ours are generated: Nuxt merges a
project's `typescript.tsConfig` into them (`@nuxt/kit`).

## Measured (the options written into the generated tsconfigs, then restored)

| Target           | `checkUnknownComponents` | `strictTemplates` |
| ---------------- | ------------------------ | ----------------- |
| runtime (`src/`) | 16                       | 520               |
| playground       | 19                       | 183               |
| sandbox frontend | 16                       | 345               |
| sandbox control  | 0                        | 1                 |

- A scratch component with an unknown tag was reported: the check works.
- **No component is missing an import today.** Every finding of
  `checkUnknownComponents` is `<Component :is="…">` with a capital C: 21 places
  in 14 files (10 in `src/`, 3 in `playground/`, 1 in `playground-minimal/`,
  which no typecheck covers). Vue's compiler takes both spellings for the
  dynamic component (`compiler-core`:
  `tag === "component" || tag === "Component"`), vue-tsc only the lower-case
  one, so it looks `Component` up as a component of that name.
- With these written in lower case (tried, and reversed): no unknown component
  is left in any target. And vue-tsc checks these dynamic components for the
  first time, which finds three type errors: a `:class` on the field's list in
  `runtime/components/BlokkliField.vue`, and a template ref without a type on a
  dynamic component in `BlokkliProvider.vue` and `PagerList/index.vue`.
- `strictTemplates`: 680 places, 645 of them props that a component doesn't
  declare: `data-test` and other `data-*` attributes (about 500) and native
  listeners (74) that fall through to its root.

## Recommended

1. **`checkUnknownComponents` alone**, in all four apps' `nuxt.config.ts`
   (`typescript.tsConfig.vueCompilerOptions`): the root's, the playground's and
   the sandbox's two. Not `strictTemplates`: it reports what the editor does on
   purpose.
2. **`<component :is>` in lower case** in the 21 places, and the three type
   errors fixed. The alternative, declaring `Component` as a global component,
   would keep them unchecked.
3. A line in the `nuxt-vue` skill: the dynamic component is written in lower
   case, and why.

## To know for the build

- The root typecheck is incremental (`composite`, a build info file in
  `.nuxt/cache/typecheck/`), and a change of `vueCompilerOptions` doesn't
  invalidate it: unchanged files weren't checked again until the file was
  deleted. Delete it once after the change.
- The generated tsconfigs come from `bun run dev:prepare` (root, playground) and
  the ddev daemons (sandbox): `ddev nuxt restart` and
  `ddev nuxt control restart`.
- The trial's rename is a patch in the laptop's scratchpad only; it is 21
  mechanical replacements.
- Verification: `bun run verify`, the check seen failing on a scratch component
  once more, and one full E2E run (the block, field and provider components
  change, though to the compiler it is the same built-in).
