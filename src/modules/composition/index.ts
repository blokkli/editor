import { addServerHandler, createResolver } from '@nuxt/kit'
import { fileURLToPath } from 'node:url'
import * as path from 'node:path'
import { defineBlokkliModule } from '../defineBlokkliModule'
import { CompositionCollector } from './build/CompositionCollector'
import createComponentsTemplates from './build/templates/components'
import childrenTemplate from './build/templates/children'
import configTemplate from './build/templates/config'
import createGuideTemplate from './build/templates/guide'
import createAdapterTemplate from './build/templates/adapter'

const resolve = createResolver(
  fileURLToPath(new URL('./', import.meta.url)),
).resolve

export default defineBlokkliModule({
  alterOptions(options) {
    options.blokkliDirs ??= []
    options.blokkliDirs.push(resolve('./runtime/blokkli'))
    // The editor's checks at start: style attributes and WebCrypto.
    options.featureImports ||= []
    options.featureImports.push(
      resolve('./runtime/editor/features/composition/index.vue'),
    )
  },
  setup({ context, helper, $t }) {
    helper.addAlias('#blokkli/composition/types', resolve('./runtime/types'))
    // The project's runtime adapter: defineCompositionAdapter().
    helper.addAlias(
      '#blokkli/composition/runtime-adapter',
      resolve('./runtime/runtimeAdapter'),
    )
    helper.addAlias(
      '#blokkli/composition/helpers',
      resolve('./runtime/helpers'),
    )
    helper.addAlias(
      '#blokkli/composition/components',
      resolve('./runtime/components'),
    )
    // What a project's own components need to show a selected block while
    // editing: onReveal(), onSelection() and the one-at-a-time widget.
    helper.addAlias(
      '#blokkli/composition/mechanics',
      resolve('./runtime/mechanics'),
    )

    const projectDir = path.resolve(
      helper.nuxt.options.rootDir,
      'blokkli/composition',
    )
    const ownDir = resolve('./runtime/blokkli/composition')
    // blökkli's own components first: a project's component with the same tag
    // replaces one.
    const collector = new CompositionCollector(helper, [ownDir, projectDir])
    context.addCollector(collector)
    createComponentsTemplates(collector).forEach((template) =>
      context.addTemplate(template),
    )
    context.addTemplate(createGuideTemplate(collector))
    context.addTemplate(createAdapterTemplate(collector))
    context.addTemplate(childrenTemplate)
    context.addTemplate(configTemplate)
    // The app's typecheck covers the components, blökkli's and the project's:
    // no other target includes them.
    helper.addAppTsInclude(ownDir)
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
      // Its texts, then its source.
      editorComponentPath: resolve(
        './runtime/editor/CompositionEditor/index.vue',
      ),
      editTitle: $t('compositionEditTitle', 'Composition'),
      editorIcon: 'bk_mdi_dashboard',
      // It places the paragraphs of its field.
      nestsBlocks: true,
      // Its texts are translated in it.
      translatable: true,
      // What the editor measures its images in.
      measureComponentPath: resolve(
        './runtime/editor/CompositionMeasure/index.vue',
      ),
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
    // COMPOSITION_COMPILE_ROUTE (runtime/shared/format.ts), which the CLI and
    // the editor post to; the build's typecheck can't import runtime code.
    addServerHandler({
      route: '/api/blokkli/composition/compile',
      method: 'post',
      handler: resolve('./runtime/server/api/compile'),
    })
  },
})
