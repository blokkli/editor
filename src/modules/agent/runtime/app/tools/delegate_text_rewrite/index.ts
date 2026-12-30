import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import { readAgentFieldValue, resolveHost } from '../helpers'
import { runReadabilityAnalysis } from '../readability'
import { withSourceTexts } from './sourceTexts'
import {
  requireBundlePermission,
  requireCanChangeBlockContent,
} from '../../helpers/validation'
import { onlyUnique } from '#blokkli/helpers'
import { fieldDiffResultSchema } from '../schemas'
import {
  SKIPPED_READ_ONLY,
  skippedFieldsMessage,
  type SkippedField,
} from '../fieldDiffApproval'
import Component from './Component.vue'
import DetailsComponent from '../../components/FieldDiffDetails/index.vue'

const fieldSchema = z.object({
  uuid: z.string().describe('The paragraph UUID'),
  fieldName: z.string().describe('The editable field name'),
})

/**
 * The transform to perform, as a discriminated union on `template`. Each branch
 * declares exactly the parameters its template needs, so the model cannot pair a
 * template with the wrong parameters (e.g. `translate` without `targetLanguage`).
 * The heavy `fix_readability` params (issues, etc.) are resolved server-side in
 * `execute`, so that branch takes no parameters from the model.
 */
const requestSchema = z
  .discriminatedUnion('template', [
    z.object({
      template: z.literal('fix_readability'),
    }),
    z.object({
      template: z.literal('translate'),
      targetLanguage: z
        .string()
        .describe(
          'The language to translate every field into, e.g. "German". While a translation is edited, it is always that translation\'s language.',
        ),
    }),
    z.object({
      template: z.literal('rewrite'),
      instruction: z
        .string()
        .describe(
          'What to change about the texts, in a sentence or two. The writer has the texts, and the writing rules that the site set for it: repeat neither.',
        ),
    }),
    z.object({
      template: z.literal('generate_content'),
      instruction: z
        .string()
        .describe(
          'What to write into the fields. The writer has the writing rules that the site set for it: leave them out.',
        ),
      context: z
        .string()
        .optional()
        .describe(
          'What the writer has to know of the page or the topic: it sees only the fields, and states nothing that it is not given.',
        ),
    }),
  ])
  .describe(
    'What the writer does with the fields, and what that takes:\n' +
      '- fix_readability: rewrites what the readability check flags in them. No parameters: the editor adds the flagged passages.\n' +
      "- translate: translates them into `targetLanguage`. While a translation is edited, from the page's source language, whatever the fields have now. A field without a translation gets one. A translation that still says what the text in the source language says stays as it is; one that is outdated, incomplete or in another language is corrected. For another wording of a translation that is right, use rewrite and say what to change.\n" +
      '- rewrite: changes their texts as `instruction` says.\n' +
      '- generate_content: writes them anew as `instruction` says, from what `context` gives it.',
  )

export const paramsSchema = z.object({
  request: requestSchema,
  fields: z
    .array(fieldSchema)
    .describe('The fields to write, each by its paragraph and its name.'),
})

export type StreamTextFieldsParams = z.infer<typeof paramsSchema>
export type StreamTextFieldsResult = z.infer<typeof fieldDiffResultSchema>

export type ResolvedField = {
  uuid: string
  fieldName: string
  currentValue: string
  /**
   * In a translation, the text in the page's source language: what a
   * translation is made from.
   * The current text is the translation the field has, which the writer gets
   * beside it (`requestField`).
   */
  sourceValue?: string
  fieldType: 'plain' | 'markup'
  entityType: string
  entityBundle: string
}

export type ComponentParams = {
  template: string
  templateParams: Record<string, unknown>
  fields: ResolvedField[]
  /** Field references dropped because the paragraph/field doesn't exist. */
  skipped: SkippedField[]
}

export const resultSchema = fieldDiffResultSchema

export default defineBlokkliAgentTool({
  name: 'delegate_text_rewrite',
  summary:
    'Have texts rewritten, translated or written while the user watches: for several texts, or long ones.',
  description:
    "Have another model rewrite, translate or write texts, or make them easier to read. It writes them into the page while the user watches, and the user then accepts or rejects each. `request` says which of the four it does. The writer gets the current text of every field in `fields` and the site's writing rules by itself.",
  category: 'mutation',
  lazy: true,
  modes: ['editing', 'translating'],
  label($t) {
    return $t('aiAgentDelegateRewriteRunning', 'Rewriting texts', {
      more: true,
    })
  },
  paramsSchema,
  resultSchema,
  requiredAdapterMethods: ['updateFieldValueBatched'],
  component: Component,
  detailsComponent: DetailsComponent,
  buildDetails: (result) => result,
  async execute(ctx, params) {
    const { blocks, context } = ctx.app

    // Check edit permission for all block bundles
    const bundles = params.fields
      .map((f) => blocks.getBlock(f.uuid)?.bundle)
      .filter((b): b is string => !!b)
      .filter(onlyUnique)

    if (bundles.length) {
      const denied = requireBundlePermission(ctx.app, bundles, 'edit')
      if (denied) return denied
    }

    // Check ancestor restrictions
    const blockUuids = params.fields
      .map((f) => f.uuid)
      .filter((uuid) => uuid !== context.value.entityUuid)
      .filter(onlyUnique)
    if (blockUuids.length) {
      const ancestorDenied = requireCanChangeBlockContent(ctx.app, blockUuids)
      if (ancestorDenied) return ancestorDenied
    }

    const resolvedFields: ResolvedField[] = []
    const skipped: SkippedField[] = []

    for (const { uuid, fieldName } of params.fields) {
      const host = resolveHost(ctx.app, uuid)
      if (!host) {
        skipped.push({ uuid, fieldName, reason: 'paragraph not found' })
        continue
      }
      const { entityType, bundle } = host

      const read = readAgentFieldValue(
        ctx.app,
        entityType,
        uuid,
        bundle,
        fieldName,
      )
      if (!read) {
        skipped.push({ uuid, fieldName, reason: 'field not found' })
        continue
      }
      if (
        ctx.app.types.getEditableField(
          { type: entityType, bundle, uuid },
          fieldName,
        )?.readOnly
      ) {
        skipped.push({ uuid, fieldName, reason: SKIPPED_READ_ONLY })
        continue
      }
      const { fieldType, value: currentValue } = read

      resolvedFields.push({
        uuid,
        fieldName,
        currentValue,
        fieldType,
        entityType,
        entityBundle: bundle,
      })
    }

    // Nothing resolved — don't open the streaming UI for zero fields. Report the
    // invalid references so the agent can correct them.
    if (resolvedFields.length === 0) {
      return {
        error:
          skippedFieldsMessage(skipped) ??
          'No valid fields to rewrite were provided.',
      }
    }

    // The model picks a template + its params via the discriminated `request`.
    // Downstream (Component, stream, templates) consumes the legacy
    // `{ template, templateParams }` shape, so split the discriminant from its
    // inline params here.
    const { template, ...inlineParams } = params.request
    let templateParams: Record<string, unknown> = inlineParams

    // For fix_readability, auto-resolve issues from analyzers.
    if (template === 'fix_readability') {
      if (!ctx.app.readability.isAvailable.value) {
        return {
          error:
            'Readability analyzer is not configured for this project. The fix_readability template requires it.',
        }
      }
      const analysisResult = await runReadabilityAnalysis(ctx.app)

      const issues: {
        fieldIndex: number
        text: string
        impact: string
        score: number
      }[] = []

      for (let i = 0; i < resolvedFields.length; i++) {
        const field = resolvedFields[i]!
        const fieldIssues =
          analysisResult[field.uuid]?.[field.fieldName]?.issues
        if (!fieldIssues) continue

        for (const issue of fieldIssues) {
          issues.push({
            fieldIndex: i,
            text: issue.text,
            impact: issue.impact || 'moderate',
            score: issue.score ?? 0,
          })
        }
      }

      templateParams = {
        issues,
        scoreLabel: ctx.app.readability.scoreLabel.value,
        scoreReference: ctx.app.readability.getAgentContext(),
      }
    }

    // In a translation, a text is translated from the host's source
    // language into the language that is edited: neither is the model's to
    // say. Without the source language's texts (no such adapter method, or
    // the request fails), the fields' own texts are translated.
    let fields = resolvedFields
    const sourceLanguage = ctx.app.state.translation.value.sourceLanguage
    const targetLanguage = context.value.language
    const loadTexts = ctx.adapter.loadTextFieldValuesForLanguage
    if (
      template === 'translate' &&
      ctx.app.state.editMode.value === 'translating' &&
      loadTexts &&
      sourceLanguage &&
      sourceLanguage !== targetLanguage
    ) {
      try {
        const sourceTexts = ctx.app.fieldValue.withDefaultTexts(
          await loadTexts(sourceLanguage),
          sourceLanguage,
        )
        fields = withSourceTexts(resolvedFields, sourceTexts)
        templateParams = { targetLanguage, sourceLanguage }
      } catch {
        fields = resolvedFields
      }
    }

    return {
      template,
      templateParams,
      fields,
      skipped,
    } satisfies ComponentParams
  },
})
