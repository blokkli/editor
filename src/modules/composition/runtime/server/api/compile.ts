import { createError, defineEventHandler, readBody } from 'h3'
import { useRuntimeConfig } from '#imports'
import { validateAuthToken } from '#blokkli/server/helpers/authToken'
import { compositionChildren } from '#blokkli-build/composition-children'
import { components, tokens } from '#blokkli-build/composition-definitions'
import { reservedIds } from '#blokkli-build/composition-config'
import { compileComposition } from '../compiler'
import { getSiteClasses } from '../../helpers'
import { signComposition } from '../compiler/sign'
import type { CompilerContext } from '../compiler/types'
import { COMPOSITION_NO_KEY_MESSAGE } from '../../shared/format'
import type { CompositionCompileResponse } from '../../shared/format'
import { encodeComposition } from '../../shared/compact'

/** What the compiler knows of the project: the same for every request. */
const context: CompilerContext = {
  paragraphs: Object.fromEntries(
    Object.entries(compositionChildren).map(([bundle, child]) => [
      child.tag,
      { bundle, textField: child.textField, rootTag: child.rootTag },
    ]),
  ),
  components,
  breakpoints: Object.keys(tokens.breakpoints),
  tokens: tokens.groups,
  siteClasses: getSiteClasses(tokens),
  reservedIds,
}

/**
 * Compiles, checks and signs a composition's source, for a user the backend
 * gave a token for compositions ("write blokkli compositions"). The token may
 * be used again within its five minutes: the route keeps no state. Whatever
 * the source holds, what it signs is safe to render: what the compiler doesn't
 * allow is refused, with the line.
 */
export default defineEventHandler(
  async (event): Promise<CompositionCompileResponse> => {
    const body = await readBody<{ authToken?: unknown; source?: unknown }>(
      event,
    )
    const config = useRuntimeConfig()

    if (
      !validateAuthToken(
        body?.authToken,
        config.blokkli?.authSecret || '',
        'composition',
      )
    ) {
      throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
    }
    if (typeof body.source !== 'string') {
      throw createError({ statusCode: 400, statusMessage: 'source is missing' })
    }
    const privateKey = config.blokkli?.composition?.privateKey
    if (!privateKey) {
      throw createError({
        statusCode: 503,
        statusMessage: COMPOSITION_NO_KEY_MESSAGE,
      })
    }

    const result = compileComposition(body.source, context)
    if (!result.success) return result
    return {
      success: true,
      // The short form, as every page view loads it; the source goes beside
      // it, for the editor only.
      value: signComposition(
        JSON.stringify(encodeComposition(result.compiled)),
        privateKey,
      ),
      source: result.source,
      children: result.children,
      texts: result.texts,
      lines: result.lines,
      warnings: result.warnings,
    }
  },
)
