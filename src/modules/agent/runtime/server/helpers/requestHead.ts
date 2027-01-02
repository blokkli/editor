import { createHash } from 'node:crypto'
import { z } from 'zod'
import type {
  ClientToolDefinition,
  PageContext,
  ServerToolMetadata,
  TranscriptSystemPrompt,
  StablePageContext,
} from '../../shared/types'
import { stablePageContext } from '../../shared/types'
import type { ProviderCapabilities } from '../providers/types'
import { buildDefinition, stripSchemaOverhead } from '../server-tools'
import type { ServerSideTool, ToolDefinitionContext } from '../server-tools'
import type { ResolvedSkill } from '../skills/types'
import { formatModes } from '../system-prompts/helpers'
import type { SystemPromptBlock } from '../system-prompts/types'
import { buildSystemPrompt } from './agentPrompt'
import { resolveSkills } from './skills'

/**
 * What every request of a conversation begins with: the system prompt and
 * the tools.
 *
 * It's built once, when the conversation begins or is restored, and sent as
 * it is from then on. The provider's cache reads only an unchanged beginning
 * (tools, then system prompt, then messages), and the model can only rely on
 * instructions and tools that stay what they were. What changes while a
 * conversation runs (the editor's state, a plan's progress, what is loaded)
 * reaches the model with the messages.
 */
export type RequestHead = {
  model: string
  capabilities: ProviderCapabilities
  systemPrompt: SystemPromptBlock[]
  /** The system prompt by its sections, for the transcript. */
  sections: TranscriptSystemPrompt[]
  /** Every tool of the conversation, by name. */
  tools: ClientToolDefinition[]
  /** Every skill of the page. */
  skills: ResolvedSkill[]
  /** What the server tools were defined with. */
  toolContext: ToolDefinitionContext
  /**
   * The tools that the conversation names and that are gone: declared so
   * that the results that refer to them stay valid, and refused when
   * called.
   */
  gone: string[]
  /** Of the model's name, the system prompt and the tools. */
  hash: string
}

/**
 * The names of the tools that the model can call. A tool that is gone is
 * declared, but isn't one of them.
 */
export function callableTools(head: RequestHead): string[] {
  return head.tools
    .map((tool) => tool.name)
    .filter((name) => !head.gone.includes(name))
}

/** Zod to JSON Schema gives the same schema each time. */
const jsonSchemas = new WeakMap<z.ZodType, Record<string, unknown>>()

function jsonSchemaOf(schema: z.ZodType): Record<string, unknown> {
  let json = jsonSchemas.get(schema)
  if (!json) {
    json = stripSchemaOverhead(z.toJSONSchema(schema)) as Record<
      string,
      unknown
    >
    jsonSchemas.set(schema, json)
  }
  return json
}

/**
 * A tool's description with the edit modes it's limited to: every tool is
 * declared whatever the mode.
 */
function describe(tool: ServerToolMetadata): string {
  return [tool.description, formatModes(tool.modes)].filter(Boolean).join(' ')
}

/**
 * A tool that an earlier result of the conversation refers to, but that the
 * page no longer has (a deploy, other permissions): the API refuses a
 * reference to a tool that isn't declared. Deferred, so the model gets this
 * definition only where such a result stands.
 */
function goneTool(name: string): ClientToolDefinition {
  return {
    name,
    description: 'This tool is no longer available. Do not call it.',
    input_schema: { type: 'object', properties: {} },
    deferred: true,
  }
}

/** By name, and not by the locale's rules: the same order on every server. */
function byName(a: { name: string }, b: { name: string }): number {
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0
}

export function buildHead(input: {
  model: string
  capabilities: ProviderCapabilities
  pageContext: PageContext
  /** The editor's tools that the client reported. */
  clientTools: ServerToolMetadata[]
  serverTools: ServerSideTool[]
  /**
   * The tools that the conversation names so far (a restored one's calls
   * and loaded tools): empty for a new one.
   */
  named?: Iterable<string>
}): RequestHead {
  const { model, capabilities, serverTools } = input
  // The client's order isn't ours to rely on: what is written from the
  // tools is the same for every conversation with the same tools.
  const clientTools = input.clientTools.toSorted(byName)
  const stable = stablePageContext(input.pageContext)
  // The backend doesn't list the paragraph types in the same order for every
  // session of a page.
  const pageContext: StablePageContext = {
    ...stable,
    bundles: stable.bundles.toSorted((a, b) =>
      byName({ name: a.id }, { name: b.id }),
    ),
  }
  const skills = resolveSkills(pageContext)

  // A lazy tool is loaded on demand where the provider can defer it.
  const deferred = (tool: ServerToolMetadata) =>
    capabilities.deferredTools && !!tool.lazy

  const toolContext: ToolDefinitionContext = {
    resolvedSkills: skills,
    deferredTools: clientTools
      .filter(deferred)
      .map((tool) => ({ name: tool.name, description: describe(tool) })),
  }

  const declared: ClientToolDefinition[] = [
    ...serverTools.flatMap((tool) => buildDefinition(tool, toolContext) ?? []),
    ...clientTools.map(
      (tool): ClientToolDefinition => ({
        name: tool.name,
        description: describe(tool),
        input_schema: jsonSchemaOf(tool.paramsSchema),
        ...(tool.lazy ? { lazy: true } : {}),
        category: tool.category,
        ...(deferred(tool) ? { deferred: true } : {}),
      }),
    ),
  ]

  // Only a provider that defers tools has results that refer to one, and
  // only a deferred tool stays out of the model's sight until then.
  const names = new Set(declared.map((tool) => tool.name))
  const gone = capabilities.deferredTools
    ? [...new Set(input.named)].filter((name) => !names.has(name)).sort()
    : []

  const tools = [...declared, ...gone.map(goneTool)].sort(byName)

  const { blocks, sections } = buildSystemPrompt({
    pageContext,
    skills,
    tools: clientTools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      ...(tool.summary ? { summary: tool.summary } : {}),
      category: tool.category,
      modes: tool.modes,
      deferred: deferred(tool),
    })),
  })

  const hash = createHash('sha256')
    .update(JSON.stringify({ model, system: blocks.map((b) => b.text), tools }))
    .digest('hex')

  return {
    model,
    capabilities,
    systemPrompt: blocks,
    sections,
    tools,
    skills,
    toolContext,
    gone,
    hash,
  }
}
