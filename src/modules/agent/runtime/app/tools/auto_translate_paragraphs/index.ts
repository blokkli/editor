import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import {
  requireBundlePermission,
  requireCanChangeBlockContent,
} from '../../helpers/validation'
import { onlyUnique } from '#blokkli/helpers'
import { fieldDiffResultSchema, stringArrayParam } from '../schemas'
import { resolveHost } from '../helpers'
import { skippedFieldsMessage, type SkippedField } from '../fieldDiffApproval'
import Component from './Component.vue'
import DetailsComponent from '../../components/FieldDiffDetails/index.vue'

export const paramsSchema = z.object({
  uuids: stringArrayParam(
    'The paragraphs to translate, by UUID: those that have no translation yet. Every text of each is translated.',
  ),
})

export type AutoTranslateParams = z.infer<typeof paramsSchema>
export type AutoTranslateResult = z.infer<typeof fieldDiffResultSchema>

/**
 * Resolved params handed to the Component after `execute` has validated the
 * UUIDs. `uuids` only contains paragraphs that exist; `skipped` lists the
 * dropped references so the Component can report them back to the agent.
 */
export type ComponentParams = {
  uuids: string[]
  skipped: SkippedField[]
}

export const resultSchema = fieldDiffResultSchema

export default defineBlokkliAgentTool({
  name: 'auto_translate_paragraphs',
  description:
    "Have the site's translation service (such as DeepL) translate paragraphs from the page's original into the language that is edited. It translates every text of the paragraphs you give it anew, in its own words: a translation that was there is replaced, its names and terms with it. Only of a composition or a fragment it leaves the texts whose translation is up to date. The user sees each translation, to accept or reject. Take it for paragraphs that have no translation yet: their texts are still in the original's language. For a paragraph that has a translation, an outdated one too (`translationOutdated: true` in get_all_page_content), use delegate_text_rewrite with the template `translate` instead: it translates from the original as well, but keeps what the translation still says rightly and changes only the rest. Use delegate_text_rewrite too when the service fails.",
  category: 'mutation',
  lazy: false,
  modes: ['translating'],
  label($t) {
    return $t('aiAgentAutoTranslateRunning', 'Auto-translating', {
      more: true,
    })
  },
  paramsSchema,
  resultSchema,
  requiredAdapterMethods: [
    'loadTextFieldValuesForLanguage',
    'requestTranslation',
    'importTranslationsBatched',
  ],
  component: Component,
  detailsComponent: DetailsComponent,
  buildDetails: (result) => result,
  execute(ctx, params) {
    if (ctx.app.state.editMode.value !== 'translating') {
      return {
        error:
          'auto_translate_paragraphs is only available when the editor is in translating mode.',
      }
    }

    const skipped: SkippedField[] = []
    const keptUuids: string[] = []

    for (const uuid of params.uuids) {
      const host = resolveHost(ctx.app, uuid)
      if (!host) {
        skipped.push({ uuid, fieldName: '*', reason: 'paragraph not found' })
        continue
      }
      keptUuids.push(uuid)
    }

    if (!keptUuids.length) {
      return {
        error:
          skippedFieldsMessage(skipped) ?? 'No paragraph UUIDs were provided.',
      }
    }

    const bundles = keptUuids
      .map((uuid) => ctx.app.blocks.getBlock(uuid)?.bundle)
      .filter((b): b is string => !!b)
      .filter(onlyUnique)

    if (bundles.length) {
      const denied = requireBundlePermission(ctx.app, bundles, 'edit')
      if (denied) return denied
    }

    const ancestorDenied = requireCanChangeBlockContent(ctx.app, keptUuids)
    if (ancestorDenied) return ancestorDenied

    return {
      uuids: keptUuids,
      skipped,
    } satisfies ComponentParams
  },
})
