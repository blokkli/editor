import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import { readAgentFieldValue, readBlockContentFields } from '../helpers'
import { stringArrayParam, tolerantSingularKeys } from '../schemas'
import { booleanParamWithDefault } from '../../../shared/toolParams'

export const paramsSchema = tolerantSingularKeys(
  z.object({
    uuids: stringArrayParam(
      'Array of paragraph UUIDs. To get page-level fields, pass the page UUID in this array.',
    ),
    includeNested: booleanParamWithDefault(
      'Recursively include content fields from all nested child paragraphs (default: true). Set to false to only get direct fields.',
      true,
    ),
  }),
  { uuid: 'uuids' },
)

const readOnlySchema = z
  .boolean()
  .optional()
  .describe('The user may not change this field')

const textLabelSchema = z
  .string()
  .describe('Human-readable field label: what the text is for')

const isDefaultSchema = z
  .boolean()
  .optional()
  .describe(
    "The value is the fragment's default: no text is stored. Writing an empty value keeps showing the default",
  )

const fieldSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('plain').describe('Plain text field'),
    label: textLabelSchema,
    currentValue: z.string().describe('Current field value'),
    isDefault: isDefaultSchema,
    required: z.boolean().describe('Whether this field is required'),
    maxLength: z
      .number()
      .describe('Maximum character length (0 means unlimited)'),
    readOnly: readOnlySchema,
  }),
  z.object({
    type: z.literal('markup').describe('Rich text / HTML field'),
    label: textLabelSchema,
    currentValue: z.string().describe('Current field value'),
    isDefault: isDefaultSchema,
    required: z.boolean().describe('Whether this field is required'),
    maxLength: z
      .number()
      .describe('Maximum character length (0 means unlimited)'),
    readOnly: readOnlySchema,
  }),
  z.object({
    type: z.literal('reference').describe('Entity reference field'),
    label: z.string().describe('Human-readable field label'),
    allowed: z
      .array(
        z.object({
          type: z.string().describe('The entity type (e.g., "media", "node")'),
          bundles: z
            .array(z.string())
            .describe('The bundles accepted for this entity type'),
        }),
      )
      .describe('Entity types and bundles this field accepts'),
    readOnly: readOnlySchema,
  }),
  z.object({
    type: z.literal('link').describe('Link field'),
    label: z.string().describe('Human-readable field label'),
    allowed: z
      .array(
        z.object({
          type: z.string().describe('The entity type (e.g., "media", "node")'),
          bundles: z
            .array(z.string())
            .describe('The bundles accepted for this entity type'),
        }),
      )
      .describe('Entity types and bundles this field accepts'),
    readOnly: readOnlySchema,
  }),
])

type FieldInfo = z.infer<typeof fieldSchema>
type ParagraphFields = Record<string, FieldInfo>
type Result = Record<string, ParagraphFields>

export const resultSchema = z.record(
  z.string().describe('Paragraph UUID'),
  z.record(z.string().describe('Field name'), fieldSchema),
)

function addField(
  result: Result,
  uuid: string,
  fieldName: string,
  field: FieldInfo,
) {
  if (!result[uuid]) {
    result[uuid] = {}
  }
  result[uuid][fieldName] = field
}

export default defineBlokkliAgentTool({
  name: 'get_content_fields',
  description:
    'Get all content fields (text, media, links) for a paragraph and optionally its nested children',
  category: 'query',
  lazy: true,
  volatile: true,
  prunedSummary: (r) => `fields for ${Object.keys(r || {}).length} paragraphs`,
  modes: ['readonly', 'editing', 'translating', 'review'],
  label($t) {
    return $t('aiAgentGetContentFieldsRunning', 'Getting content fields', {
      more: true,
    })
  },
  paramsSchema,
  resultSchema,
  execute(ctx, params) {
    const { blocks, state, types, $t, context, permissions } = ctx.app
    const result: Result = {}

    // Only set when the field can't be changed.
    const readOnly = (
      host: { type: string; bundle: string; uuid: string },
      fieldName: string,
    ) =>
      permissions.canEditFieldValue(host, fieldName)
        ? {}
        : { readOnly: true as const }
    const processedUuids = new Set<string>()

    function processEntity(entityUuid: string) {
      const entityType = context.value.entityType
      const entityBundle = context.value.entityBundle
      const entityHost = {
        type: entityType,
        bundle: entityBundle,
        uuid: entityUuid,
      }

      const editableConfigs = types
        .getEditableFields(entityHost)
        .filter((f) => f.type !== 'table')

      for (const config of editableConfigs) {
        const read = readAgentFieldValue(
          ctx.app,
          entityType,
          entityUuid,
          entityBundle,
          config.name,
        )
        if (!read) continue

        addField(result, entityUuid, config.name, {
          type: read.fieldType,
          label: config.label,
          currentValue: read.value,
          ...(read.isDefault ? { isDefault: true } : {}),
          required: config.required,
          maxLength: config.maxLength,
          ...readOnly(entityHost, config.name),
        })
      }

      const droppableConfigs =
        types.droppableFieldConfig.forEntityTypeAndBundle(
          entityType,
          entityBundle,
        )
      for (const config of droppableConfigs) {
        addField(result, entityUuid, config.name, {
          type: config.type as 'reference' | 'link',
          label: config.label,
          allowed: config.allowed,
          ...readOnly(entityHost, config.name),
        })
      }
    }

    function processBlock(blockUuid: string) {
      if (processedUuids.has(blockUuid)) return
      processedUuids.add(blockUuid)

      const block = blocks.getBlock(blockUuid)
      if (!block) return
      const blockHost = {
        type: ctx.itemEntityType,
        bundle: block.bundle,
        uuid: blockUuid,
      }

      for (const f of readBlockContentFields(
        ctx.app,
        blockUuid,
        ctx.itemEntityType,
        block.bundle,
      )) {
        const config = types.getEditableField(blockHost, f.fieldName)

        addField(result, blockUuid, f.fieldName, {
          type: f.fieldType,
          label: config?.label || f.fieldName,
          currentValue: f.value,
          ...(f.isDefault ? { isDefault: true } : {}),
          required: config?.required ?? false,
          maxLength: config?.maxLength ?? 0,
          ...readOnly(blockHost, f.fieldName),
        })
      }

      const droppableConfigs =
        types.droppableFieldConfig.forEntityTypeAndBundle(
          ctx.itemEntityType,
          block.bundle,
        )
      for (const config of droppableConfigs) {
        addField(result, blockUuid, config.name, {
          type: config.type as 'reference' | 'link',
          label: config.label,
          allowed: config.allowed,
          ...readOnly(blockHost, config.name),
        })
      }

      if (params.includeNested) {
        const mutatedFields = state.mutatedFields.value
        for (const field of mutatedFields) {
          if (field.entityUuid === blockUuid) {
            for (const child of field.list) {
              processBlock(child.uuid)
            }
          }
        }
      }
    }

    let hasEntity = false
    for (const uuid of params.uuids) {
      if (uuid === context.value.entityUuid) {
        hasEntity = true
        processEntity(uuid)
      } else {
        processBlock(uuid)
      }
    }

    const count = params.uuids.length
    const label =
      hasEntity && count === 1
        ? $t(
            'aiAgentGetEntityContentFieldsDone',
            'Got content fields of page entity',
          )
        : count === 1
          ? $t(
              'aiAgentGetContentFieldsDone',
              'Got content fields of @bundle block',
            ).replace(
              '@bundle',
              types.getBlockLabel(
                blocks.getBlock(params.uuids[0]!)?.bundle || 'unknown',
              ),
            )
          : $t(
              'aiAgentGetContentFieldsMultipleDone',
              'Got content fields of @count blocks',
            ).replace('@count', String(count))

    return {
      label,
      result,
      affectedUuids: params.uuids,
    }
  },
})
