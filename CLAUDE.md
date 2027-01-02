# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with
code in this repository.

## SKILLS!!!

You have SEVERAL skills available that you MUST use!!

- **nuxt-vue** => **MUST** use when creating or editing Vue component
- **adapter** => Use when working with the blökkli edit adapter
- **agent** => Use when working on ./src/modules/agent code !!!
- **drupal** => Use when working on ./src/modules/drupal code !!!
- **icon** => Use when you need to use an icon for the `<Icon>` component
- **styles** => Use when you need to write CSS for the editor
- **translations** => Use when you add new translations or are tasked to
  translate!
- **typecheck** => Use when you need to check Typescript types!
- **changelog** => Use when creating changelog entries for a new release
- **e2e-testing** => Use when writing, debugging, or running the Playwright E2E
  tests (`test/e2e-drupal/`, against Drupal sandboxes)
- **agent-e2e-testing** => Use when writing or debugging tests under
  `test/e2e-drupal/features/agent/` (mock-provider scripts, tool-bypass tests)
- **sandbox** => Use when working on `sandbox/` or `.ddev/`: how the Drupal
  site, its Nuxt app, the control app and the sandboxes are set up
- **composition** => Use when working on `./src/modules/composition` or
  `paragraphs_blokkli_composition`: the compiler, renderer, mechanics, the
  agent's composition tools, composition texts and fixtures

## NON-NEGOTIABLE RULES (READ THIS EVERY TIME)

### NEVER rename in a re-export. Don't add one-off re-exports.

**Renamed re-exports are always wrong.** Do NOT write
`export type { Foo as Bar } from './x'` — it fragments the canonical name,
confuses jump-to-definition, and creates two names for the same thing.

**Don't sprinkle one-off re-exports into unrelated files.** Adding a single
`export type { Foo } from '...'` to `types/index.ts` just to make it "feel
complete" is noise — especially if nothing actually consumes the re-export. Make
consumers import from the canonical source.

**Real barrels are fine.** A file like `src/runtime/editor/components/index.ts`
that groups a set of genuinely related symbols for ergonomic import is a
legitimate pattern — that's what barrels are for. The rule above is about
gratuitous re-exports, not all re-exports.

Test: if you can't say a one-line reason the re-export belongs there (beyond
"it's convenient"), don't add it.

### Typechecks: use the package.json scripts. NEVER `bunx vue-tsc ...`.

The dedicated package.json scripts ARE the typecheck:

```bash
bun run typecheck:build       # build/module code  (.nuxt/tsconfig.node.json)
bun run typecheck:runtime     # runtime client code (.nuxt/tsconfig.app.json)
bun run typecheck:server      # server code (.nuxt/tsconfig.server.json)
bun run typecheck:playground  # playground app (playground/.nuxt/tsconfig.app.json)
bun run typecheck:sandbox-frontend  # sandbox/frontend, test/e2e-drupal (.nuxt from ddev)
bun run typecheck:sandbox-control   # sandbox/control (its .nuxt comes from ddev)
bun run typecheck             # runs all six
```

Never improvise a `vue-tsc --project tsconfig.something.json` call. The
project's tsconfigs live under `.nuxt/`, not at the repo root, and the scripts
already encode the right paths. See the `/typecheck` skill for which targets
apply to which files.

## Project Overview

blökkli is an interactive page editor/builder for Nuxt that integrates with any
backend through an adapter pattern. It's a Nuxt module that provides a WYSIWYG
editing experience with drag-and-drop, inline editing, and extensive
customization options.

**Key architectural concept**: blökkli is the editor only - it does not manage
data. All mutations (add, delete, move, options) are delegated to an adapter
implementation.

## Common Commands

### Development

```bash
bun run dev                    # Start the mock playground dev server (host)
bun run dev:minimal            # Start minimal playground
bun run dev:prepare            # Prepare dev environment (stub build)
bun run dev:build              # Generate static playground
bun run dev:start              # Serve static playground build
bun run drupal:schema          # Dump the local Drupal site's schema (in ddev)
```

**Note:** During development, the dev servers are always running with hot module
replacement: the mock playground on the host, the sandbox's Nuxt app as a ddev
daemon. Do NOT start a dev server to verify changes - it's already running and
will automatically reload. Same for styles, no need to build styles.

**Do NOT verify changes in the browser (Playwright) unless explicitly asked.**
For UI/editor changes, running the targeted typechecks and the formatter
(`bun run format`, which runs oxfmt) is enough by default - only reach for the
browser when the user asks you to test/verify it there.

### Building & Packaging

```bash
bun run prepack                # Build module for distribution
bun run styles:build           # Build PostCSS styles
bun run styles:watch           # Watch and rebuild styles
```

### Testing & Quality

**`bun run verify` is THE verification command — use it instead of running
individual gates by hand.**

```bash
bun run verify                 # format:fix, lint:fix, untranslated texts,
                               # all 6 typechecks,
                               # phpcs and phpstan (Drupal's custom modules),
                               # unit tests. Does NOT run e2e (and says so).
bun run verify -- e2e-drupal   # E2E against Drupal sandboxes (host, ddev running)
bun run verify -- <gate>       # One gate only: format, lint, texts,
                               # typecheck, typecheck:runtime (etc.), php, unit,
                               # e2e-drupal
bun run verify -- ci           # What GitHub runs (.github/workflows/ci.yml):
                               # checks instead of fixes, fails instead of
                               # skipping
bun run test:unit:watch        # Unit tests in watch mode
```

Rules:

- The script writes the FULL output of every gate to
  `tmp/verify-output/<timestamp>.txt` and prints that path at the end. When a
  gate fails, **READ THAT LOG FILE** — do NOT re-run gates piped through
  `tail`/`grep`; that loses output and wastes minutes per re-run.
- All gates must pass before declaring work verified. Without an argument, e2e
  is NOT included — run it explicitly when editor behavior or E2E specs changed.

### Documentation

```bash
bun run docs:dev               # Start VitePress docs dev server
bun run docs:build             # Build documentation
bun run docs:preview           # Preview built docs
```

### Specialized Scripts

```bash
bun run texts                  # Sync translation PO/JSON files (see /translations skill)
bun run material-icons         # Regenerate used-icons list (see /icons skill)
bun run blokkli <module> <cmd> # blökkli's CLI (src/cli/), e.g. `composition compile`
```

## Architecture Overview

### Aliases

Custom TypeScript path aliases are defined in `.nuxt/tsconfig.app.json`. Here
are all custom aliases mapped to their repository-relative paths:

**blökkli Module:**

- `#blokkli-build` → `.nuxt/blokkli` - Generated build artifacts (types, runtime
  definitions)
- `#blokkli/editor/adapter` → `src/runtime/adapter` - Adapter interface and
  types
- `#blokkli/analyzer` →
  `src/runtime/components/Edit/Features/Analyze/analyzers` - Content analyzer
  definitions
- `#blokkli/components` → `src/runtime/components/Edit` - Edit mode components
  (features, UI)
- `#blokkli/constants` → `src/runtime/constants` - Runtime constants
- `#blokkli/helpers` → `src/runtime/helpers` - Runtime utilities and providers
- `#blokkli/editor/plugins` → `src/runtime/blokkliPlugins` - Plugin definitions
- `#blokkli/runtime-helpers` → `src/runtime/helpers/runtimeHelpers` - Specific
  runtime helper utilities
- `#blokkli/types` → `src/runtime/types` - Runtime type definitions

**Nuxt & Generated:**

- `#app` → `node_modules/nuxt/dist/app` - Nuxt app composables and utilities
- `#build` → `.nuxt` - Nuxt build directory
- `#components` → `.nuxt/components` - Auto-imported components
- `#imports` → `.nuxt/imports` - Auto-imported composables
- `#vue-router` → `node_modules/vue-router` - Vue Router

**GraphQL (Drupal module):**

- `#nuxt-graphql-middleware` → `.nuxt/nuxt-graphql-middleware` - GraphQL
  middleware runtime
- `#graphql-operations` → `.nuxt/graphql-operations` - Generated GraphQL
  operations

**Playground & Shared:**

- `~` or `@` → `playground/app` - Playground app directory
- `~~` or `@@` → `.` - Repository root
- `~~/helpers` → `playground/helpers` - Playground helper utilities
- `#shared` → `shared` - Shared code between runtime/build
- `#mock` → `playground/app/mock` - Mock adapter implementation

### Module Structure

```
src/
├── module.ts                  # Main Nuxt module definition
├── module/                    # Module build-time logic
│   ├── ModuleHelper.ts        # Helper for module operations
│   ├── ModuleContext.ts       # Build context management
│   └── templates/             # Code generation templates
├── runtime/                   # Runtime code (client-side)
│   ├── adapter/               # Adapter interface definition
│   ├── components/            # Vue components
│   ├── composables/           # Vue composables
│   ├── helpers/               # Runtime utilities and providers
│   └── types/                 # TypeScript types
├── Collector/                 # Build-time collectors (Icons, Features, Blocks)
├── modules/                   # Sub-modules (Drupal integration)
├── buildPlugin/               # Vite/Rollup build plugins
├── themes/                    # Editor themes
└── translations/              # UI translation files
```

### Key Architectural Patterns

#### 1. Adapter Pattern

The adapter (`src/runtime/adapter/index.ts`) is the integration interface. It
defines ~50+ methods that backends implement to handle mutations, load state,
search, etc. The Drupal adapter is the reference implementation.

#### 2. Providers System

Runtime functionality is organized into providers (in `src/runtime/helpers/`):

- `definitionProvider.ts` - Block definitions
- `selectionProvider.ts` - Block selection state
- `uiProvider.ts` - UI state management
- `domProvider.ts` - DOM operations
- `animationProvider.ts` - Animation system
- And many more...

Providers are injected using Vue's provide/inject at different levels (global,
field, block).

#### 3. Block Definition System

Blocks are defined using `defineBlokkli()` in Vue SFC components. A Vite plugin
(`buildPlugin/RuntimeDefinition.ts`) transforms these definitions at build time.
Example:

```vue
<script setup>
const { options, globalOptions } = defineBlokkli({
  bundle: 'text',
  options: {
    alignment: { type: 'radios', default: 'left' },
  },
  editor: {
    previewWidth: 700,
    editTitle: (el) => el.textContent,
  },
})
</script>
```

#### 4. Features System

Editor features are modular (comments, history, clipboard, etc.). They are
discovered at build time by the `FeatureCollector` and can be enabled/disabled
per project.

#### 5. Code Generation

The module generates TypeScript types and runtime definitions at build time:

- Block types from component definitions
- Options schemas
- Feature configurations
- Import maps

Generated code is written to `.nuxt/blokkli/` and referenced via
`#blokkli-build` alias.

### Component Discovery

Block components are discovered via glob patterns defined in `nuxt.config.ts`:

```typescript
blokkli: {
  pattern: ['~/components/Blokkli/**/*.vue']
}
```

The playground uses: `playground/app/components/Blokkli/` with subdirectories
per block type (Text, Image, Card, Grid, etc.).

### Playground

The `playground/` directory is a full Nuxt app demonstrating blökkli features.
It uses a mock adapter that stores data in localStorage. Use it to test changes
to the editor.

`sandbox/` is a real Drupal site with a Nuxt app that renders its pages through
the Drupal adapter. It coexists with the mock playground until that is removed;
see the Drupal Dev Environment section below.

## Module Configuration

Key options in `nuxt.config.ts` under `blokkli` key:

- `pattern` - Glob patterns to find block components
- `itemEntityType` - Backend entity type (e.g., 'paragraph', 'block')
- `globalOptions` - Options that apply to all blocks
- `chunkNames` - Code splitting configuration
- `theme` - Editor theme name
- `editAdapterPath` - Path to custom adapter implementation
- `modules` - Sub-modules (e.g., Drupal module)

## Important Conventions

### Block Components

- Must use `defineBlokkli()` composable in `<script setup>`
- Export a `Props` type that matches the component's props
- Use `v-blokkli-editable` directive for inline editing
- Directory name typically matches bundle name (e.g., `Text/Text.vue` for bundle
  'text')

### Testing

- Unit tests use Vitest, located alongside source files as `*.spec.ts`
- Tests are excluded from the built package via the prepack script

### Type Safety

- Strict TypeScript with `noUncheckedIndexedAccess` enabled
- Generated types provide autocomplete for block bundles, options, and field
  lists
- Runtime options are type-checked using branded types

## Agent Module

The agent module (`src/modules/agent/`) adds an AI assistant to the editor. See
the agent skill for full architecture details — tools, WebSocket protocol,
system prompts, skills, plans, and extensibility points.

## Drupal Module

The Drupal integration (`src/modules/drupal/`) provides a GraphQL-based adapter
for Drupal backends. See the drupal skill for details on schema introspection,
adapter methods, and configuration.

## Drupal Dev Environment

`sandbox/` holds a Drupal 11 site (`sandbox/drupal/`) and a Nuxt app that uses
the Drupal adapter (`sandbox/frontend/`). They run in ddev at
https://blokkli.ddev.site. The control app (`sandbox/control/`, another Nuxt
app) hands out sandboxes at https://blokkli-control.ddev.site. How it all works:
the `sandbox` skill. Setup and the full workflow: `CONTRIBUTING.md`.

- **Commands for this stack run in the web container:**
  `ddev exec -d /var/www/html bun run …` and `ddev drush …`. `bun run verify`
  works on the host and in the container.
- **Both Nuxt apps are ddev daemons.** Never start them. Use `ddev nuxt restart`
  and `ddev nuxt logs` for the frontend, and `ddev nuxt control restart|logs`
  for the control app. An invalid GraphQL document makes the frontend hang on an
  interactive prompt (nginx answers 502): fix the document, then
  `ddev nuxt restart`.
- **The schema loop:**
  1. Schema changes go into the module first:
     `sandbox/drupal/paragraphs_blokkli`, a git submodule of the drupal.org
     repository. After PHP changes: `ddev drush cr`.
  2. `bun run drupal:schema` (in the container) dumps the schema into
     `build/drupal-schema.graphql`, and the daemon restarts. Never edit that
     file by hand.
  3. `bun run dev:prepare` regenerates the root types.
- **Config:** export with `ddev drush cex -y` and commit
  `sandbox/drupal/config/sync`. Secrets only go in `.ddev/.env.web`
  (`ddev dotenv set`), never in config.
- **The submodule is a separate repository.** Never commit or push in it without
  being asked, and never run `git submodule update` (it detaches the working
  branch). ddev commands run inside it target the module's own ddev project,
  which runs the module's tests and checks (`ddev phpunit-parallel`,
  `ddev phpcs`, `ddev phpstan`; see its CLAUDE.md).
- **Content is code:** `sandbox/drupal/content` (YAML, see its README).
  `ddev bake` installs the site from config and seeds it (`--source=de` makes
  German the original language); it replaces the database. `ddev reset [de]`
  restores the last bake in a moment: use it after testing in the editor.
  Content changed in the editor isn't exported; change the files and bake.
- After nginx changes (`.ddev/nginx_full/`), run `ddev check-routes`.
- E2E tests against sandboxes of this site: `test/e2e-drupal/`, on the host with
  `bun run test:e2e-drupal`. They bake their own template (`ddev bake-e2e`) and
  never reach DeepL or the model (the `sandbox` skill, "E2E tests").
- Log in with a one-time link: `ddev drush uli /en/node/1` (the admin), or
  `ddev drush uli --name="Anna Keller"` for a test user (one per role, in
  `sandbox/drupal/content/users.yml`).
- Sandboxes are copies of a template at their own subdomain:
  `ddev drush blokkli-sandbox:create a1 [--source=de]`, then
  https://a1.blokkli.ddev.site. drush targets one with
  `--uri=https://a1.blokkli.ddev.site`. `ddev bake` and `ddev reset` only touch
  the dev site.
- The control app's claim page creates sandboxes with random ids and deletes
  them when they expire; drush-made sandboxes never expire. Code changes in
  `blokkli_sandbox` (routes, services) reach new sandboxes only after a bake.

## Working with the Codebase

### Editor Architecture

Almost everything that touches the editor part of blökkli will use `useBlokkli`
which is provided by `src/runtime/editor/components/EditProvider.vue`. It
returns an object of type `BlokkliApp`. Each property is a provider, defined in
`src/runtime/editor/providers/**`.

### Adding a New Feature

1. Create feature component in `src/runtime/components/Edit/Features/`
2. Use `defineBlokkliFeature()` composable
3. The FeatureCollector will discover it automatically
4. Configure in module options if needed

### Modifying Block Behavior

1. Block configuration is in the `defineBlokkli()` call
2. Editor-specific behavior is in the `editor` option
3. Runtime behavior uses composables: `useBlokkli()`, `useBlokkliHelper()`

### Debugging

- The editor has built-in debug mode (check debug provider)
- Use browser DevTools, blökkli adds data attributes to elements
- Playground is the fastest way to test changes

### Style System

**IMPORTANT**: This project uses a fully custom Tailwind config that replaces
default colors, spacing, and fonts. Standard classes like `p-4`,
`text-gray-500`, or `gap-6` do not exist. Always consult the styles skill before
writing any CSS or Tailwind classes.

DO NOT create CSS classes when it's possible to directly use tailwind utility
classes in templates!

### Translations

For all translation tasks, use the `/translations` skill. It has full details on
the PO-based i18n system, CLI commands, and workflows.
