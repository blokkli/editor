import type { BlockDefinitionOptionsInputBase } from '../global/types/definitions'
import type { AdapterMethodsBase } from '../global/types/adapter'
import type { Theme, ThemeName } from '../global/types/theme'
import type { CollectedBlockFile } from './Collector/Blocks'
import type { BlokkliModule } from '../modules/defineBlokkliModule'
import type { ColorOption } from '../global/types/colorOptions'
import type { DefinitionString } from '../global/types/blockOptions'

export type { AdapterMethodsBase as AdapterMethods }

export type GetBundlePropsTypeResult = {
  typeName: string
  from: string
}

export type GetBundlePropsType = (
  name: string,
  definition: CollectedBlockFile,
) => GetBundlePropsTypeResult

export type BuildRelativeImports = {
  TYPES: string
  TYPES_DEFINITIONS: string
  CONSTANTS: string
  ADAPTER: string
  TYPES_THEME: string
  TYPES_BLOKK_OPTIONS: string
}

export type ModuleContext = {
  /**
   * The absolute path to the blokkli build directory.
   */
  blokkliBuildDir: string

  /**
   * The srcDir of the Nuxt app.
   */
  srcDir: string
}

type ModuleOptionsStorageDefaults = {
  /**
   * The default favorite block bundles.
   */
  blockFavorites?: string[]
}

/**
 * Options for the module.
 */
export type ModuleOptions = {
  /**
   * Additional blokkli/ directories provided by modules.
   *
   * These follow the same structure as <rootDir>/blokkli/ (tools/, skills/,
   * prompts/, system-prompts/) and are scanned by collectors that support it.
   *
   * Modules should push to this array during alterOptions.
   *
   * @internal
   */
  blokkliDirs?: string[]

  /**
   * An array of blökkli modules to use.
   */
  modules?: BlokkliModule<any>[]

  /**
   * The pattern of source files to scan for blokkli components.
   */
  pattern?: string[]

  /**
   * Define reusable options that can be used in blokkli item components by
   * referencing the option name.
   */
  globalOptions?: BlockDefinitionOptionsInputBase

  /**
   * The labels of option groups, keyed by the `group` of the options.
   *
   * A group without labels is shown as its key.
   */
  optionGroups?: Record<string, DefinitionString>

  /**
   * Custom path where the blökkli edit adapter can be found.
   *
   * Must be an absolute path and the file must exist when the module
   * is initialised.
   */
  editAdapterPath?: string

  /**
   * Define available chunk groups.
   *
   * The idea of this feature is to split rarely used components into separate
   * chunks, so that they are not imported on each page.
   *
   * This value should only be set if the component is actually used rarely.
   * Having too many chunks has the opposite effect, as rendering a page
   * requires multiple requests.
   *
   * If left empty, all components are bundled in a default chunk, which should
   * contain components that are used for most pages.
   *
   * A component with `hydrate` gets a chunk of its own, so it can't have a
   * `chunkName`.
   */
  chunkNames?: string[]

  /**
   * Valid field list types.
   *
   * If one or more values are defined, they can be passed to the BlokkliField
   * component as a prop. The value is made available to all blokkli items inside
   * this field.
   */
  fieldListTypes?: string[]

  /**
   * Valid blokkli provider types.
   *
   * If one or more values are defined, they can be passed to the
   * BlokkliProvider component as a prop. The value is made available to all
   * blokkli items inside this provider.
   */
  providerTypes?: string[]

  /**
   * The entity type of blokkli items.
   *
   * Using the paragraphs_blokkli integration this value should be set to "paragraph".
   */
  itemEntityType?: string

  /**
   * The entity type of template entities.
   *
   * Using the paragraphs_blokkli integration this value should be set to "blokkli_paragraph_template".
   */
  templateEntityType?: string

  /**
   * The name of the 'from library' block bundle.
   */
  fromLibraryBlockBundle?: string

  /**
   * The name of the 'blökkli' block bundle.
   */
  fragmentBlockBundle?: string

  /**
   * Options for the add list.
   */
  addList?: {
    /**
     * How many levels below the page the add list looks for block bundles.
     *
     * 1 lists only the bundles that the page's fields allow. 2 adds the
     * bundles that those blocks allow, and so on. Without a value there is
     * no limit.
     */
    maxNestingDepth?: number
  }

  /**
   * Provide overrides for the translations.
   */
  translations?: Record<string, Record<string, string>>

  /**
   * The default/fallback language for the editor.
   */
  defaultLanguage?: string

  /**
   * Force the editor to always be in the default language.
   *
   * The default behaviour is that the editor is rendered in the same language
   * as the page entity. Setting this value to true will always render the
   * editor in the default language.
   */
  forceDefaultLanguage?: boolean

  /**
   * Add custom features by defining either a pattern or path to a feature component.
   */
  featureImports?: string[]

  /**
   * Theme colors for the editor.
   *
   * Accent colors are used for selections, highlights, buttons.
   * Mono colors are used for the UI elements in the editor.
   */
  theme?: ThemeName | Partial<Theme>

  /**
   * Enable the theme editor feature.
   */
  enableThemeEditor?: boolean

  /**
   * blokkli generates a JSON file that contains all the defined block
   * options, keyed by block bundle. By default the file is output to
   * .nuxt/blokkli/options-schema.json, but the path can be overriden here.
   *
   * The path can use aliases like ~ or @ and must also contain the file
   * name including the extension.
   */
  schemaOptionsPath?: string

  /**
   * Configure automatic text replacements when editing plaintext fields.
   *
   * Set to `true` to enable all replacements, `false` to disable all.
   * Or pass an object to enable/disable individual replacements.
   *
   * Defaults to `true` (all replacements enabled).
   */
  textAutoReplace?:
    | boolean
    | {
        /**
         * Replace straight double quotes ("...") with guillemets («...»).
         *
         * Only active when the interface language is 'de' or 'fr'.
         */
        quotes?: boolean

        /**
         * Replace three consecutive dots (...) with an ellipsis character (…).
         */
        ellipsis?: boolean

        /**
         * Replace two consecutive hyphens (--) with an en dash (–).
         */
        enDash?: boolean
      }

  /**
   * Override the feature settings.
   */
  settingsOverride?: Record<string, { disable?: boolean; default?: any }>

  /**
   * The default storage values for non-settings values.
   *
   * These values are not visible in the settings dialog, but are still
   * "settable" by the user through interactions. This option allows you to
   * define default values for these settings, like default favorite block
   * bundles.
   */
  storageDefaults?: ModuleOptionsStorageDefaults

  /**
   * Method that is called for each block bundle component to generate the
   * prop types.
   *
   * These types are used if you access a block item with the generated
   * FieldListItemTyped type, for example through:
   * const { rootBlocks } = defineBlokkli().
   *
   * or using <BlokkliField v-slot="{ items }">.
   *
   * The method receives the name of the bundle and the extracted block
   * definition as the second argument.
   * The return value should be an object with these properties:
   *
   * - typeName: The name of the type
   * - from: Where the type can be imported from
   *
   * For example, if the method returns this object:
   * ```typescript
   * {
   *   typeName: 'ParagraphTextWithImageFragment',
   *   from: '#graphql-operations'
   * }
   * ```
   *
   * Then the module will generate this TypeScript code:
   *
   * ```typescript
   * import type { ParagraphTextWithImageFragment } from '#graphql-operations'
   * ```
   *
   * And assign the imported type as the type for the `props` property for this bundle.
   *
   * Then, for example in a block component:
   *
   * ```typescript
   * const { siblings, index } = defineBlokkli()
   *
   * const previousBlock = computed(() => siblings.value[index.value - 1])
   *
   * const previousTitle = computed(() => {
   *   // The previous block in the list is a title.
   *   if (previousBlock.value?.bundle === 'title') {
   *     // The type of the props are now typed correctly.
   *     const title = previousBlock.value.props.title
   *   }
   * })
   * ```
   */
  getBundlePropsType?: GetBundlePropsType

  colorOptions?: Record<string, ColorOption>
}
