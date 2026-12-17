# Configuration

All blökkli configuration is defined under the `blokkli` key in your
`nuxt.config.ts`. This page documents every available option.

## pattern

**Type:** `string[]`

Glob patterns that define where blökkli looks for block components. Every `.vue`
file matching these patterns is scanned for `defineBlokkli()` calls.

```typescript
export default defineNuxtConfig({
  blokkli: {
    pattern: ['~/components/Blokkli/**/*.vue'],
  },
})
```

You can define multiple patterns:

```typescript
pattern: [
  '~/components/Blokkli/**/*.vue',
  '~/pages/**/*.vue',
],
```

## itemEntityType

**Type:** `string`

The entity type of blökkli items (blocks). This should match the entity type
used in your backend.

```typescript
blokkli: {
  itemEntityType: 'paragraph', // Drupal
  // or
  itemEntityType: 'block',     // Custom backend
}
```

## globalOptions

**Type:** [type.BlockDefinitionOptionsInput]

Define reusable options that can be referenced by any block via the
`globalOptions` property in `defineBlokkli()`.

```typescript
blokkli: {
  globalOptions: {
    background: {
      type: 'radios',
      label: 'Background',
      default: 'white',
      displayAs: 'colors',
      options: {
        white: { class: 'bg-white', label: 'White' },
        dark: { class: 'bg-gray-900', label: 'Dark' },
      },
    },
  },
}
```

See [Options](/define-blokkli/options) and
[defineBlokkli() globalOptions](/define-blokkli#globaloptions) for details.

## optionGroups

**Type:** `Record<string, string | Record<string, string>>`

The labels of option groups, keyed by the `group` of the options. A label is a
string or one per language, like an option's `label`. A group without labels is
shown as its key.

```typescript
blokkli: {
  optionGroups: {
    size: { en: 'Size', de: 'Grösse', fr: 'Taille' },
  },
}
```

See [Grouping](/define-blokkli/options#grouping).

## chunkNames

**Type:** `string[]`\
**Default:** `['global']`

Define available chunk groups for code splitting. Blocks can reference a chunk
name via the `chunkName` property in `defineBlokkli()`. Blocks without a chunk
name are bundled in the default chunk.

```typescript
blokkli: {
  chunkNames: ['global', 'rare'],
}
```

Blocks used on most pages should stay in the default chunk. Only assign a chunk
name to blocks that are used rarely — too many chunks can hurt performance since
each page load requires multiple requests.

A block with `hydrate` gets a chunk of its own and can't have a chunk name. On a
page that Nuxt renders on the server, a large block with `hydrate: 'visible'`
loads its code only when it's seen. See [Hydration](/define-blokkli/hydration).

## fieldListTypes

**Type:** `string[]`

Define valid field list types that can be passed to the `<BlokkliField>`
component via the `field-list-type` prop. The value is available to blocks
inside the field via `ctx.fieldListType`.

```typescript
blokkli: {
  fieldListTypes: ['header', 'inline'],
}
```

```vue
<template>
  <BlokkliField name="header" :list="blocks" field-list-type="header" />
</template>
```

Blocks can then render differently based on the field list type:

```vue
<script lang="ts" setup>
const { fieldListType } = defineBlokkli({
  bundle: 'text',
})

const isInline = computed(() => fieldListType.value === 'inline')
</script>
```

## providerTypes

**Type:** `string[]`

Define valid provider types that can be passed to the `<BlokkliProvider>`
component via the `provider-type` prop. This is the provider-level counterpart
to [fieldListTypes](#fieldlisttypes): the value is made available to all blocks
inside the provider.

```typescript
blokkli: {
  providerTypes: ['page', 'sidebar'],
}
```

## editAdapterPath

**Type:** `string`

Custom absolute path to the edit adapter implementation. The file must exist
when the module is initialised.

```typescript
blokkli: {
  editAdapterPath: '~/adapters/blokkli-adapter.ts',
}
```

See [Adapter Overview](/adapter/overview) for details.

## theme

**Type:** `string | Partial<Theme>`

The editor theme. Can be a built-in theme name or a partial theme object with
custom colors.

```typescript
blokkli: {
  theme: 'arctic',
}
```

See [Themes](/editor/themes) for details.

## enableThemeEditor

**Type:** `boolean`\
**Default:** `false`

Enable the theme editor feature, which lets users adjust editor colors at
runtime.

## translations

**Type:** `Record<string, Record<string, string>>`

Override editor translations. The outer key is the language code, the inner
key/value pairs are translation overrides.

```typescript
blokkli: {
  translations: {
    en: {
      editIndicatorLabel: 'Edit page content',
    },
    de: {
      editIndicatorLabel: 'Seiteninhalt bearbeiten',
    },
  },
}
```

See [Translations](/editor/translations) for details.

## defaultLanguage

**Type:** `string`\
**Default:** `'en'`

The default/fallback language for the editor UI. Option labels in several
languages fall back to it too, and a plain string label is stored under it in
the options schema.

## forceDefaultLanguage

**Type:** `boolean`\
**Default:** `false`

Force the editor to always use the default language, regardless of the page
entity's language.

## textAutoReplace

**Type:**
`boolean | { quotes?: boolean; ellipsis?: boolean; enDash?: boolean }`\
**Default:** `true`

Configure automatic text replacements when editing plaintext fields. Set to
`true` to enable all replacements, `false` to disable all, or pass an object to
toggle individual replacements:

- `quotes` – replace straight double quotes (`"..."`) with guillemets (`«...»`).
  Only active when the interface language is `de` or `fr`.
- `ellipsis` – replace three consecutive dots (`...`) with an ellipsis character
  (`…`).
- `enDash` – replace two consecutive hyphens (`--`) with an en dash (`–`).

```typescript
blokkli: {
  textAutoReplace: {
    quotes: true,
    ellipsis: true,
    enDash: false,
  },
}
```

## settingsOverride

**Type:** `Record<string, { disable?: boolean; default?: any }>`

Override feature settings or prevent users from changing them. Setting keys
follow the pattern `feature:<feature-id>:<setting-name>`.

```typescript
blokkli: {
  settingsOverride: {
    'feature:artboard:scrollSpeed': {
      default: 0.9,
    },
    'feature:add-list:orientation': {
      disable: true,
    },
  },
}
```

See [Settings](/editor/settings) for details.

## storageDefaults

**Type:** `{ blockFavorites?: string[] }`

Default values for user-specific localStorage settings. These are not visible in
the settings dialog but can be changed through interactions (e.g. favoriting
blocks).

```typescript
blokkli: {
  storageDefaults: {
    blockFavorites: ['title', 'text', 'card'],
  },
}
```

## featureImports

**Type:** `string[]`

Add custom editor features by path or glob pattern.

```typescript
blokkli: {
  featureImports: ['./blokkli/DemoFeature.vue'],
}
```

## templateEntityType

**Type:** `string`

The entity type for template entities (sets of blocks that editors insert as a
copy). For the Drupal integration this should be `'blokkli_paragraph_template'`.

## fromLibraryBlockBundle

**Type:** `string`\
**Default:** `'from_library'`

The block bundle name used for "from library" blocks (blocks that reference a
library item).

## fragmentBlockBundle

**Type:** `string`\
**Default:** `'blokkli_fragment'`

The block bundle name used to wrap fragment components. See
[Fragments](/define-blokkli/fragments) for details.

## fragmentTextsField

**Type:** `string`\
**Default:** `'field_blokkli_fragment_texts'`

The field of the fragment block bundle that stores the fragments' texts that
editors changed. See
[Texts that editors change](/define-blokkli/fragments#texts-that-editors-change).

## schemaOptionsPath

**Type:** `string`\
**Default:** `.nuxt/blokkli/options-schema.json`

Override the output path for the generated options schema JSON file. The path
can use aliases like `~`.

```typescript
blokkli: {
  schemaOptionsPath: '~/options-schema.json',
}
```

The file is for the backend: the options of each bundle, and the texts of each
fragment, with their roles (`plain` or `markup`), labels and defaults.

```json
{
  "version": 2,
  "bundles": { "text": { "align": { "type": "radios", … } } },
  "fragments": {
    "banner": {
      "texts": {
        "intro": {
          "role": "markup",
          "label": { "en": "Intro" },
          "required": false,
          "default": { "en": "<p>Welcome</p>" }
        }
      }
    }
  }
}
```

Labels are one per language; a default given as a string is the same in every
language and stays a string. Update blökkli in the frontend and the backend
together: the Drupal module reads a file without `version` as the options of
bundles only, and an older module can't read this layout.

## getBundlePropsType

**Type:**
`(name: string, definition: CollectedBlockFile) => { typeName: string; from: string }`

A callback that generates TypeScript prop types for each block bundle. This
enables type-safe access to block props when iterating over field items (e.g.
via `siblings`, `rootBlocks`, or the `<BlokkliField>` slot).

The function receives the bundle name and the block definition, and should
return the type name and the module/path it can be imported from.

```typescript
blokkli: {
  getBundlePropsType(_bundle, definition) {
    return {
      typeName: 'Props',
      from: definition.filePath,
    }
  },
}
```

With this configured, block props are fully typed:

```vue
<script lang="ts" setup>
const { siblings, index } = defineBlokkli({
  bundle: 'text',
})

const previousBlock = computed(() => siblings.value[index.value - 1])

// Type narrowing works correctly.
if (previousBlock.value?.bundle === 'title') {
  const title = previousBlock.value.props.title // string
}
</script>
```

## colorOptions

**Type:** `Record<string, ColorOption>`

A build-time color palette made available to blocks (for example for charts or
color pickers). Each entry is keyed by a color id and can take one of two
shapes:

- A flat color with a single `hex` value.
- A ramped color with a `shades` map and an explicit `mainShade` that identifies
  the canonical/base swatch. The base can be referenced via the bare color id
  (e.g. `red`) or a specific shade via the compound id `red.<shade>` (e.g.
  `red.300`).

The `label` is a string or has
[one text per language](/define-blokkli/options#labels-in-several-languages),
like an option's.

Without `colorOptions`, blökkli's own palette is used: `blue`, `red`, `green`,
`amber`, `purple`, `pink`, `teal` and `orange`. Its labels are translated to the
editor's languages.

```typescript
blokkli: {
  colorOptions: {
    brand: {
      label: 'Brand',
      hex: '#0c6bff',
    },
    red: {
      label: { en: 'Red', de: 'Rot' },
      mainShade: '500',
      shades: {
        '300': '#fca5a5',
        '500': '#ef4444',
        '700': '#b91c1c',
      },
    },
  },
}
```

## modules

**Type:** `BlokkliModule[]`

An array of blökkli sub-modules. Sub-modules extend the editor with additional
features (e.g. the Drupal adapter module or the agent module).

```typescript
import agentModule from 'blokkli/agent'

export default defineNuxtConfig({
  blokkli: {
    modules: [
      agentModule({
        provider: 'anthropic',
        models: [
          /* ... */
        ],
      }),
    ],
  },
})
```

## Full Example

```typescript
export default defineNuxtConfig({
  blokkli: {
    pattern: ['~/components/Blokkli/**/*.vue'],
    itemEntityType: 'block',
    fieldListTypes: ['header', 'inline'],
    chunkNames: ['global', 'rare'],
    theme: 'arctic',
    defaultLanguage: 'en',

    globalOptions: {
      background: {
        type: 'radios',
        label: 'Background',
        default: 'white',
        displayAs: 'colors',
        options: {
          white: { class: 'bg-white', label: 'White' },
          dark: { class: 'bg-gray-900', label: 'Dark' },
        },
      },
    },

    storageDefaults: {
      blockFavorites: ['title', 'text', 'card'],
    },

    settingsOverride: {
      'feature:artboard:scrollSpeed': {
        default: 0.9,
      },
    },

    getBundlePropsType(_bundle, definition) {
      return {
        typeName: 'Props',
        from: definition.filePath,
      }
    },
  },
})
```
