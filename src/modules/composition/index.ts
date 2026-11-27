import { addServerHandler, createResolver } from '@nuxt/kit'
import { fileURLToPath } from 'node:url'
import * as path from 'node:path'
import { defineBlokkliModule } from '../defineBlokkliModule'
import { PrimitiveCollector } from './build/PrimitiveCollector'
import createPrimitivesTemplate from './build/templates/primitives'
import childrenTemplate from './build/templates/children'
import configTemplate from './build/templates/config'
import createGuideTemplate from './build/templates/guide'

export type CompositionModuleOptions = {
  /**
   * Where to write the classes compositions can render, for Tailwind's
   * `@source`. Defaults to `<rootDir>/blokkli/composition/classes.generated.txt`.
   */
  safelistPath?: string
}

const resolve = createResolver(
  fileURLToPath(new URL('./', import.meta.url)),
).resolve

export default defineBlokkliModule<CompositionModuleOptions>({
  alterOptions(options) {
    options.blokkliDirs ??= []
    options.blokkliDirs.push(resolve('./runtime/blokkli'))
    // The editor's checks at start: style attributes and WebCrypto.
    options.featureImports ||= []
    options.featureImports.push(
      resolve('./runtime/editor/features/composition/index.vue'),
    )
  },
  setup({ context, helper, $t }, options = {}) {
    const typesPath = resolve('./runtime/types')
    helper.addAlias('#blokkli/composition/types', typesPath)
    helper.addAlias(
      '#blokkli/composition/helpers',
      resolve('./runtime/helpers'),
    )
    helper.addAlias(
      '#blokkli/composition/components',
      resolve('./runtime/components'),
    )

    const projectDir = path.resolve(
      helper.nuxt.options.rootDir,
      'blokkli/composition',
    )
    // blökkli's own primitives first: a project's primitive with the same id
    // replaces one.
    const collector = new PrimitiveCollector(helper, [
      resolve('./runtime/blokkli/composition'),
      projectDir,
    ])
    context.addCollector(collector)
    createPrimitivesTemplate(collector, {
      safelistPath:
        options.safelistPath ?? path.join(projectDir, 'classes.generated.txt'),
      typesPath: typesPath + '.ts',
    }).forEach((template) => context.addTemplate(template))
    context.addTemplate(createGuideTemplate(collector))
    context.addTemplate(childrenTemplate)
    context.addTemplate(configTemplate)
    helper.addAppTsInclude(projectDir)
    helper.addAlias(
      '#blokkli/composition/adapter',
      resolve('./runtime/helpers/adapterTypes'),
    )
    helper.addAlias(
      '#blokkli/composition/child',
      resolve('./runtime/composables/useCompositionChild'),
    )

    context.registerComplexOptionType({
      id: 'composition',
      // The signed output of the compiler.
      typeName: 'StoredComposition',
      typePath: resolve('./runtime/shared/format'),
      editorComponentPath: resolve('./runtime/editor/SourceEditor.vue'),
      editTitle: $t('compositionEditSourceTitle', 'Composition (source)'),
      editorIcon: 'bk_mdi_dashboard',
      // It places the paragraphs of its field.
      nestsBlocks: true,
    })

    // The key that signs compiled compositions (PKCS#8, DER, base64), from
    // NUXT_BLOKKLI_COMPOSITION_PRIVATE_KEY. Only Nuxt's server has it.
    const runtimeConfig = helper.nuxt.options.runtimeConfig as {
      blokkli?: { composition?: { privateKey?: string } }
    }
    runtimeConfig.blokkli ||= {}
    runtimeConfig.blokkli.composition ||= {}
    runtimeConfig.blokkli.composition.privateKey ||= ''

    // The public keys the renderer verifies with, in the browser too
    // (NUXT_PUBLIC_BLOKKLI_COMPOSITION_PUBLIC_KEYS, a JSON list of
    // { kid, spki }), and the ids of revoked ones: what they signed renders
    // without its CSS.
    const publicConfig = helper.nuxt.options.runtimeConfig.public as {
      blokkli?: {
        composition?: { publicKeys?: unknown[]; revokedKeys?: string[] }
      }
    }
    publicConfig.blokkli ||= {}
    publicConfig.blokkli.composition ||= {}
    publicConfig.blokkli.composition.publicKeys ||= []
    publicConfig.blokkli.composition.revokedKeys ||= []

    // The server compiles, checks and signs a composition's source, for those
    // who may write compositions: the browser only renders what it signed.
    addServerHandler({
      route: '/api/blokkli/composition/compile',
      method: 'post',
      handler: resolve('./runtime/server/api/compile'),
    })
  },
})
