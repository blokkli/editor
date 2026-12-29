import { defineBuildConfig } from 'unbuild'

export default defineBuildConfig({
  hooks: {
    /**
     * Exclude styleguide stories and unit tests from the published package.
     *
     * Story definitions (`**\/story.ts`) and their helpers (`**\/*.story.vue`,
     * `**\/*.story.ts`) are only consumed by the sandbox's styleguide, and
     * `*.spec`/`*.test` files are tests and `*.bench` files benchmarks — none of
     * them belong in `dist`. mkdist forwards each entry's `pattern` to its glob
     * (negation supported), so we append the ignores to every directory entry —
     * including the `src/runtime` entry injected by nuxt-module-build, which we
     * don't declare ourselves.
     * (That injected entry already ignores tests, but our per-module runtime
     * entries below don't, which is why the test ignores are needed here.)
     *
     * Stub builds (`dev:prepare`) skip mkdist and symlink the source dir, so the
     * styleguide keeps resolving these files during development.
     */
    'mkdist:entries': (_ctx, entries) => {
      const ignore = [
        '!**/story.ts',
        '!**/*.story.vue',
        '!**/*.story.ts',
        '!**/*.spec.*',
        '!**/*.test.*',
        '!**/*.bench.*',
        // The compiler's test sources (`.composition`).
        '!**/__fixtures__/**',
      ]
      for (const entry of entries) {
        const existing = Array.isArray(entry.pattern)
          ? entry.pattern
          : [entry.pattern ?? '**']
        entry.pattern = [...existing, ...ignore]
      }
    },
    'rollup:options': (_ctx, options) => {
      // Fix incorrect path resolution for global constants.
      // Without this, unbuild generates incorrect import paths like
      // '../dist/global/constants/index.js' instead of './global/constants'.
      const originalExternal = options.external
      options.external = (id, importer, isResolved) => {
        if (id.includes('/global/constants')) {
          return true
        }
        if (typeof originalExternal === 'function') {
          return originalExternal(id, importer, isResolved)
        }
        if (Array.isArray(originalExternal)) {
          return originalExternal.includes(id)
        }
        return originalExternal === id
      }

      // The import then names the directory, which Node's ESM loader can't
      // import (Nuxt would load the module through jiti): name its file.
      options.plugins.push({
        name: 'blokkli:global-constants-file',
        renderChunk(code) {
          const replaced = code.replace(
            /(['"])((?:\.\.?\/)+global\/constants)\1/g,
            '$1$2/index.js$1',
          )
          return replaced === code ? null : { code: replaced, map: null }
        },
      })
    },
  },
  entries: [
    /**
     * Emit global code/types for build and runtime, for all modules.
     */
    {
      input: './src/global/',
      outDir: `./dist/global`,
      addRelativeDeclarationExtensions: false,
      ext: 'js',
    },

    /**
     * Entry point for defining custom blökkli modules.
     */
    './src/modules/index.ts',

    /**
     * Entry point for the Tailwind config export.
     */
    './src/modules/tailwind/index.ts',

    /**
     * Module: Drupal.
     */
    './src/modules/drupal/index.ts',
    {
      builder: 'copy',
      input: './src/modules/drupal/graphql',
      outDir: './dist/modules/drupal/graphql',
    },
    {
      input: './src/modules/drupal/runtime/',
      outDir: `./dist/modules/drupal/runtime`,
      addRelativeDeclarationExtensions: true,
      ext: 'js',
    },

    /**
     * Module: Agent.
     */
    './src/modules/agent/index.ts',
    {
      input: './src/modules/agent/runtime/',
      outDir: `./dist/modules/agent/runtime`,
      addRelativeDeclarationExtensions: true,
      ext: 'js',
    },

    /**
     * Module: Table of Contents.
     */
    './src/modules/table-of-contents/index.ts',
    {
      input: './src/modules/table-of-contents/runtime/',
      outDir: `./dist/modules/table-of-contents/runtime`,
      addRelativeDeclarationExtensions: true,
      ext: 'js',
    },

    /**
     * Module: Iframes.
     */
    './src/modules/iframes/index.ts',
    {
      input: './src/modules/iframes/runtime/',
      outDir: `./dist/modules/iframes/runtime`,
      addRelativeDeclarationExtensions: true,
      ext: 'js',
    },

    /**
     * Module: Charts.
     */
    './src/modules/charts/index.ts',
    {
      input: './src/modules/charts/runtime/',
      outDir: `./dist/modules/charts/runtime`,
      addRelativeDeclarationExtensions: true,
      ext: 'js',
    },

    /**
     * Module: Composition.
     */
    './src/modules/composition/index.ts',
    {
      input: './src/modules/composition/runtime/',
      outDir: `./dist/modules/composition/runtime`,
      addRelativeDeclarationExtensions: true,
      ext: 'js',
    },

    /**
     * The command line (`npx blokkli`, through bin/blokkli.mjs): its modules'
     * commands become chunks of their own.
     */
    {
      input: './src/cli/index',
      name: 'cli/index',
    },

    /**
     * Module: Readability.
     */
    './src/modules/readability/index.ts',
    {
      input: './src/modules/readability/runtime/',
      outDir: `./dist/modules/readability/runtime`,
      addRelativeDeclarationExtensions: true,
      ext: 'js',
    },
  ],
  externals: [
    // Build code and the CLI import built files of the mkdist entries (a
    // module's runtime, src/global): nuxt-module-build makes such an import
    // external, pointing into dist/.
    /dist[\\/]global[\\/]/,
    /dist[\\/]modules[\\/][^\\/]+[\\/]runtime[\\/]/,
    './global/constants',
    'global/constants',
    '#imports',
    '#blokkli/editor/adapter',
    '#blokkli/types',
    '#blokkli/icons',
    '#blokkli/constants',
    '#blokkli/definitions',
    '#blokkli/helpers',
    '#blokkli/helpers/broadcastProvider',
    '#blokkli/helpers/featuresProvider',
    '#blokkli/helpers/themeProvider',
    '#blokkli/helpers/tourProvider',
    '#blokkli/helpers/commandsProvider',
    '#blokkli/helpers/dropAreaProvider',
    '#blokkli/helpers/debugProvider',
    '#blokkli/translations',
    '#blokkli/generated-types',
    '#blokkli-build/module-types',
    '#blokkli-build/features',
    'defu',
    'unplugin',
    'magic-string',
    'ufo',
    'ohash',
    'typescript',
    'oxc-walker',
    'micromatch',
    'acorn',
    'pathe',
    'graphql',
    'nuxt-graphql-middleware/utils',
    '#nuxt-graphql-middleware/sources',
    '#graphql-operations',
  ],
  replace: {
    'import.meta.dev': 'undefined',
    'process.env.PLAYGROUND_MODULE_BUILD': 'undefined',
  },
})
