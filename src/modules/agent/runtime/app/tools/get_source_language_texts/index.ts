import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import { onlyUnique } from '#blokkli/helpers'
import { tolerantSingularKeys } from '../schemas'
import { validateBlocksExist } from '../../helpers/validation'
import { pairTexts } from './texts'

export const paramsSchema = tolerantSingularKeys(
  z.object({
    uuids: z
      .array(z.string())
      .optional()
      .describe(
        "Only the texts of these paragraphs and of the ones inside them. The page's UUID: the page's own fields.",
      ),
  }),
  { uuid: 'uuids' },
)

const textSchema = z.object({
  source: z.string(),
  translation: z.string().optional(),
  untranslated: z.literal(true).optional(),
  translationOutdated: z.literal(true).optional(),
})

type Texts = Record<string, Record<string, z.infer<typeof textSchema>>>

export const resultSchema = z.object({
  sourceLanguage: z.string(),
  language: z.string(),
  texts: z.record(z.string(), z.record(z.string(), textSchema)),
})

export default defineBlokkliAgentTool({
  name: 'get_source_language_texts',
  // A line of the system prompt's list: under 180 characters with its name.
  summary:
    "While a translation is open: the page's texts in its source language, each beside its translation.",
  description:
    "Get the page's texts in its source language, each beside its translation in the language that is open, by paragraph UUID and field name. Only while the page is open in a translation.",
  category: 'query',
  lazy: true,
  // Not while the page is edited: it is then open in its source language.
  // Who can't edit may have either open, which the tool says itself.
  modes: ['readonly', 'translating', 'review'],
  requiredAdapterMethods: ['loadTextFieldValuesForLanguage'],
  label($t) {
    return $t(
      'aiAgentGetSourceLanguageTextsRunning',
      'Reading the texts in the source language',
      { more: true },
    )
  },
  paramsSchema,
  resultSchema,
  async execute(ctx, params) {
    const { blocks, context, state, fieldValue, $t } = ctx.app

    const { isTranslatable, sourceLanguage } = state.translation.value
    const language = context.value.language
    if (!isTranslatable || !sourceLanguage) {
      return {
        error: 'This page has no translations.',
      }
    }
    if (language === sourceLanguage) {
      return {
        error: `The page is open in its source language ("${sourceLanguage}"): there is no translation to compare with.`,
      }
    }

    const entityUuid = context.value.entityUuid
    const uuids = params.uuids?.filter(onlyUnique)
    const paragraphs = uuids?.filter((uuid) => uuid !== entityUuid) ?? []
    const found = validateBlocksExist(ctx.app, paragraphs)
    if ('error' in found) {
      return found
    }

    // As the editor's own translation views load them: both languages
    // through the adapter, which says per text which language it is in.
    const [source, target] = await Promise.all(
      [sourceLanguage, language].map((langcode) =>
        ctx.adapter
          .loadTextFieldValuesForLanguage(langcode)
          .then((rows) => fieldValue.withDefaultTexts(rows, langcode)),
      ),
    )

    // The page's UUID stands for the page's own fields, not for all of the
    // page: every paragraph is inside the page.
    const isWanted = (uuid: string) =>
      !uuids ||
      uuids.includes(uuid) ||
      paragraphs.some((parent) => state.isChildOf(uuid, parent))

    const texts: Texts = {}
    let count = 0
    for (const text of pairTexts(
      source ?? [],
      target ?? [],
      language,
      (uuid) =>
        !!blocks.getBlock(uuid)?.outdatedTranslations.includes(language),
    )) {
      if (!isWanted(text.uuid)) continue
      const { uuid, fieldName, ...values } = text
      texts[uuid] ??= {}
      texts[uuid][fieldName] = values
      count++
    }

    return {
      label:
        count === 1
          ? $t(
              'aiAgentGetSourceLanguageTextsDoneOne',
              'Read 1 text in the source language',
            )
          : $t(
              'aiAgentGetSourceLanguageTextsDone',
              'Read @count texts in the source language',
            ).replace('@count', String(count)),
      result: { sourceLanguage, language, texts },
      affectedUuids: paragraphs,
    }
  },
})
