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
    'The paragraphs to translate, by UUID: every text of each that has no translation yet or an outdated one.',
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
    "Have the site's translation service (such as DeepL) translate the texts of paragraphs from the page's original into the language that is edited. It translates the texts that have no translation yet or an outdated one, and leaves the others as they are. The user sees each translation, to accept or reject. Take it when the user asks for a translation of paragraphs or of the page. To translate a text anew that is translated and up to date, or when the service fails, use delegate_text_rewrite with the template `translate`: it translates from the original too, and changes a translation only where it is wrong.",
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
