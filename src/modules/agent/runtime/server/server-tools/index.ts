import { z } from 'zod'
import type {
  ClientToolDefinition,
  ClientPlanState,
  GenericTextBlock,
  GenericSkillBlock,
  ServerMessage,
  ToolCall,
} from '../../shared/types'
import type { ToolResult } from '../../shared/toolResult'
import type { ServerPlan } from '../helpers/plan'
import type { ResolvedSkill } from '../skills/types'

// ============================================================================
// Context Types
// ============================================================================

/**
 * What decides whether a server tool is declared (`isDeclared`), and what
 * its handler loads from. It holds nothing that changes while the
 * conversation runs: the tools are part of every request, which has to begin
 * as the one before it did.
 *
 * A tool's definition itself is written from none of it: the skills are the
 * page's, and the tools are what every page of a site shares in the
 * provider's cache.
 */
export type ToolDefinitionContext = {
  /** Every skill of the page. */
  resolvedSkills: ResolvedSkill[]
  /**
   * The tools the model loads before it uses them. Empty where the provider
   * can't defer tools: every tool is then declared in full.
   */
  deferredTools: { name: string; description: string }[]
}

/**
 * The user's answer to a plan that waits for it. A rejection has the reason
 * they gave, or none. `stopped`: they stopped the response before giving
 * one.
 */
export type PlanAnswer =
  | { kind: 'approved' }
  | { kind: 'rejected'; reason: string | null }
  | { kind: 'stopped' }

/**
 * Context passed to `handle()` — provides access to session state
 * and communication helpers each handler needs.
 */
export type ServerToolContext = ToolDefinitionContext & {
  send: (message: ServerMessage) => void
  /** The names of all tools of the conversation. */
  toolNames: string[]
  /** The skills whose text the conversation already holds. */
  loadedSkills: ReadonlySet<string>
  /**
   * The tools a result has made available to the model already. Each
   * result that refers to a tool puts its definition into the model's
   * context once more: a loaded tool isn't referred to again.
   */
  loadedTools: ReadonlySet<string>
  plan: ServerPlan | null
  setPlan: (plan: ServerPlan | null) => void
  toClientPlan: () => ClientPlanState | null
  waitForPlanApproval: () => Promise<PlanAnswer>
  /** A tool has done work for the plan's open step, if a plan runs. */
  markPlanStepWork: () => void
  /**
   * A call of the response that makes this one has failed before it. The
   * loop makes a response's calls in their order, each after the result of
   * the one before.
   */
  callFailed: boolean
  /**
   * The refused call that a handle names, with an input that is the
   * caller's to change. None for a handle the conversation doesn't have.
   */
  refusedCall: (handle: string) => ToolCall | undefined
}

// ============================================================================
// Server Tool Result
// ============================================================================

/**
 * The result of a call to a server-side tool. A handler doesn't write to the
 * conversation itself; its result is recorded with the other results of the
 * model's response.
 */
export type ServerToolResult = {
  result: ToolResult
  /** Text for the model after the results: a loaded skill's content. */
  extraBlocks?: (GenericTextBlock | GenericSkillBlock)[]
  /**
   * The user's answer has made the rest of the response pointless (a plan
   * they rejected): the calls after this one aren't made, and get this text
   * as their error. The loop reads a response's later blocks only after a
   * handler returns.
   */
  cancelsLaterCalls?: string
  /**
   * The turn ends with this response: it's recorded, and no request follows
   * it. For a result that leaves the model nothing to go on from.
   */
  endsTurn?: true
}

/**
 * What a server-side tool's handler returns: the call's result, or a call of
 * one of the page's tools to make in its place (`retry_tool_call`). That call
 * runs as if the model had made it, and its result is the result.
 */
export type ServerToolAnswer = ServerToolResult | { call: ToolCall }

// ============================================================================
// Server-Side Tool Definition
// ============================================================================

/**
 * A server-side tool.
 *
 * `inputSchema` returns a zod schema. The schema serves double duty:
 *  - converted to JSON Schema via `z.toJSONSchema()` for the LLM, and
 *  - used for runtime validation of the LLM's response via `.parse()`.
 *
 * It gets no context: a definition is the same in every conversation of a
 * site, whatever the page has. A tool that takes names (of skills, of tools)
 * takes any string, and `handle` answers for one that isn't there.
 *
 * A tool is declared for a whole conversation or not at all (`isDeclared`):
 * the list of tools never changes while one runs. A call that isn't
 * possible right now is refused by `handle`, with the reason.
 */
export type ServerSideTool<T extends z.ZodType = z.ZodType> = {
  name: string
  description: string
  inputSchema: () => T
  /**
   * Return false to leave this tool out of the conversation's tools. Only
   * for what the site or the provider decides: a tool that one page has and
   * another doesn't keeps the two from sharing anything in the cache.
   */
  isDeclared?: (ctx: ToolDefinitionContext) => boolean
  handle: (
    ctx: ServerToolContext,
    input: z.infer<T>,
  ) => Promise<ServerToolAnswer> | ServerToolAnswer
}

/**
 * Identity function for type inference when defining a server-side tool.
 */
export function defineServerSideTool<T extends z.ZodType>(
  tool: ServerSideTool<T>,
): ServerSideTool<T> {
  return tool
}

// ============================================================================
// Helpers
// ============================================================================

/**
 * Recursively strip what tells the model nothing from a JSON Schema object,
 * to save tokens: `$schema`, `additionalProperties` without a schema (`false`
 * on every object, `{}` on a loose one) and `propertyNames` (Zod's for a
 * record's string keys). A record's value schema stays: it's all the model
 * knows of a record's values.
 */
export function stripSchemaOverhead(obj: unknown): unknown {
  if (Array.isArray(obj)) {
    return obj.map(stripSchemaOverhead)
  }
  if (typeof obj === 'object' && obj !== null) {
    const result: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(obj)) {
      if (key === '$schema' || key === 'propertyNames') continue
      if (key === 'additionalProperties' && !hasSchema(value)) continue
      result[key] = stripSchemaOverhead(value)
    }
    return result
  }
  return obj
}

function hasSchema(value: unknown): boolean {
  return (
    typeof value === 'object' && value !== null && Object.keys(value).length > 0
  )
}

/**
 * Build a ClientToolDefinition from a ServerSideTool for a conversation.
 * Returns null when the tool isn't declared for it.
 */
export function buildDefinition(
  tool: ServerSideTool,
  ctx: ToolDefinitionContext,
): ClientToolDefinition | null {
  if (tool.isDeclared && !tool.isDeclared(ctx)) {
    return null
  }
  const schema = tool.inputSchema()
  return {
    name: tool.name,
    description: tool.description,
    input_schema: stripSchemaOverhead(z.toJSONSchema(schema)) as Record<
      string,
      unknown
    >,
  }
}
