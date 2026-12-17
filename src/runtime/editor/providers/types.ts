import type { ComputedRef } from 'vue'
import type { EntityContext } from '../../types'
import type { AdapterContext, BlokkliAdapter } from '../adapter'
import type { SelectionProvider } from './selection'
import { computed } from '#imports'
import { onlyUnique } from '../../helpers'
import { fragmentBlockBundle, itemEntityType } from '#blokkli-build/config'
import type {
  DroppableFieldConfig,
  EditableFieldConfig,
  TextsFieldConfig,
} from '../features/editable-field/types'
import {
  TEXT_KEY_PATTERN,
  buildTextFieldName,
  splitFieldName,
} from '../../../global/helpers/textFieldName'
import type { BlockBundleDefinition, FieldConfig } from '../types/definitions'
import type {
  BlockDefinitionInput,
  BlockDefinitionOptionsInput,
} from '#blokkli/types/definitions'
import type { DraggableExistingBlock } from '../types/draggable'

export type BlokkliBlockType = BlockBundleDefinition & {
  definition:
    | BlockDefinitionInput<BlockDefinitionOptionsInput, never[]>
    | undefined
}

/**
 * Base interface for configuration objects that can be mapped by entity context.
 *
 * Used by ConfigMap to organize configuration data by entity type, bundle, and name
 * for efficient lookup.
 */
interface MappableConfig {
  /**
   * The entity type (e.g., 'paragraph', 'node', 'block_content').
   */
  entityType: string

  /**
   * The entity bundle (e.g., 'text', 'image', 'article').
   */
  entityBundle: string

  /**
   * The configuration name (typically a field name like 'field_paragraphs').
   */
  name: string
}

/**
 * Efficient lookup map for configuration objects organized by entity context.
 *
 * Provides O(1) lookups by entity type, entity type + bundle, and
 * entity type + bundle + name combinations. Used for field configurations,
 * editable field configurations, and droppable field configurations.
 *
 * @template T - Configuration type extending MappableConfig
 */
class ConfigMap<T extends MappableConfig> {
  private configs: T[] = []
  private mapEntityType: Record<string, T[]> = {}
  private mapEntityTypeBundle: Record<string, Record<string, T[]>> = {}
  private mapEntityTypeBundleName: Record<
    string,
    Record<string, Record<string, T>>
  > = {}

  constructor(items: T[]) {
    for (let i = 0; i < items.length; i++) {
      const item = items[i]!
      this.configs.push(item)

      // Map by entity type.
      if (!this.mapEntityType[item.entityType]) {
        this.mapEntityType[item.entityType] = []
      }
      this.mapEntityType[item.entityType]!.push(item)

      // Map by entity type and bundle.
      if (!this.mapEntityTypeBundle[item.entityType]) {
        this.mapEntityTypeBundle[item.entityType] = {}
      }

      if (!this.mapEntityTypeBundle[item.entityType]![item.entityBundle]) {
        this.mapEntityTypeBundle[item.entityType]![item.entityBundle] = []
      }

      this.mapEntityTypeBundle[item.entityType]![item.entityBundle]!.push(item)

      // Map by entity type, bundle and name.
      if (!this.mapEntityTypeBundleName[item.entityType]) {
        this.mapEntityTypeBundleName[item.entityType] = {}
      }

      if (!this.mapEntityTypeBundleName[item.entityType]![item.entityBundle]) {
        this.mapEntityTypeBundleName[item.entityType]![item.entityBundle] = {}
      }
      this.mapEntityTypeBundleName[item.entityType]![item.entityBundle]![
        item.name
      ] = item
    }
  }

  /**
   * Get all configurations for a specific entity type.
   *
   * @param entityType - The entity type to filter by
   * @returns Array of matching configurations
   *
   * @example
   * ```ts
   * // Get all field configs for paragraph entities
   * const paragraphFields = fieldConfig.forEntityType('paragraph')
   * ```
   */
  forEntityType(entityType: string): T[] {
    return this.mapEntityType[entityType] || []
  }

  /**
   * Get all configurations for a specific entity type and bundle combination.
   *
   * @param entityType - The entity type
   * @param entityBundle - The entity bundle
   * @returns Array of matching configurations
   *
   * @example
   * ```ts
   * // Get all field configs for text paragraph bundle
   * const textFields = fieldConfig.forEntityTypeAndBundle('paragraph', 'text')
   * ```
   */
  forEntityTypeAndBundle(entityType: string, entityBundle: string): T[] {
    return this.mapEntityTypeBundle[entityType]?.[entityBundle] || []
  }

  /**
   * Get a specific configuration by entity type, bundle, and name.
   *
   * @param entityType - The entity type
   * @param entityBundle - The entity bundle
   * @param name - The configuration name (typically field name)
   * @returns The matching configuration, or undefined if not found
   *
   * @example
   * ```ts
   * // Get field config for specific field on text paragraph
   * const config = fieldConfig.forName('paragraph', 'text', 'field_items')
   * ```
   */
  forName(
    entityType: string,
    entityBundle: string,
    name: string,
  ): T | undefined {
    return this.mapEntityTypeBundleName[entityType]?.[entityBundle]?.[name]
  }

  /**
   * Get all configurations.
   *
   * @returns Array of all configurations in the map
   */
  all(): T[] {
    return this.configs
  }
}

/**
 * A text of a block, stored by key in its bundle's field of texts.
 */
export type BlockText = {
  /**
   * The key, which matches `TEXT_KEY_PATTERN`.
   */
  key: string

  /**
   * The label shown to editors.
   */
  label: string

  /**
   * The text is markup, edited in a frame. Else it's plain text.
   */
  markup?: boolean

  /**
   * The text can't be empty: a composition's text that a component requires.
   * A fragment's text shows its default when it's cleared.
   */
  required?: boolean

  /**
   * What the block shows while the text isn't stored, in the content's
   * language: a fragment's default.
   */
  default?: string
}

/**
 * Gets the texts of a block, or nothing for a block it doesn't know.
 *
 * Compositions and fragments have keys of their own per block, while every
 * block of the bundle shares the field.
 */
export type BlockTextsResolver = (
  block: EntityContext,
) => BlockText[] | null | undefined

export type BlockDefinitionProvider = {
  /**
   * List of block bundles that contain nested blocks.
   *
   * A bundle is included if it has any field configurations
   * where it can contain other blocks.
   */
  itemBundlesWithNested: string[]

  /**
   * Allowed block types in the currently selected list.
   *
   * Computed based on the parent field of selected blocks.
   * Returns empty array if:
   * - No blocks are selected
   * - Selected blocks are in different fields
   */
  allowedTypesInList: ComputedRef<string[]>

  /**
   * Block bundles that can be used somewhere in the current context.
   *
   * Includes bundles allowed:
   * - Directly on the current entity
   * - In nested blocks allowed on the current entity
   *
   * Used for add dialogs, library, and other "available blocks" UIs.
   */
  generallyAvailableBundles: BlockBundleDefinition[]

  /**
   * Get the bundle definition for a specific block type.
   *
   * @param bundle - The block bundle ID (e.g., 'text', 'image')
   * @returns The bundle definition, or undefined if not found
   */
  getBlockBundleDefinition: (
    bundle: string,
  ) => BlockBundleDefinition | undefined

  /**
   * Get the label of a bundle.
   *
   * @param bundle - The block bundle ID (e.g., 'text', 'image')
   * @returns The label.
   */
  getBlockLabel: (bundle: string) => string

  /**
   * Get the field configuration for a specific field on an entity.
   *
   * Field configurations define allowed bundles, cardinality, and other
   * field-level settings.
   *
   * @param entityType - The entity type
   * @param entityBundle - The entity bundle
   * @param fieldName - The field name
   * @returns The field configuration, or undefined if not found
   */
  getFieldConfig: (
    entityType: string,
    entityBundle: string,
    fieldName: string,
  ) => FieldConfig | undefined

  /**
   * Map of all field configurations.
   *
   * Provides efficient lookups by entity type, bundle, and field name.
   */
  fieldConfig: ConfigMap<FieldConfig>

  /**
   * Map of editable field configurations.
   *
   * Defines which fields support inline editing and their configuration. A
   * fragment has none: its texts are what changes.
   */
  editableFieldConfig: ConfigMap<EditableFieldConfig>

  /**
   * Map of droppable field configurations.
   *
   * Defines which fields can accept dropped blocks and their behavior.
   */
  droppableFieldConfig: ConfigMap<DroppableFieldConfig>

  /**
   * Map of the fields that hold texts by key.
   *
   * Their texts are edited one by one, by the name `<field>:<key>`: see
   * getEditableField() and getEditableFields().
   */
  textsFieldConfig: ConfigMap<TextsFieldConfig>

  /**
   * Adds a resolver of the texts of blocks.
   *
   * The first resolver that knows a block gives its texts.
   */
  addBlockTextsResolver: (resolver: BlockTextsResolver) => void

  /**
   * Removes a resolver of the texts of blocks.
   */
  removeBlockTextsResolver: (resolver: BlockTextsResolver) => void

  /**
   * Gets a text of a block by its name (`field_texts:title`), as its resolver
   * gives it.
   *
   * @param host - The block.
   * @param name - The name of the text.
   * @returns The text, or undefined if the name isn't a text of the block.
   */
  getBlockText: (host: EntityContext, name: string) => BlockText | undefined

  /**
   * Gets the editable field of a block or of the page by its name.
   *
   * A field is looked up by its bundle, a text (`field_texts:title`) by the
   * block: compositions and fragments have keys of their own. Use this rather
   * than `editableFieldConfig.forName()` wherever the block is known.
   *
   * @param host - The block or the page.
   * @param name - The name of the field, or of a text.
   * @returns The configuration, or undefined if the host has no such field.
   */
  getEditableField: (
    host: EntityContext,
    name: string,
  ) => EditableFieldConfig | undefined

  /**
   * Gets the editable fields of a block or of the page: its bundle's fields
   * and its texts.
   *
   * Use this rather than `editableFieldConfig.forEntityTypeAndBundle()`
   * wherever the block is known.
   *
   * @param host - The block or the page.
   */
  getEditableFields: (host: EntityContext) => EditableFieldConfig[]

  /**
   * Get droppable field configuration for a field on a host.
   *
   * Throws an error if configuration is not found, as droppable fields
   * should always have configuration when accessed.
   *
   * @param fieldName - The field name
   * @param host - The host block or entity context
   * @returns The droppable field configuration
   * @throws Error if configuration not found
   */
  getDroppableFieldConfig: (
    fieldName: string,
    host: DraggableExistingBlock | EntityContext,
  ) => DroppableFieldConfig
}

export default async function (
  adapter: BlokkliAdapter<any>,
  selection: SelectionProvider,
  context: ComputedRef<AdapterContext>,
): Promise<BlockDefinitionProvider> {
  const bundleDefinitions = await adapter.getAllBundles()

  const fieldConfig = new ConfigMap(await adapter.getFieldConfig())
  // A fragment is the frontend's code: only its texts change. Its own fields
  // say which fragment it is, as its name does.
  const editableFieldConfigData = (
    adapter.getEditableFieldConfig ? await adapter.getEditableFieldConfig() : []
  ).filter(
    (v) =>
      v.entityType !== itemEntityType || v.entityBundle !== fragmentBlockBundle,
  )
  const editableFieldConfig = new ConfigMap(editableFieldConfigData)
  const droppableFieldConfigData = adapter.getDroppableFieldConfig
    ? await adapter.getDroppableFieldConfig()
    : []

  const droppableFieldConfig = new ConfigMap(droppableFieldConfigData)

  const textsFieldConfig = new ConfigMap(
    adapter.getTextsFieldConfig ? await adapter.getTextsFieldConfig() : [],
  )

  if (import.meta.dev) {
    const seen = new Set<string>()
    for (const field of textsFieldConfig.all()) {
      const bundleKey = field.entityType + ':' + field.entityBundle
      if (seen.has(bundleKey)) {
        console.warn(
          `[blökkli] Bundle "${field.entityBundle}" of "${field.entityType}" has more than one field of texts: the editor only uses the first.`,
        )
      }
      seen.add(bundleKey)
    }
  }

  const blockTextsResolvers: BlockTextsResolver[] = []

  function addBlockTextsResolver(resolver: BlockTextsResolver) {
    blockTextsResolvers.push(resolver)
  }

  function removeBlockTextsResolver(resolver: BlockTextsResolver) {
    const index = blockTextsResolvers.indexOf(resolver)
    if (index !== -1) {
      blockTextsResolvers.splice(index, 1)
    }
  }

  function getTextsField(host: EntityContext): TextsFieldConfig | undefined {
    return textsFieldConfig.forEntityTypeAndBundle(host.type, host.bundle)[0]
  }

  function getBlockTexts(host: EntityContext): BlockText[] {
    for (const resolver of blockTextsResolvers) {
      const texts = resolver(host)
      if (texts) {
        return texts.filter((text) => TEXT_KEY_PATTERN.test(text.key))
      }
    }
    return []
  }

  function toEditableField(
    field: TextsFieldConfig,
    text: BlockText,
  ): EditableFieldConfig {
    return {
      name: buildTextFieldName(field.name, text.key),
      entityType: field.entityType,
      entityBundle: field.entityBundle,
      label: text.label,
      type: text.markup ? 'frame' : 'plain',
      required: !!text.required,
      maxLength: field.maxLength,
      // A markup text on a field without markup: the backend would refuse
      // its frame.
      ...(field.readOnly || (text.markup && !field.markup)
        ? { readOnly: true }
        : {}),
    }
  }

  function findBlockText(
    host: EntityContext,
    field: string,
    key: string,
  ): { textsField: TextsFieldConfig; text: BlockText } | undefined {
    const textsField = getTextsField(host)
    if (!textsField || textsField.name !== field) {
      return undefined
    }
    const text = getBlockTexts(host).find((v) => v.key === key)
    return text ? { textsField, text } : undefined
  }

  function getBlockText(
    host: EntityContext,
    name: string,
  ): BlockText | undefined {
    const { field, key } = splitFieldName(name)
    return key === null ? undefined : findBlockText(host, field, key)?.text
  }

  function getEditableField(
    host: EntityContext,
    name: string,
  ): EditableFieldConfig | undefined {
    const { field, key } = splitFieldName(name)
    if (key === null) {
      return editableFieldConfig.forName(host.type, host.bundle, name)
    }

    const found = findBlockText(host, field, key)
    return found ? toEditableField(found.textsField, found.text) : undefined
  }

  function getEditableFields(host: EntityContext): EditableFieldConfig[] {
    const fields = editableFieldConfig.forEntityTypeAndBundle(
      host.type,
      host.bundle,
    )
    const textsField = getTextsField(host)
    if (!textsField) {
      return fields
    }
    const texts = getBlockTexts(host)
    if (!texts.length) {
      return fields
    }
    return [
      ...fields,
      ...texts.map((text) => toEditableField(textsField, text)),
    ]
  }

  /**
   * The allowed bundles in the current field item list.
   *
   * This always uses the parent field of the selected blocks to determine the allowed types.
   */
  const allowedTypesInList = computed(() => {
    if (!selection.items.value.length) {
      return []
    }

    // Iterate over blocks to determine if they are all part of the same field.
    let hostType = ''
    let hostBundle = ''
    let fieldName = ''
    for (let i = 0; i < selection.items.value.length; i++) {
      const block = selection.items.value[i]!
      if (
        i !== 0 &&
        (hostType !== block.host.type ||
          hostBundle !== block.host.bundle ||
          fieldName !== block.host.fieldName)
      ) {
        // Not all blocks are in the same field. Return empty array.
        return []
      }
      hostType = block.host.type
      hostBundle = block.host.bundle
      fieldName = block.host.fieldName
    }

    return (
      fieldConfig.forName(hostType, hostBundle, fieldName)?.allowedBundles || []
    )
  })

  /**
   * All item bundles that themselves have nested items.
   */
  const itemBundlesWithNested =
    fieldConfig.forEntityType(itemEntityType).map((v) => v.entityBundle) || []

  const typeMap = bundleDefinitions.reduce<
    Record<string, BlockBundleDefinition>
  >((acc, type) => {
    acc[type.id] = type
    return acc
  }, {})

  function getBlockBundleDefinition(
    bundle: string,
  ): BlockBundleDefinition | undefined {
    return typeMap[bundle]
  }

  function getBlockLabel(bundle: string): string {
    return typeMap[bundle]?.label ?? bundle
  }

  function getFieldConfig(
    entityType: string,
    entityBundle: string,
    fieldName: string,
  ): FieldConfig | undefined {
    return fieldConfig.forName(entityType, entityBundle, fieldName)
  }

  function getDroppableFieldConfig(
    fieldName: string,
    host: DraggableExistingBlock | EntityContext,
  ): DroppableFieldConfig {
    const entityType = 'itemType' in host ? host.block.host.type : host.type
    const entityBundle =
      'itemType' in host ? host.block.host.bundle : host.bundle
    const config = droppableFieldConfig.forName(
      entityType,
      entityBundle,
      fieldName,
    )

    if (!config) {
      throw new Error(
        `Missing droppable field config for field name "${fieldName}" on entity type "${entityType}" of bundle "${entityBundle}"`,
      )
    }

    return config
  }

  const bundlesAllowedOnPage = fieldConfig
    .forEntityTypeAndBundle(
      context.value.entityType,
      context.value.entityBundle,
    )
    .flatMap((v) => v.allowedBundles)
    .filter(Boolean)

  const bundlesAllowedOnBlocks =
    bundlesAllowedOnPage
      .flatMap((bundle) =>
        fieldConfig.forEntityTypeAndBundle(itemEntityType, bundle),
      )
      .flatMap((v) => v.allowedBundles) || []

  const allAllowedBundles = [
    ...bundlesAllowedOnPage,
    ...bundlesAllowedOnBlocks,
  ].filter(onlyUnique)

  const generallyAvailableBundles = bundleDefinitions.filter((v) =>
    allAllowedBundles.includes(v.id),
  )

  return {
    itemBundlesWithNested,
    allowedTypesInList,
    getBlockLabel,
    getBlockBundleDefinition,
    getDroppableFieldConfig,
    generallyAvailableBundles,
    getFieldConfig,
    editableFieldConfig,
    droppableFieldConfig,
    textsFieldConfig,
    addBlockTextsResolver,
    removeBlockTextsResolver,
    getBlockText,
    getEditableField,
    getEditableFields,
    fieldConfig,
  }
}
