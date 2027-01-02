import type { BlokkliApp } from '#blokkli/editor/types/app'
import type {
  FullBlokkliAdapter,
  MutationResponseLike,
  AdapterMethods,
} from '#blokkli/editor/adapter'
import type { EditMode } from '#blokkli/editor/types/state'
import {
  agentErrorTypeSchema,
  selectedBlockSchema,
  type SelectedBlock,
  type UsageTurn,
  type FieldStreamRecord,
  turnEndSchema,
} from '#blokkli/agent/shared/types'
import { z } from 'zod'
import type { Component } from 'vue'
import type {
  AgentToolName,
  AgentSkillName,
  AgentToolMap,
} from '#blokkli-build/agent-client'
import type { TextProvider } from '#blokkli/editor/providers/texts'
import type { NewParagraphNode } from '#blokkli/agent/app/helpers/mutationResult'

// ============================================================================
// Tool Definitions - Common Types
// ============================================================================

/**
 * A host entity (parent of a block).
 * Used consistently across tools for specifying block locations.
 */
export type Host = {
  type: string
  uuid: string
  field: string
}

// ============================================================================
// Tool Definitions - Mutation Actions
// ============================================================================

export type McpToolCategory = 'query' | 'mutation'

/**
 * Result shape for mutation tools after the framework applies the mutation.
 */
export type MutationToolResult =
  | {
      success: true
      historyIndex: number
      newParagraphs?: NewParagraphNode[]
    }
  | {
      success: false
      rejected?: true
    }

/**
 * Result from a query tool - includes a label for UI display
 * and the actual result data sent to the LLM.
 */
export type QueryResult<T = unknown> = {
  /** Human-readable label for display in conversation UI */
  label: string
  /** The actual result data sent to the LLM */
  result: T
  /**
   * UUIDs of blocks related to this query.
   * The framework scrolls the first one into view. Query tools never change
   * the selection — that belongs to the user.
   */
  affectedUuids?: string[]
  /**
   * Images that the model gets beside the result, and the user in the
   * tool's row: a screenshot. The model reads them before the result's
   * text, each named by its place ("Picture 1"), which is how the text
   * refers to them. `MAX_RESULT_IMAGES` at most; none where the agent takes
   * no images.
   */
  images?: ToolImage[]
}

/** An image that a tool returns: what it's made of, and its name for the user. */
export type ToolImage = {
  source: Blob | HTMLCanvasElement
  name?: string
}

/**
 * Error result that can be returned by any tool.
 */
export type ToolError = {
  error: string
  /**
   * The user may not do what the call asks: no change of its input can make
   * it succeed. The model then isn't offered to make the call again with
   * changes (`retry_tool_call`), which it is for other errors of a call
   * with a long input.
   */
  denied?: true
}

/**
 * Side-channel data that interactive tool components can attach to their
 * emitted result alongside the LLM-facing payload. The provider strips
 * these underscore-prefixed properties at the boundary so they never reach
 * the server: `details` feeds `buildDetails()`, and `skipLlmResponse` ends
 * the agent loop without an LLM reply when the user fully accepted the
 * changes.
 */
export type ToolMeta = {
  details?: unknown
  skipLlmResponse?: boolean
}

/**
 * Shape an interactive tool component emits: the LLM-facing payload merged
 * with optional side-channel metadata. Components can use this to type
 * their `emit('done', ...)` payloads in a single place.
 */
export type ComponentToolResult<T = Record<string, unknown>> = T & {
  _details?: ToolMeta['details']
  _skipLlmResponse?: ToolMeta['skipLlmResponse']
}

/**
 * Discriminated outcome returned by `executeToolLocally`. Callers branch
 * on `ok` instead of runtime-checking the shape of an `unknown` result.
 */
export type ToolOutcome =
  | { ok: false; error: string; denied?: true }
  | { ok: true; result: unknown; meta: ToolMeta; images?: ToolImage[] }

/**
 * Hierarchical API surface exposed via `provide(INJECT_AGENT_APP, ...)`.
 * Mirrors `BlokkliApp` for the editor — each member is a provider, and the
 * orchestrator's flat state/actions sit at the top level.
 */
export type AgentApp = {
  socket: import('../providers/socketProvider').SocketProvider
  conversation: import('../providers/conversationProvider').ConversationProvider
  plan: import('../providers/planProvider').PlanProvider
  tools: import('../providers/toolsProvider').ToolsProvider
  images: import('../providers/imagesProvider').ImagesProvider
} & import('../providers/agentProvider').AgentOrchestrator

/**
 * Makes specified adapter methods required (non-optional).
 */
export type RequireAdapterMethods<
  T extends FullBlokkliAdapter<any>,
  Methods extends readonly AdapterMethods[],
> = Omit<T, Methods[number]> & Required<Pick<T, Methods[number] & keyof T>>

/**
 * A mutation action returned by mutation tools.
 * The framework handles user approval and executes apply() when approved.
 *
 * @typeParam Methods - Adapter methods that are guaranteed to exist on the adapter.
 */
export type MutationAction<
  Methods extends readonly AdapterMethods[] = readonly [],
> = {
  /** Type of mutation (for UI display) */
  type: 'add' | 'delete' | 'move' | 'rewrite' | 'options'
  /** Human-readable description for UI */
  label: string
  /** The apply function - called when user accepts */
  apply: (
    adapter: RequireAdapterMethods<FullBlokkliAdapter<any>, Methods>,
  ) => Promise<MutationResponseLike<any>> | undefined
  /** Optional revert function - called when user rejects (for rewrite preview) */
  revert?: () => void
  /** Data to include in the success result sent to AI */
  result?: Record<string, unknown>
  /**
   * What the tool adds to that result once the change is saved, from the page
   * as the change left it. Called after a successful apply; what it returns
   * joins `result`. It can't fail the call: the change is saved, so an error
   * it throws only leaves its part out.
   */
  after?: () => Promise<Record<string, unknown> | undefined>
  /**
   * UUIDs of blocks affected by this mutation.
   * The framework will select these blocks and scroll them into view after apply.
   */
  affectedUuids?: string[]
}

/**
 * Context provided to tool execute functions.
 * The adapter type has required methods marked as non-optional.
 */
/** What comes of a change that a tool saves (`applyMutation`). */
export type AppliedMutation = MutationResponseLike<any> & {
  /**
   * Why the request itself failed: the connection broke, or the server had an
   * error. Whether the change was saved isn't known then.
   */
  requestFailed?: string
}

export type McpToolContext<
  Methods extends readonly AdapterMethods[] = readonly [],
> = {
  /** The blokkli app instance */
  app: BlokkliApp

  /** Item entity type from module config */
  itemEntityType: string

  /** The adapter with required methods guaranteed to exist */
  adapter: Methods extends readonly AdapterMethods[]
    ? RequireAdapterMethods<FullBlokkliAdapter<any>, Methods>
    : FullBlokkliAdapter<any>

  /** The page context built during connection, available for tools that need it */
  pageContext: import('#blokkli/agent/shared/types').PageContext | null

  /**
   * Count the tokens of a model call that the tool makes itself, in the
   * conversation's usage. Call it as soon as the call reports them: however
   * the tool ends afterwards, they were spent.
   */
  reportUsage: (usage: UsageTurn) => void

  /**
   * Keep the record of a field edit stream's request with the conversation.
   * The server sends one only where the mock is on.
   */
  recordStream: (record: FieldStreamRecord) => void

  /**
   * Save a change that the tool makes itself (a tool with a component). The
   * editor is locked meanwhile and gets the new state, and the change counts as
   * the agent's: one that is saved another way is reported to the model as the
   * user's. It never throws and shows no message: the response says what the
   * backend objected to, or that the request failed.
   */
  applyMutation: (
    callback: () => Promise<MutationResponseLike<any>> | undefined,
  ) => Promise<AppliedMutation | undefined>
}

/**
 * Base definition for an MCP tool using Zod schemas.
 *
 * For query tools (category: 'query'):
 *   execute() returns QueryResult<T> or ToolError.
 *   QueryResult includes a label for UI display and the result data.
 *
 * For mutation tools (category: 'mutation'):
 *   execute() returns a MutationAction or ToolError.
 *   The framework handles user approval and formats the response.
 *
 * For tools with a component:
 *   execute() returns data to pass to the component
 *   The component emits the final result matching resultSchema
 */
export type McpToolDefinition<
  TParamsSchema extends z.ZodType = z.ZodType,
  TResultSchema extends z.ZodType = z.ZodType,
  TMethods extends readonly AdapterMethods[] = readonly [],
  TComponent extends Component | undefined = undefined,
  TCategory extends McpToolCategory = McpToolCategory,
> = {
  /** Unique tool name (snake_case) */
  name: string

  /** Description shown to the AI model */
  description: string

  /**
   * What the tool is for, in a sentence. The system prompt lists a `lazy`
   * tool with it, in place of the description, which the model gets when it
   * loads the tool: so the list says what there is, and the description how
   * to use it. Without one, the tool is listed with its description.
   */
  summary?: string

  /** Optional icon name */
  icon?: string

  /** Tool category: 'query' for immediate execution, 'mutation' for user approval */
  category: TCategory

  /**
   * Returns the label to display while the tool is executing.
   * This is shown before the tool completes and provides its final label.
   */
  label: ($t: TextProvider) => string

  /** Zod schema for input parameters */
  paramsSchema: TParamsSchema

  /** Zod schema for the result */
  resultSchema: TResultSchema

  /** Optional: adapter methods required for this tool to be available */
  requiredAdapterMethods?: TMethods

  /**
   * Edit modes in which this tool is available.
   * - 'editing': Full access, all tools available
   * - 'translating': Only text-changing tools + query tools
   * - 'readonly': Only query tools (read-only operations)
   * - 'review': Only query tools (read-only operations)
   */
  modes: EditMode[]

  /**
   * Optional Vue component for interactive tools.
   *
   * When provided, the component receives { context, params } props and must
   * emit a 'done' event with the result. The component is responsible for:
   * - Rendering the UI for user interaction
   * - Applying changes via the adapter
   * - Emitting the final result back to the AI
   *
   * Use this for tools that need user interaction beyond simple approve/reject,
   * such as batch operations with selective approval.
   */
  component?: TComponent

  /**
   * Function to execute the tool.
   *
   * Query tools: Return QueryResult<T> with label for UI display.
   * Mutation tools: Return a MutationAction or ToolError.
   *
   * For tools with a component:
   * - The execute function is called first, and its result is passed to the component as params
   * - The component handles all user interaction and emits the final result
   */
  execute: (
    context: McpToolContext<TMethods>,
    params: z.infer<TParamsSchema>,
  ) => TComponent extends Component
    ? unknown | Promise<unknown>
    : TCategory extends 'mutation'
      ?
          | MutationAction<TMethods>
          | ToolError
          | Promise<MutationAction<TMethods> | ToolError>
      :
          | QueryResult<z.infer<TResultSchema>>
          | ToolError
          | Promise<QueryResult<z.infer<TResultSchema>> | ToolError>

  /**
   * If true, mutation tools require explicit user approval before applying.
   * When false or omitted, mutations are applied immediately.
   * Only relevant for tools with category 'mutation'.
   */
  requiresApproval?: boolean

  /**
   * If true, the LLM loads this tool before it uses it, with `load_tools` (a
   * skill or a prompt can load it too). The system prompt lists it by name
   * and description. Like every tool it's declared with the conversation's
   * first request, but deferred: its parameters stay out of the LLM's
   * context until it's loaded. With a provider or model that can't defer
   * tools, it's declared in full and this has no effect.
   */
  lazy?: boolean

  /**
   * Runtime predicate that gates tool availability.
   *
   * Called once at connection time; the tool is excluded from the list sent
   * to the LLM when this returns (or resolves to) `false`. Receives the full
   * `BlokkliApp` so it can inspect provider state — e.g. a tool that relies
   * on readability can return `app.readability.isAvailable.value`.
   *
   * Use this for capabilities that may be switched off at the project level.
   * For static dependencies on adapter methods, prefer `requiredAdapterMethods`.
   *
   * Not for what a user may do. The tools are the beginning of every
   * conversation, which the conversations of a site share in the provider's
   * cache: a list that differs by user is shared by nobody. A tool that
   * needs a permission checks it in `execute` and returns
   * `{ error, denied: true }`.
   */
  isAvailable?: (app: BlokkliApp) => boolean | Promise<boolean>

  /**
   * Optional callback that extracts detail data from the tool result.
   * Called after tool execution. The returned value is stored in memory
   * (not persisted) and passed to detailsComponent when expanded.
   */
  buildDetails?: (result: any) => unknown

  /**
   * Optional Vue component rendered inside the collapsible details area.
   * Receives { details: unknown } as props (the value from buildDetails).
   */
  detailsComponent?: Component
}

// ============================================================================
// Agent Prompt Definitions
// ============================================================================

/**
 * A tool result that was pre-computed client-side before the prompt is sent.
 * Injected into conversation history as synthetic assistant/user message pairs.
 */
export type PreSeededToolResult = {
  toolName: string
  params: Record<string, unknown>
  result: unknown
  /** Human-readable label for display in the conversation UI (client-only). */
  label: string
}

/**
 * A tool call to dispatch to the client before the LLM loop starts.
 * The server sends it as a normal tool_call and waits for the result.
 */
export type AutoExecuteTool = {
  toolName: string
  params: Record<string, unknown>
}

/**
 * Where a pre-defined prompt is offered.
 *
 * - `item`: in the dropdown of a selected block.
 * - `welcome`: on the welcome screen of the agent panel, where usually nothing
 *   is selected. Prompts must be written to work without a selection.
 */
export type AgentPromptContext = 'item' | 'welcome'

/**
 * A pre-defined agent prompt that users can select.
 */
export type AgentPromptDefinition = {
  /** Unique prompt ID */
  id: string
  /**
   * Where the prompt is offered. Defaults to `['item']`.
   */
  contexts?: AgentPromptContext[]
  /** Returns the label shown in the UI */
  getLabel: (app: BlokkliApp) => string
  /** Returns the prompt text sent to the agent */
  getPrompt: (app: BlokkliApp) => string
  /** Optional: returns the prompt text shown in the conversation UI. Defaults to getPrompt. */
  getUserPrompt?: (app: BlokkliApp) => string
  /** Lazy tool names to auto-activate when this prompt is sent. */
  tools?: AgentToolName[]
  /** Skill names to auto-load when this prompt is sent. */
  skills?: AgentSkillName[]
  /**
   * Optional async callback that runs client-side before the prompt is sent.
   * Can pre-compute tool results and declare tool calls to auto-dispatch,
   * saving LLM round trips for predictable tool sequences.
   */
  preExecute?: (ctx: {
    app: BlokkliApp
    selectedBlocks: SelectedBlock[]
    runTool: <T extends AgentToolName>(
      toolName: T,
      params: AgentToolMap[T]['params'],
    ) => Promise<PreSeededToolResult & { result: AgentToolMap[T]['result'] }>
  }) => Promise<{
    preSeededResults?: PreSeededToolResult[]
    autoExecuteTools?: AutoExecuteTool[]
  } | void>
}

/**
 * Input for a prompt factory that dynamically creates prompts at runtime.
 */
export type AgentPromptFactoryInput = {
  /**
   * Called to resolve prompts dynamically based on runtime state.
   */
  resolve: (app: BlokkliApp) => AgentPromptDefinition[] | AgentPromptDefinition
}

/**
 * A prompt factory with the __factory marker for runtime identification.
 */
export type AgentPromptFactory = AgentPromptFactoryInput & {
  __factory: true
}

/**
 * A prompt item is either a static prompt definition or a factory that produces prompts.
 */
export type AgentPromptItem = AgentPromptDefinition | AgentPromptFactory

// ============================================================================
// Agent State Types - Flat Conversation Model
// ============================================================================

/**
 * Base properties shared by all conversation items.
 */
const conversationItemBase = z.object({
  id: z.string(),
  timestamp: z.number(),
})

/** An image of the conversation: only its name, see {@link ImageAttachment}. */
const imageAttachmentSchema = z.object({
  type: z.literal('image'),
  id: z.string(),
  width: z.number(),
  height: z.number(),
  name: z.string().optional(),
})

/**
 * A user message in the conversation history.
 */
const userConversationItemSchema = conversationItemBase.extend({
  type: z.literal('user'),
  content: z.string(),
  /**
   * The id under which the server recorded this message. A retry or an edit
   * names it, so that the server replaces the message. Not set for a message
   * that never reached the server (stopped while its tools were picked).
   */
  entryId: z.string().optional(),
  /**
   * The server replaced this message, with the conversation up to it, by a
   * summary: the conversation was over its context ceiling. The user still
   * reads the message, but it can't be retried or edited: the server has no
   * entry to replace, and what the model did since is in the summary.
   */
  summarised: z.boolean().optional(),
  attachments: z
    .array(
      z.discriminatedUnion('type', [
        z.object({
          type: z.literal('text'),
          id: z.string(),
          content: z.string(),
          format: z.enum(['plaintext', 'markdown', 'html', 'csv', 'code']),
        }),
        imageAttachmentSchema,
      ]),
    )
    .optional(),
  /**
   * Editor history index at the moment this message was sent. Used by
   * retry/edit to restore the editor state before re-running the prompt.
   * Optional for back-compat with conversations persisted before this field
   * existed.
   */
  historyIndexAtSend: z.number().optional(),
  /**
   * Identity of the mutation at `historyIndexAtSend` when the snapshot was
   * taken. Compared against the current mutation at that index to detect
   * staleness — if the user manually undid + re-mutated, the snapshot is no
   * longer reachable and retry/edit must be disabled.
   */
  historySignatureAtSend: z.string().optional(),
  /**
   * Original send parameters captured so retry produces byte-identical
   * execution — important for prompt-definition-driven sends where the
   * displayed text is a friendly label but the real work was driven by
   * `selectedBlocks`, pre-computed tool results, auto-executed tools, and
   * auto-loaded tools/skills.
   *
   * Retry replays this context as-is. Edit discards `preSeededResults` and
   * `autoExecuteTools` (the intent has changed) but preserves selection,
   * tools, and skills — the edited prompt runs through a normal LLM round.
   */
  sendContext: z
    .object({
      promptId: z.string().optional(),
      serverPrompt: z.string().optional(),
      selectedBlocks: z.array(selectedBlockSchema).optional(),
      autoLoadTools: z.array(z.string()).optional(),
      autoLoadSkills: z.array(z.string()).optional(),
      preSeededResults: z
        .array(
          z.object({
            toolName: z.string(),
            params: z.record(z.string(), z.unknown()),
            result: z.unknown(),
            label: z.string(),
          }),
        )
        .optional(),
      autoExecuteTools: z
        .array(
          z.object({
            toolName: z.string(),
            params: z.record(z.string(), z.unknown()),
          }),
        )
        .optional(),
    })
    .optional(),
})

/**
 * An assistant text message in the conversation history.
 */
const assistantConversationItemSchema = conversationItemBase.extend({
  type: z.literal('assistant'),
  content: z.string(),
})

/**
 * A tool call in the conversation history.
 * Status is 'active' while executing, then 'success' or 'error' when complete.
 */
const toolConversationItemSchema = conversationItemBase.extend({
  type: z.literal('tool'),
  callId: z.string(),
  tool: z.string(),
  label: z.string(),
  status: z.enum(['active', 'success', 'error']),
  /** The images that the tool returned beside its result: what the model saw. */
  images: z.array(imageAttachmentSchema).optional(),
})

/**
 * Names of server-side tools, plus one that is synthesized client-side (not
 * a wire value): `plan_completed`.
 * Single source for the conversation item and the components that render it.
 */
export const serverToolNameSchema = z.enum([
  'load_skills',
  'load_tools',
  'create_plan',
  'complete_plan_step',
  'plan_completed',
])

export type ServerToolName = z.infer<typeof serverToolNameSchema>

/**
 * A server-side tool call result in the conversation history.
 */
const serverToolConversationItemSchema = conversationItemBase.extend({
  type: z.literal('server_tool'),
  tool: serverToolNameSchema,
  label: z.string(),
})

/**
 * What a notice tells the user about the conversation itself:
 *
 * - `conversation_summarised`: where the server replaced the conversation by
 *   a summary of it;
 * - `connection_lost`: the connection was lost, and the conversation is back
 *   at its last saved state;
 * - `stopped`: the user stopped the response;
 * - `plan_rejected`: the user rejected a plan, with the item's `reason` or
 *   without one;
 * - how a turn ended, if not with a reply that the model finished (`TurnEnd`).
 */
export const conversationNoticeSchema = z.enum([
  'conversation_summarised',
  'connection_lost',
  'stopped',
  'plan_rejected',
  ...turnEndSchema.options,
])

export type ConversationNotice = z.infer<typeof conversationNoticeSchema>

/**
 * A notice in the conversation history: a line of the panel's own, neither
 * the user's nor the assistant's.
 */
const noticeConversationItemSchema = conversationItemBase.extend({
  type: z.literal('notice'),
  notice: conversationNoticeSchema,
  /** The user's own words that belong to it: why they rejected a plan. */
  reason: z.string().optional(),
})

/**
 * An error message in the conversation history.
 */
const errorConversationItemSchema = conversationItemBase.extend({
  type: z.literal('error'),
  errorType: agentErrorTypeSchema,
})

/**
 * Discriminated union of all conversation item schemas.
 */
export const conversationItemSchema = z.discriminatedUnion('type', [
  userConversationItemSchema,
  assistantConversationItemSchema,
  toolConversationItemSchema,
  serverToolConversationItemSchema,
  noticeConversationItemSchema,
  errorConversationItemSchema,
])

export type UserConversationItem = z.infer<typeof userConversationItemSchema>
export type AssistantConversationItem = z.infer<
  typeof assistantConversationItemSchema
>
export type ToolConversationItem = z.infer<typeof toolConversationItemSchema>
export type ServerToolConversationItem = z.infer<
  typeof serverToolConversationItemSchema
>
export type NoticeConversationItem = z.infer<
  typeof noticeConversationItemSchema
>
export type ErrorConversationItem = z.infer<typeof errorConversationItemSchema>

/**
 * A conversation item that failed validation when restoring from persistence.
 * Displayed as a placeholder so the user sees something went wrong.
 */
export type UnknownConversationItem = {
  type: 'unknown'
  id: string
  timestamp: number
}

/**
 * Finalized items in conversation history (never modified after being pushed).
 */
export type ConversationItem =
  | z.infer<typeof conversationItemSchema>
  | UnknownConversationItem

/**
 * The single item currently being built (streaming text or pending tool).
 * Only one active item can exist at a time. When complete, it's pushed to conversation history.
 */
export type ActiveItem = AssistantConversationItem | ToolConversationItem

// ============================================================================
// Attachment Types
// ============================================================================

export type AttachmentFormat =
  | 'plaintext'
  | 'markdown'
  | 'html'
  | 'csv'
  | 'code'

export type TextAttachment = {
  type: 'text'
  id: string
  content: string
  format: AttachmentFormat
}

/**
 * An image the user attached, or one that a tool returned. Only its name:
 * `agent.images` has its bytes, for as long as the browser keeps them.
 */
export type ImageAttachment = {
  type: 'image'
  /** The SHA-256 of its bytes. */
  id: string
  width: number
  height: number
  /** The file's name, or what the tool calls it. */
  name?: string
}

export type Attachment = TextAttachment | ImageAttachment
