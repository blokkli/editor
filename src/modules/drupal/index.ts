import { createResolver } from '@nuxt/kit'
import { fileURLToPath } from 'node:url'
import { join } from 'pathe'
import {
  getNamedType,
  isInterfaceType,
  isObjectType,
  type GraphQLField,
} from 'graphql'
import { defineBlokkliModule } from '../defineBlokkliModule'
import { useGraphqlModuleContext } from 'nuxt-graphql-middleware/utils'

function toPascalCase(text: string) {
  return text.replace(/(^\w|_\w)/g, clearAndUpper)
}

function clearAndUpper(text: string) {
  return text.replace(/_/, '').toUpperCase()
}

function getDrupalAdapterPath(): string {
  const resolver = createResolver(fileURLToPath(new URL('./', import.meta.url)))
  return resolver.resolve('./runtime/adapter/index.js')
}

export default defineBlokkliModule({
  alterOptions(options) {
    // Set default options for blökkli starterkit setups.
    if (!options.itemEntityType) {
      options.itemEntityType = 'paragraph'
    }

    // Set default options for blökkli starterkit setups.
    if (!options.templateEntityType) {
      options.templateEntityType = 'blokkli_paragraph_template'
    }

    // Default pattern to look for blökkli components.
    // ~ resolves to the app dir (./ in Nuxt 3, ./app in Nuxt 4).
    if (!options.pattern) {
      options.pattern = [
        '~/components/Paragraph/**/*.vue',
        '~/components/Node/**/*.vue',
        '~/components/TaxonomyTerm/**/*.vue',
        '~/components/CommerceProduct/**/*.vue',
        '~/components/Storage/**/*.vue',
      ]
    }

    // Provide the default Drupal edit adapter if no custom adapter is defined.
    // If the user has a custom adapter in ~/blokkli.editAdapter.ts, the module
    // will use that one.
    // This option basically only applies if:
    // - no custom editAdapterPath is set
    // - and no custom editAdapter file exists.
    if (!options.editAdapterPath) {
      options.editAdapterPath = getDrupalAdapterPath()
    }

    // Add a default implementation for generating prop types for paragraph
    // bundles. This assumes the name of every paragraph fragment is always
    // "paragraph" + the PascalCase string of the bundle, for example:
    // bundle: "two_columns" has a fragment "paragraphTwoColumns", so the
    // generated type is "ParagraphTwoColumnsFragment".
    if (!options.getBundlePropsType) {
      options.getBundlePropsType = function (bundle) {
        return {
          typeName: `Paragraph${toPascalCase(bundle)}Fragment`,
          from: '#graphql-operations',
        }
      }
    }
  },
  setup({ context, helper }) {
    helper.addAlias('#blokkli/drupal-adapter', getDrupalAdapterPath())

    // First try to get nuxt-graphql-middleware module context without
    // throwing an error, so that we can log additional information on what
    // needs to be done.
    if (!useGraphqlModuleContext({ nullOnMissing: true })) {
      helper.logger.box(
        'Failed to load nuxt-graphql-middleware module context. Make sure that "nuxt-graphql-middleware" is placed before "@blokkli/editor" in your "modules" config in nuxt.config.ts.',
      )

      throw new Error('Failed to initialise blökkli Drupal module.')
    }

    const graphql = useGraphqlModuleContext()

    const blokkliModuleResolver = createResolver(
      fileURLToPath(new URL('./', import.meta.url)),
    )

    const filePath = blokkliModuleResolver.resolve('./runtime')
    context.helper.addAlias('#blokkli/drupal', filePath)

    /**
     * Build a map of fields for an object or interface type.
     */
    function getTypeFields(
      typeName: string,
    ): Map<string, GraphQLField<any, any>> {
      const type = graphql.schemaGetType(typeName)
      if (isObjectType(type) || isInterfaceType(type)) {
        const fields = type.getFields()
        return new Map(Object.entries(fields))
      }

      return new Map()
    }

    const queryFields = getTypeFields('Query')
    const mutationFields = getTypeFields('Mutation')

    // The paragraph types come from a query of paragraphs_blokkli's own.
    // Without it there is nothing the editor could add or name.
    if (!queryFields.has('pbGetParagraphTypes')) {
      helper.logger.box(
        'The Drupal GraphQL schema has no "pbGetParagraphTypes" query. Update the "paragraphs_blokkli" module and dump the schema again.',
      )

      throw new Error('Failed to initialise blökkli Drupal module.')
    }
    const editStateFields = getTypeFields('ParagraphsBlokkliEditState')
    const editMutationStateFields = getTypeFields('ParagraphsEditMutationState')

    // Resolve GraphQL files.
    const resolver = createResolver(
      join(fileURLToPath(new URL('./', import.meta.url)), 'graphql'),
    )

    // Features disabled because the schema lacks what they need.
    const disabledFeatures: string[] = []

    function disableFeature(feature: string) {
      disabledFeatures.push(feature)
      context.features.disableFeature(feature)
    }

    /**
     * Registers a GraphQL file.
     */
    function addGraphqlDocument(fileName: string) {
      const filePath = resolver.resolve(fileName)
      graphql.addImportFile(filePath)
    }

    /**
     * Registers a GraphQL mutation conditionally.
     *
     * If the mutation does not exist in the schema, the feature is disabled.
     */
    function addMutation(mutationName: string, feature?: string) {
      if (editMutationStateFields.has(mutationName)) {
        addGraphqlDocument(`mutations/${mutationName}.graphql`)
      } else if (feature) {
        disableFeature(feature)
      }
    }

    // Add base documents that are required for the basic blökkli features.
    const base = [
      'fragment.paragraphsBlokkliEditState.graphql',
      'fragment.paragraphsBlokkliMutatedField.graphql',
      'fragment.paragraphsBlokkliMutationItem.graphql',
      'fragment.paragraphsBlokkliMutationResult.graphql',
      'fragment.paragraphsBlokkliViolation.graphql',
      'fragment.blokkliProps.graphql',
      'fragment.paragraphsFieldItem.graphql',
      'query.pbConfig.graphql',
      'query.pbEntityConfig.graphql',
      'query.pbEditState.graphql',
    ]

    base.forEach((fileName) => {
      addGraphqlDocument('base/' + fileName)
    })

    // Older versions of the module have no focal points.
    const configInputFocalPoint = graphql.schemaGetType(
      'ParagraphsBlokkliConfigInputFocalPoint',
    )
      ? `
  ... on ParagraphsBlokkliConfigInputFocalPoint {
    defaultValueFocalPoint: defaultValue
  }`
      : ''

    // Older versions of the module have no conditions.
    const configInputConditions = graphql.schemaGetType(
      'ParagraphsBlokkliConfigInputCondition',
    )
      ? `
  visibleIf {
    name
    checked
    value
  }
  requiredIf {
    name
    checked
    value
  }`
      : ''

    graphql.addDocument(
      'blokkli:paragraphsBlokkliConfigInput',
      `
fragment paragraphsBlokkliConfigInput on ParagraphsBlokkliConfigInput {
  __typename
  name
  label
  description
  required
${configInputConditions}

  ... on ParagraphsBlokkliConfigInputText {
    defaultValueText: defaultValue
    minLength
    maxLength
    placeholder
    pattern
    multiline
    rows
  }

  ... on ParagraphsBlokkliConfigInputCheckbox {
    checkboxLabel
    defaultValueCheckbox: defaultValue
  }

  ... on ParagraphsBlokkliConfigInputOptions {
    defaultValueOptions: defaultValue
    variant
    options {
      value
      label
    }
  }
${configInputFocalPoint}
}
`,
    )

    if (queryFields.has('paragraphsBlokkliGetUsers')) {
      addGraphqlDocument('base/query.pbUsers.graphql')
    }

    // Add mutations only if they exist in the schema.
    addMutation('add')
    addMutation('swap')
    addMutation('rearrange')
    // Older versions of the module can't add a chosen paragraph type.
    if (
      editMutationStateFields
        .get('add_clipboard_text')
        ?.args.some((arg) => arg.name === 'bundle')
    ) {
      addGraphqlDocument('mutations/add_clipboard_text_bundle.graphql')
    } else {
      addMutation('add_clipboard_text')
    }
    addMutation('add_entity_reference')
    addMutation('add_entity_reference_multiple')
    addMutation('add_file')
    addMutation('add_image')
    addMutation('add_video_remote')
    addMutation('bulk_update_behavior_settings')
    addMutation('duplicate', 'duplicate')
    addMutation('move')
    addMutation('move_multiple')
    addMutation('redo')
    addMutation('remove')
    addMutation('remove_multiple')
    addMutation('replace_host_entity_media')
    addMutation('replace_media')
    addMutation('revertAllChanges', 'revert')
    addMutation('setHistoryIndex', 'history')
    addMutation('setMutationStatus')
    addMutation('takeOwnership')
    addMutation('undo')
    addMutation('update_behavior_setting')
    addMutation('update_field_value')
    addMutation('update_host_entity_field_value')
    addMutation('update_host_options')
    addMutation('add_multiple')
    addMutation('update_composition')
    addMutation('add_composition')
    addMutation('replace_entity_reference')
    addMutation('update_droppable_field')
    addMutation('bulk_update_field_values')
    addMutation('clear_outdated_translation')
    addMutation('bulk_translate_field_values')
    if (mutationFields.has('paragraphsBlokkliRequestTranslation')) {
      addGraphqlDocument('mutations/request_translation.graphql')
    }
    if (editStateFields.has('textFieldValues')) {
      addGraphqlDocument('features/textFieldValues.graphql')
      // Older versions of the module don't say whether a value is translatable.
      const textFieldValueFields = [
        'uuid',
        'fieldName',
        'value',
        'fieldType',
        'entityType',
        'entityBundle',
        'isTranslatable',
        'langcode',
        'isOutdated',
      ].filter((field) =>
        getTypeFields('ParagraphsBlokkliTextFieldValue').has(field),
      )
      graphql.addDocument(
        'blokkli:textFieldValue',
        `
fragment blokkliTextFieldValue on ParagraphsBlokkliTextFieldValue {
  ${textFieldValueFields.join('\n  ')}
}
`,
      )
    }
    addMutation('ignore_analyze')
    addMutation('unignore_analyze')

    // Feature: Comments.
    if (graphql.schemaHasType('ParagraphsBlokkliComment')) {
      addGraphqlDocument('features/comments.graphql')
    } else {
      disableFeature('comments')
    }

    // Feature: Notifications.
    if (
      queryFields.has('pbGetNotifications') &&
      queryFields.has('pbGetNotificationCount') &&
      mutationFields.has('pbMarkNotificationsAsRead')
    ) {
      addGraphqlDocument('features/notifications.graphql')
    } else {
      disableFeature('notifications')
    }

    // The tokens for Nuxt's server (the agent, compositions).
    const hasAuthToken = mutationFields.has('paragraphsBlokkliAuthToken')
    if (hasAuthToken) {
      addGraphqlDocument('features/authToken.graphql')
    }

    // Feature: Agent. Its conversations come from its own Drupal module, the
    // tokens from paragraphs_blokkli.
    if (
      hasAuthToken &&
      mutationFields.has('paragraphsBlokkliAgentConversationUpsert')
    ) {
      addGraphqlDocument('features/agent.graphql')
    } else {
      disableFeature('agent')
    }

    // Feature: Fragments. Its document has the fragment's name, which the
    // GraphQL server only has when it exposes the field.
    if (!graphql.schemaHasType('ParagraphBlokkliFragment')) {
      disableFeature('fragments')
    } else if (
      !getTypeFields('ParagraphBlokkliFragment').has('fieldBlokkliFragmentName')
    ) {
      helper.logger.warn(
        'Missing GraphQL field "fieldBlokkliFragmentName" on type "ParagraphBlokkliFragment". Please enable the field "field_blokkli_fragment_name" in your Drupal GraphQL schema configuration. The "fragments" feature will be disabled.',
      )
      disableFeature('fragments')
    } else {
      addGraphqlDocument('features/fragments.graphql')

      // An app's fragment of the same name would override the module's, and
      // blökkli's fragment component reads its fields: the build fails, as it
      // does for an invalid document.
      const fragmentsDocument = resolver.resolve('features/fragments.graphql')
      helper.nuxt.hook('nuxt-graphql-middleware:build', ({ output }) => {
        const fragment = output
          .getGeneratedCode()
          .find(
            (code) =>
              code.identifier === 'fragment' &&
              code.graphqlName === 'paragraphBlokkliFragment',
          )
        if (fragment?.filePath && fragment.filePath !== fragmentsDocument) {
          throw new Error(
            `blökkli's Drupal module provides the GraphQL fragment "paragraphBlokkliFragment": remove its definition in ${fragment.filePath}. To query more fields of a fragment paragraph, define a fragment with another name on "ParagraphBlokkliFragment" and spread it next to "...paragraphBlokkliFragment".`,
          )
        }
      })
    }

    // Feature: Transform.
    if (graphql.schemaHasType('ParagraphsBlokkliTransformPlugin')) {
      addGraphqlDocument('features/transform.graphql')
    } else {
      disableFeature('transform')
    }

    // Feature: Host Transform.
    if (graphql.schemaHasType('ParagraphsBlokkliHostTransformPlugin')) {
      addGraphqlDocument('features/transform_host.graphql')
    }

    // Feature: Library.
    if (graphql.schemaHasType('ParagraphFromLibrary')) {
      addGraphqlDocument('features/library.graphql')
      // For the library item's page (BlokkliDrupalEditLibraryItem).
      if (queryFields.has('paragraphsBlokkliLibraryItemGet')) {
        addGraphqlDocument('features/library-item.graphql')
      }
    } else {
      disableFeature('library')
    }

    // Feature: Search.
    if (graphql.schemaHasType('ParagraphsBlokkliSearchTab')) {
      addGraphqlDocument('features/search.graphql')
    } else {
      disableFeature('search')
    }

    // Feature: Conversions.
    if (graphql.schemaHasType('ParagraphsBlokkliConversion')) {
      addGraphqlDocument('features/conversions.graphql')
    } else {
      disableFeature('conversions')
    }

    // Feature: Import Existing.
    if (editMutationStateFields.has('copy_from_existing')) {
      addGraphqlDocument('features/import-existing.graphql')
    } else {
      disableFeature('import-existing')
    }

    // Feature: Block Transfer (export/import via clipboard).
    if (
      editMutationStateFields.has('import') &&
      queryFields.has('paragraphsBlokkliExportParagraphs')
    ) {
      addGraphqlDocument('features/block-transfer.graphql')
    } else {
      disableFeature('block-transfer')
    }

    // Feature: Media Library.
    if (queryFields.has('pbMediaLibraryGetResults')) {
      addGraphqlDocument('features/media-library.graphql')
    } else {
      disableFeature('media-library')
    }

    // Feature: Workspace.
    if (
      queryFields.has('paragraphsBlokkliEntitiesSearch') &&
      queryFields.has('paragraphsBlokkliEditStatesSummary')
    ) {
      addGraphqlDocument('features/workspace.graphql')
    }

    // Feature: Referenced Entities.
    if (editStateFields.has('referencedEntities')) {
      addGraphqlDocument('features/referenced-entities.graphql')
    }

    if (editStateFields.has('droppableFieldItems')) {
      addGraphqlDocument('features/droppable-field-items.graphql')
    }

    // Compositions: their sources, stored beside the signed output.
    if (editStateFields.has('compositionSource')) {
      addGraphqlDocument('features/composition.graphql')
    }

    // Feature: Preview Grant.
    if (editStateFields.has('previewUrl')) {
      addGraphqlDocument('features/preview-grant.graphql')
    } else {
      disableFeature('preview-grant')
    }

    // Feature: Templates.
    if (graphql.schemaHasType('BlokkliParagraphTemplate')) {
      const templateFields = getTypeFields('BlokkliParagraphTemplate')
      const requiredFields = [
        'uuid',
        'label',
        'description',
        'isDefault',
        'paragraphs',
      ]
      const missingFields = requiredFields.filter(
        (field) => !templateFields.has(field),
      )
      if (missingFields.length) {
        const missingFieldsString = missingFields
          .map((v) => `"${v}"`)
          .join(', ')
        helper.logger.warn(
          `Missing GraphQL fields on type "BlokkliParagraphTemplate": ${missingFieldsString}. Please enable them in your Drupal GraphQL schema configuration. The "templates" feature will be disabled.`,
        )
        disableFeature('templates')
      } else {
        addGraphqlDocument('features/templates.graphql')
      }
    } else {
      disableFeature('templates')
    }

    // Enable the new publish options.
    if (
      editStateFields.has('publishOptions') &&
      queryFields.has('pbSearchEditStates')
    ) {
      addGraphqlDocument('features/publishNew.graphql')
      const publishOptionsFragmentFields = [
        'canPublish',
        'isRevisionable',
        'hasRevisionLogMessage',
        'lastChanged',
        'revisionLogMessage',
      ]

      // paragraphs_blokkli_scheduler is enabled.
      // Add the scheduler related GraphQL mutations.
      if (editMutationStateFields.has('unschedule')) {
        addGraphqlDocument('features/scheduler.graphql')
        publishOptionsFragmentFields.push(
          'canSchedule',
          'publishOn',
          'publishLanguages',
        )
      }

      const publishOptionsFragment = `
fragment paragraphsBlokkliPublishOptions on ParagraphsBlokkliPublishOptions {
  ${publishOptionsFragmentFields.join('\n  ')}
}
`
      graphql.addDocument('blokkli:publishOptions', publishOptionsFragment)
    } else {
      addGraphqlDocument('features/publish.graphql')
    }

    // Older versions of the module don't name the field of each paragraph type
    // for pasted text.
    const clipboardRichTextFields = [
      'possibleParagraphBundles',
      ...(getTypeFields('ParagraphsBlokkliSupportedClipboardRichText').has(
        'paragraphs',
      )
        ? ['paragraphs { bundle field }']
        : []),
    ]

    graphql.addDocument(
      'blokkli:clipboardRichText',
      `
fragment blokkliClipboardRichText on ParagraphsBlokkliSupportedClipboardRichText {
  ${clipboardRichTextFields.join('\n  ')}
}
`,
    )

    // Older versions of the module can't upload files in the editor: they
    // don't say whether the user can, or which media type the files get.
    const clipboardImageFields = getTypeFields(
      'ParagraphsBlokkliSupportedClipboardImage',
    )
    const clipboardFileFields = [
      'possibleParagraphBundles',
      'maxFileSize',
      'fileExtensions',
      ...['canUpload', 'mediaBundle'].filter((field) =>
        clipboardImageFields.has(field),
      ),
    ]
    for (const type of ['Image', 'File']) {
      graphql.addDocument(
        `blokkli:clipboard${type}`,
        `
fragment blokkliClipboard${type} on ParagraphsBlokkliSupportedClipboard${type} {
  ${clipboardFileFields.join('\n  ')}
}
`,
      )
    }

    // Feature: uploading pasted and dropped files.
    if (
      queryFields.has('pbGetUploadForm') &&
      mutationFields.has('pbCreateMediaFromUploads') &&
      mutationFields.has('pbUploadToken') &&
      clipboardImageFields.has('canUpload') &&
      clipboardImageFields.has('mediaBundle')
    ) {
      // Older versions of the module can't generate an image's alt text.
      const uploadFormFields = [
        'complete',
        'inputs { ...paragraphsBlokkliConfigInput }',
        ...(getTypeFields('ParagraphsBlokkliUploadForm').has('altTextInput')
          ? ['altTextInput']
          : []),
      ]
      graphql.addDocument(
        'blokkli:uploadForm',
        `
fragment blokkliUploadForm on ParagraphsBlokkliUploadForm {
  ${uploadFormFields.join('\n  ')}
}
`,
      )
      addGraphqlDocument('features/uploads.graphql')

      // Older versions keep an upload in a temporary directory until its media
      // is created: there's nothing to delete.
      if (mutationFields.has('pbDeleteUploads')) {
        addGraphqlDocument('features/uploadsDelete.graphql')
      }
      if (mutationFields.has('pbGenerateUploadAltText')) {
        addGraphqlDocument('features/uploadsAltText.graphql')
      }
    }

    // Build the fragment for the "ParagraphsBlokkliParagraphEditContext" type.
    // A field of an object type, such as `translations`, selects all fields of
    // its type, which are scalars.
    const paragraphsBlokkliEditContextFields = [
      ...getTypeFields('ParagraphsBlokkliParagraphEditContext').entries(),
    ].map(([name, field]) => {
      const type = getNamedType(field.type)
      if (isObjectType(type)) {
        return `${name} { ${Object.keys(type.getFields()).join(' ')} }`
      }
      return name
    })

    graphql.addDocument(
      'blokkli:paragraphsBlokkliParagraphEditContext',
      `
fragment paragraphsBlokkliParagraphEditContext on ParagraphsBlokkliParagraphEditContext {
  ${paragraphsBlokkliEditContextFields.join('\n  ')}
}
`,
    )

    addMutation('set_paragraph_schedule', 'block-scheduler')

    // The paragraph types, as paragraphs_blokkli has them for the editor. Its
    // submodules add fields (the scheduler's `hasPublishOn`).
    const paragraphTypeFields = [
      ...getTypeFields('ParagraphsBlokkliParagraphType').keys(),
    ].filter((field) => {
      return [
        'id',
        'label',
        'description',
        'allowReusable',
        'isTranslatable',
        'hasPublishOn',
        'hasUnpublishOn',
        'permissions',
      ].includes(field)
    })

    graphql.addDocument(
      'blokkli:paragraphType',
      `
fragment blokkliParagraphType on ParagraphsBlokkliParagraphType {
  ${paragraphTypeFields.join('\n  ')}
}
`,
    )

    helper.logger.info(
      disabledFeatures.length
        ? `Features disabled because the Drupal GraphQL schema lacks support for them: ${disabledFeatures.join(', ')}`
        : 'The Drupal GraphQL schema supports all features.',
    )
  },
})
