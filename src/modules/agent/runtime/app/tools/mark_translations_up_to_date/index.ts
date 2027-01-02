import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import { onlyUnique } from '#blokkli/helpers'
import { mutationResultSchema, stringArrayParam } from '../schemas'
import {
  requireBundlePermission,
  requireCanChangeBlockContent,
  validateBlocksExist,
} from '../../helpers/validation'
import { outdatedAmong } from '../../helpers/outdatedTranslations'

export const paramsSchema = z.object({
  uuids: stringArrayParam(
    'The paragraphs whose translation to mark as up to date, by UUID.',
  ),
})

export const resultSchema = mutationResultSchema

export default defineBlokkliAgentTool({
  name: 'mark_translations_up_to_date',
  // A line of the system prompt's list: under 180 characters with its name.
  summary:
    "Clear the editor's mark of an outdated translation on paragraphs, once the user asks for it.",
  description:
    'Mark the translation of paragraphs as up to date, in the language that ' +
    "is edited. The editor marks a paragraph's translation as outdated " +
    "when its text changes in the page's source language, and shows the " +
    'mark to ' +
    'translators until somebody says that the translation is up to date ' +
    "again. Writing a translation doesn't clear the mark, and you don't " +
    'clear it by yourself: call this only once the user asks for it. A ' +
    "cleared mark can't be found again, only brought back with the " +
    "history's undo.\n" +
    'The paragraphs that are marked have `translationOutdated` in ' +
    "get_all_page_content, and a translation's result names those of its " +
    'paragraphs that are still marked. A paragraph that is not marked is ' +
    'left as it is, and named in the result.',
  category: 'mutation',
  modes: ['translating'],
  label($t) {
    return $t(
      'aiAgentMarkTranslationsUpToDateRunning',
      'Marking translations as up to date',
      { more: true },
    )
  },
  lazy: true,
  paramsSchema,
  resultSchema,
  requiredAdapterMethods: ['markTranslationUpToDate'],
  execute(ctx, params) {
    const { blocks, context, $t } = ctx.app

    const uuids = params.uuids.filter(onlyUnique)
    if (!uuids.length) {
      return { error: 'No paragraphs provided' }
    }
    const found = validateBlocksExist(ctx.app, uuids)
    if ('error' in found) {
      return found
    }

    const language = context.value.language
    const marked = outdatedAmong(blocks.getBlock, uuids, language)
    if (!marked.length) {
      return {
        error:
          'No translation of these paragraphs is marked as outdated in the language that is edited: there is nothing to mark as up to date.',
      }
    }

    // The mark belongs to the paragraph, as its texts do: who may not edit
    // the paragraph may not clear it.
    const denied =
      requireBundlePermission(
        ctx.app,
        found.blocks
          .filter((block) => marked.includes(block.uuid))
          .map((block) => block.bundle)
          .filter(onlyUnique),
        'edit',
      ) ?? requireCanChangeBlockContent(ctx.app, marked)
    if (denied) {
      return denied
    }

    const notOutdated = uuids.filter((uuid) => !marked.includes(uuid))

    return {
      type: 'options' as const,
      label:
        marked.length === 1
          ? $t(
              'aiAgentMarkTranslationsUpToDateDoneOne',
              'Marked 1 translation as up to date',
            )
          : $t(
              'aiAgentMarkTranslationsUpToDateDone',
              'Marked @count translations as up to date',
            ).replace('@count', String(marked.length)),
      affectedUuids: marked,
      apply: (adapter) => adapter.markTranslationUpToDate(marked, language),
      result: {
        markedUpToDate: marked,
        ...(notOutdated.length ? { wereNotOutdated: notOutdated } : {}),
      },
    }
  },
})
