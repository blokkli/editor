import { createError, defineEventHandler, readBody } from 'h3'
import { useRuntimeConfig } from '#imports'
import { enableMock, toolDefinitions } from '#blokkli-build/agent-server'
import type { RoutingRequest, RoutingResponse } from '../shared/types'
import { stablePageContext } from '../shared/types'
import { resolveSkills } from './helpers/skills'
import { preprocessPrompt } from './helpers/routing'
import { selectedTypesNote } from './helpers/selectionNote'
import { validateAuthToken } from '#blokkli/server/helpers/authToken'

const config = useRuntimeConfig()

export default defineEventHandler(async (event): Promise<RoutingResponse> => {
  const body = await readBody<RoutingRequest>(event)

  const empty: RoutingResponse = {
    skills: [],
    tools: [],
    language: null,
    usage: null,
  }

  // Routing calls the model with the server's key: only for clients the
  // backend let in, like the WebSocket and the stream.
  const authSecret = config.blokkli?.authSecret || ''
  if (!validateAuthToken(body.authToken, authSecret, 'agent')) {
    throw createError({ statusCode: 401, message: 'Unauthorized' })
  }

  // Mock mode: a client with a mock script always sends `mockRouting` (empty
  // when the script has no routing entry), and gets it back without touching
  // the configured LLM. So the E2E suite is safe to run alongside a populated
  // `.env`, and conversations without a script are routed as usual.
  if (enableMock && body.mockRouting) {
    return {
      skills: body.mockRouting.skills ?? [],
      tools: body.mockRouting.tools ?? [],
      language: body.mockRouting.language ?? null,
      usage: null,
    }
  }

  const apiKey = config.blokkli?.agent?.apiKey
  if (!apiKey) {
    return empty
  }

  // The page's tools, as the server defines them: the ones to load, which
  // the routing picks from, and the ones that are always loaded.
  const named = new Set(body.toolNames)
  const tools = toolDefinitions.filter((tool) => named.has(tool.name))

  // Resolve skills for this page context
  const resolvedSkills = resolveSkills(stablePageContext(body.pageContext))

  // Call routing model
  const result = await preprocessPrompt(
    apiKey,
    body.prompt,
    resolvedSkills,
    tools,
    selectedTypesNote(
      body.selectedBundles,
      body.pageContext.bundles.map((bundle) => bundle.id),
    ),
  )

  if (!result) {
    return empty
  }

  return {
    skills: result.skills,
    tools: result.tools,
    language: result.language ?? null,
    usage: result.usage ?? null,
  }
})
