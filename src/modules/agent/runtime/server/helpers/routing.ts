import { provider, models } from '#blokkli-build/agent-server'
import { createUsageTurn } from './models'
import { languageCode } from './language'
import type { ResolvedSkill } from '../skills/types'
import type { AgentModelDefinition, UsageTurn } from '../../shared/types'

export type RoutingResult = {
  skills: string[]
  tools: string[]
  /**
   * The language the user wrote the message in, as a code ("en"), where the
   * message shows one.
   */
  language?: string
  usage?: UsageTurn
}

/**
 * Resolve the routing model from the models array.
 * Uses the model with `routing: true`, or falls back to the default model.
 */
function getRoutingModel(): AgentModelDefinition | null {
  if (!models.length) return null
  return (
    models.find((m) => m.routing) ||
    models.find((m) => m.isDefault) ||
    models[0]!
  )
}

/**
 * The tools the routing never loads: what they return comes with the message
 * that is routed.
 *
 * The selection is a note of every message of the user, and a message
 * without it means that nothing was selected. The routing model sees only
 * the user's words, so "make this shorter" makes it pick the tool that reads
 * the selection, and the conversation's model then calls what was loaded for
 * it: a request for what it already has. The model can still load the tool
 * itself, to see what is selected after its own changes.
 */
const COMES_WITH_THE_MESSAGE = new Set(['get_selected_paragraphs'])

/**
 * Pre-process the user's prompt to determine which skills and lazy tools
 * should be pre-loaded before the main agent loop, and which language the
 * user writes in: the agent talks to them in it.
 *
 * Uses a fast/cheap model to analyze the prompt and return structured output.
 * Returns null when routing is not configured, or on error.
 */
export async function preprocessPrompt(
  apiKey: string,
  prompt: string,
  resolvedSkills: ResolvedSkill[],
  lazyToolSummaries: { name: string; description: string }[],
  signal?: AbortSignal,
): Promise<RoutingResult | null> {
  const routingModelDef = getRoutingModel()
  if (!routingModelDef) return null

  const tools = lazyToolSummaries.filter(
    (tool) => !COMES_WITH_THE_MESSAGE.has(tool.name),
  )
  const skillNames = resolvedSkills.map((s) => s.name)
  const toolNames = tools.map((t) => t.name)

  // Build the routing tool with enum constraints for valid names
  const properties: Record<string, unknown> = {}
  const required: string[] = []

  if (skillNames.length > 0) {
    properties['skills'] = {
      type: 'array',
      items: { type: 'string', enum: skillNames },
      description: 'Skills to pre-load based on the user prompt.',
    }
    required.push('skills')
  }

  if (toolNames.length > 0) {
    properties['tools'] = {
      type: 'array',
      items: { type: 'string', enum: toolNames },
      description: 'Tools to pre-load based on the user prompt.',
    }
    required.push('tools')
  }

  // Asked of a small model here, and named to the conversation's model: left
  // to infer it, that one follows the page's texts, which fill its context.
  properties['language'] = {
    type: 'string',
    description:
      'The language the user wrote their message in, as an ISO 639-1 code ("en", "de", "fr"). Go by the user\'s own words: not by a word, a name or a text of the page that they quote, and not by what they attach (<attachment>). An empty string when their own words show no language.',
  }
  required.push('language')

  const routeTool = {
    name: 'route_prompt',
    description:
      'Select which skills and tools are relevant for the user prompt, and name the language the user writes in.',
    input_schema: {
      type: 'object' as const,
      properties,
      required,
    },
  }

  // Build a minimal prompt listing available skills and tools
  const lines: string[] = []

  if (resolvedSkills.length > 0) {
    lines.push('Available skills:')
    for (const skill of resolvedSkills) {
      lines.push(`- ${skill.name}: ${skill.description}`)
    }
    lines.push('')
  }

  if (tools.length > 0) {
    lines.push('Available tools:')
    for (const tool of tools) {
      lines.push(`- ${tool.name}: ${tool.description}`)
    }
    lines.push('')
  }

  lines.push('User message:')
  lines.push(prompt)

  try {
    let toolInput: unknown
    let usage: UsageTurn | undefined

    const stream = provider.createStream(
      { apiKey, model: routingModelDef.name },
      {
        systemPrompt: [
          {
            text: `You are a routing layer for an AI assistant embedded in blökkli, a page editor for structured content (paragraphs/blocks). The assistant helps users create, edit, move, and manage page content using MCP tools and skills.

Given the user's message, select which skills and tools should be pre-loaded. Only select items that are clearly relevant to the request. Select nothing if the message is a simple greeting or unrelated to the available options.

Also name the language the user writes in. The assistant will talk to the user in it, whatever language the page is in.`,
          },
        ],
        messages: [{ role: 'user', content: lines.join('\n') }],
        tools: [routeTool],
        maxTokens: 256,
        toolChoice: 'any',
        signal,
      },
    )

    for await (const event of stream) {
      if (signal?.aborted) return null

      if (event.type === 'block') {
        if (event.block.type === 'tool_use' && !event.malformed) {
          toolInput = event.block.input
        }
      } else if (event.type === 'message_end') {
        usage = createUsageTurn(event, routingModelDef) ?? usage
      } else if (event.type === 'error') {
        console.warn('[blokkli:agent] Routing error:', event.error.message)
        return null
      }
    }

    if (!toolInput) return null

    const parsed = toolInput as {
      skills?: string[]
      tools?: string[]
      language?: unknown
    }

    // Validate against known names
    const validSkills = new Set(skillNames)
    const validTools = new Set(toolNames)

    return {
      skills: (parsed.skills ?? []).filter((s) => validSkills.has(s)),
      tools: (parsed.tools ?? []).filter((t) => validTools.has(t)),
      language:
        typeof parsed.language === 'string'
          ? languageCode(parsed.language)
          : undefined,
      usage,
    }
  } catch (error) {
    console.warn(
      '[blokkli:agent] Routing failed:',
      error instanceof Error ? error.message : error,
    )
    return null
  }
}
