import { z } from 'zod'
import { useRuntimeConfig } from '#imports'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import {
  canWriteCompositions,
  findComposition,
  readStored,
} from '../../../agent/composition'
import { readSource } from '../../../agent/source'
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
    "Get the source of a composition paragraph: its markup and <style> block, with the current values of the paragraphs it places in their tags (an image's media, a link's link and label), and its texts in the page language. Call this before edit_composition or update_composition.",
  category: 'query',
  volatile: true,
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
