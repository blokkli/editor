import { z } from 'zod'
import type {
  ClientToolDefinition,
  ClientPlanState,
  GenericTextBlock,
  GenericSkillBlock,
  ServerMessage,
} from '../../shared/types'
import type { ToolResult } from '../../shared/toolResult'
import type { ResolvedSkill } from '../skills/types'

// ============================================================================
// Plan Types (server-side, includes descriptions)
// ============================================================================

export type ServerPlanStep = {
  label: string
  description: string
  status: 'pending' | 'in_progress' | 'completed'
}

export type ServerPlan = {
  title: string
  steps: ServerPlanStep[]
}

// ============================================================================
// Context Types
// ============================================================================

/**
 * Context available when building tool definitions and schemas.
 * Lets each tool decide visibility and shape its input schema dynamically.
 */
export type ToolDefinitionContext = {
  resolvedSkills: ResolvedSkill[]
  plan: ServerPlan | null
  unloadedLazyTools: { name: string; description: string }[]
  /** All lazy tool names, including ones already activated. */
  lazyToolNames: string[]
}

/**
 * How a plan's wait for the user ended: with their answer, or because they
 * stopped the response before giving one.
 */
export type PlanAnswer = 'approved' | 'rejected' | 'stopped'

/**
 * Context passed to `handle()` — provides access to session state
 * and communication helpers each handler needs.
 */
export type ServerToolContext = {
  send: (message: ServerMessage) => void
  resolvedSkills: ResolvedSkill[]
  lazyToolNames: string[]
  activatedLazyTools: Set<string>
  loadedSkills: Set<string>
  plan: ServerPlan | null
  setPlan: (plan: ServerPlan | null) => void
  toClientPlan: () => ClientPlanState | null
  waitForPlanApproval: () => Promise<PlanAnswer>
  /** Whether any non-server tools were called since the current plan step started. */
  planStepHasWork: boolean
  /** Mark that real work was performed for the current plan step. */
  markPlanStepWork: () => void
  /** Reset the work flag (called after advancing to the next plan step). */
  resetPlanStepWork: () => void
}

// ============================================================================
// Server Tool Result
// ============================================================================

/**
 * What a server-side tool's handler returns: the call's result. A handler
 * doesn't write to the conversation itself; its result is recorded with the
 * other results of the model's response.
 */
export type ServerToolResult = {
  result: ToolResult
  /** Text for the model after the results: a loaded skill's content. */
  extraBlocks?: (GenericTextBlock | GenericSkillBlock)[]
}

// ============================================================================
// Server-Side Tool Definition
// ============================================================================

/**
 * A server-side tool.
 *
 * `inputSchema` is a callback that receives the current turn's context and
 * returns a zod schema. The schema serves double duty:
 *  - converted to JSON Schema via `z.toJSONSchema()` for the LLM, and
 *  - used for runtime validation of the LLM's response via `.parse()`.
 *
 * Static tools can ignore the context parameter; dynamic tools (e.g. those
 * with runtime enum values) use it to build the right constraints.
 *
 * `isAvailable` controls whether the tool is offered on a given turn.
 * When omitted the tool is always included.
 */
export type ServerSideTool<T extends z.ZodType = z.ZodType> = {
  name: string
  description: string
  inputSchema: (ctx: ToolDefinitionContext) => T
  /** Return false to hide this tool for the current turn. */
  isAvailable?: (ctx: ToolDefinitionContext) => boolean
  handle: (
    ctx: ServerToolContext,
    input: z.infer<T>,
  ) => Promise<ServerToolResult> | ServerToolResult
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
 * Build a ClientToolDefinition from a ServerSideTool for a given context.
 * Returns null when the tool should not be offered this turn.
 */
export function buildDefinition(
  tool: ServerSideTool,
  ctx: ToolDefinitionContext,
): ClientToolDefinition | null {
  if (tool.isAvailable && !tool.isAvailable(ctx)) {
    return null
  }
  const schema = tool.inputSchema(ctx)
  return {
    name: tool.name,
    description: tool.description,
    input_schema: stripSchemaOverhead(z.toJSONSchema(schema)) as Record<
      string,
      unknown
    >,
  }
}
