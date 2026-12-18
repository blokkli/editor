import { z } from 'zod'
import { useRuntimeConfig } from '#imports'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import {
  canWriteCompositions,
  findComposition,
  readStored,
} from '../../../agent/composition'
import { readParagraphValues, readSource } from '../../../agent/source'
import { contentFieldValueSchema } from '#blokkli/agent/app/tools/schemas'
import { readOwnOption } from '../../../agent/options'
import { tokens } from '#blokkli-build/composition-definitions'
import { readTexts } from '../../../agent/texts'
import {
  verifyComposition,
  type CompositionPublicKey,
} from '../../../shared/verify'

/** What the agent should know when the page doesn't show the composition. */
const NOTICES = {
  invalid:
    "Its signature doesn't verify, so the page doesn't show it. Writing it again (update_composition with this source) compiles and signs it again.",
  revoked:
    'It was signed with a key that has been revoked, so the page shows it without its styles. Writing it again (update_composition with this source) signs it again.',
  unsupported:
    "This browser can't check signatures (the editor isn't on an https address), so the page doesn't show it here.",
}

export default defineBlokkliAgentTool({
  name: 'get_composition',
  description:
    "Get the source of a composition paragraph: its markup and <style> block, its texts in the page language, and the current values of the paragraphs it places (an image's media, a link's link and label). Call this before edit_composition or update_composition. Once is enough: an edit's result shows the lines it changed, and every write returns the source's new version. Read again when an old_string isn't found or a version is refused.",
  category: 'query',
  // Not volatile: the source only changes through the writes, whose results
  // say what changed, and a write from an outdated read is refused (an edit's
  // old_string, update_composition's version).
  lazy: true,
  prunedSummary: () => 'composition source',
  modes: ['editing', 'readonly', 'translating', 'review'],
  isAvailable: canWriteCompositions,
  requiredAdapterMethods: ['getCompositionSource'],
  label($t) {
    return $t('aiAgentGetCompositionRunning', 'Reading the composition', {
      more: true,
    })
  },
  paramsSchema: z.object({
    uuid: z.string().describe('UUID of the composition paragraph'),
  }),
  resultSchema: z.object({
    source: z.string(),
    version: z
      .string()
      .describe(
        "The source's version, which update_composition takes: it changes with every change of the source",
      ),
    paragraphs: z
      .record(
        z.string(),
        z.object({
          contentFields: z.record(z.string(), contentFieldValueSchema),
        }),
      )
      .describe(
        'The current values of the paragraphs the source places, by key, as create_composition, update_composition and edit_composition take them in paragraphs',
      ),
    texts: z
      .record(z.string(), z.string())
      .describe(
        'The texts the source refers to, by key, in the page language: a markup text (v-html="texts.key") as stored HTML',
      ),
    frame: z
      .record(z.string(), z.string())
      .optional()
      .describe(
        'The frame it is in: its option and the value, which create_composition and update_composition set in options',
      ),
    notice: z
      .string()
      .optional()
      .describe("Why the page doesn't show the composition as written"),
  }),
  async execute(ctx, params) {
    const target = findComposition(ctx.app, params.uuid)
    if ('error' in target) return target
    const read = await readSource(ctx.app, params.uuid, target)
    if ('error' in read) return read

    const stored = readStored(ctx.app, params.uuid, target.optionKey)
    const config = useRuntimeConfig().public.blokkli?.composition as
      | { publicKeys?: CompositionPublicKey[]; revokedKeys?: string[] }
      | undefined
    const outcome = stored
      ? await verifyComposition(
          stored,
          config?.publicKeys ?? [],
          config?.revokedKeys ?? [],
        )
      : 'verified'

    // The frame, when an option of the paragraph picks it.
    const frameOption =
      tokens.frame && 'option' in tokens.frame ? tokens.frame.option : null
    const frameValue = frameOption
      ? readOwnOption(ctx.app, target, params.uuid, frameOption)
      : undefined

    return {
      label: ctx.app.$t('aiAgentGetCompositionDone', 'Read the composition'),
      result: {
        source: read.source,
        version: read.version,
        paragraphs: readParagraphValues(
          ctx.app,
          params.uuid,
          target,
          read.tree,
        ),
        texts: readTexts(ctx.app, params.uuid, target.textsField),
        ...(frameOption && frameValue
          ? { frame: { [frameOption]: frameValue } }
          : {}),
        ...(outcome !== 'verified' ? { notice: NOTICES[outcome] } : {}),
      },
      affectedUuids: [params.uuid],
    }
  },
})
