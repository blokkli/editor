import { z } from 'zod'

// ============================================================================
// Model Definition
// ============================================================================

/**
 * How much a model thinks and writes in a response.
 */
export type AgentModelEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'

/**
 * Defines an AI model with optional pricing for cost calculation.
 */
export type AgentModelDefinition = {
  /** Model identifier passed to the AI provider (e.g. 'claude-haiku-5-5'). */
  name: string
  /** Human-readable label shown in the UI. */
  label: string
  /** Whether this is the default model. The first model is used if none is marked. */
  isDefault?: boolean
  /**
   * Whether this model is used for prompt routing.
   * When true, the agent makes a fast LLM call before the main loop to
   * pre-load relevant skills and tools based on the user's first message.
   * If no model has `routing: true`, the default model is used.
   */
  routing?: boolean
  /**
   * Per-million-token pricing. When set, cost is computed and shown in the UI.
   * `cacheWrite` is the price of what the provider keeps for five minutes,
   * `cacheWrite1h` of what it keeps for an hour (the system prompt). Without
   * `cacheWrite1h`: twice the input's price, as Anthropic charges.
   */
  pricing?: {
    input: number
    cacheWrite: number
    cacheWrite1h?: number
    cacheRead: number
    output: number
  }
  /**
   * The most output tokens a response of this model may have, the model's
   * thinking included. Without it: 64,000 for Claude models from 4.5 on,
   * 16,384 for any other. A limit above the model's own fails every request.
   */
  maxOutputTokens?: number
  /**
   * How much the model thinks and writes in a response of a conversation or
   * of a field edit stream: a higher level takes more output tokens and more
   * time. Without it, the model's own default applies, which differs by
   * model: `medium` for Claude Sonnet 5.6, `high` for Claude Sonnet 5.5. A
   * level that the model doesn't have fails every request.
   */
  effort?: AgentModelEffort
  /**
   * Whether the model takes images. Without it, it does. With `false`, the
   * agent's input takes none, and the model is told of the images that a
   * conversation has from before that they aren't available.
   */
  images?: boolean
}

// ============================================================================
// Generic Message Types (used by both server and client)
// ============================================================================

/**
 * Text content block in a message.
 */
export type GenericTextBlock = {
  type: 'text'
  text: string
}

/**
 * Skill content block - loaded skill guidelines injected into the conversation.
 * Providers serialize this as a text block for the API.
 */
export type GenericSkillBlock = {
  type: 'skill'
  name: string
  text: string
}

/**
 * A fact the server observed and tells the model: the editor's state, that
 * the user stopped a response, that a response was cut off. It's stored with
 * the conversation where it was observed and never changed. Not the user's
 * words: a provider sends it apart from them, as a system message where the
 * model takes one among the messages.
 *
 * `data` marks a note that holds text from the page (its title). A system
 * message would give that text the operator's authority, so such a note is
 * always text of the user's message.
 */
export type GenericNoteBlock = {
  type: 'note'
  text: string
  data?: true
}

/**
 * An image in a message, always a JPEG. The conversation only names it: its
 * bytes are kept beside it, in the open session on the server and in the
 * user's browser, so that they aren't saved with every turn.
 */
export type GenericImageBlock = {
  type: 'image'
  /** The SHA-256 of the bytes, in hex. */
  id: string
  width: number
  height: number
}

/**
 * Tool use content block - assistant requesting tool execution.
 */
export type GenericToolUseBlock = {
  type: 'tool_use'
  id: string
  name: string
  input: unknown
}

/**
 * Tool result content block - result of tool execution.
 */
export type GenericToolResultBlock = {
  type: 'tool_result'
  tool_use_id: string
  content: string
  is_error?: boolean
  /**
   * The tools this result makes available to the model, by name. Where the
   * provider defers tools, they are sent in place of `content`: the API
   * takes no text beside them.
   */
  references?: string[]
  /**
   * Set on the result of a refused call that the model can make again with
   * changes (`retry_tool_call`). Never sent: the result's text names the
   * handle.
   */
  refused?: RefusedCall
  /**
   * The images that the tool returned beside its text: a screenshot. The
   * model gets them before the text, each named by its place ("Picture 1").
   * Never with `references`, nor with an error.
   */
  images?: ResultImage[]
}

/**
 * An image of a tool's result, named as an image of a message is. `lost` is
 * only set in what a request sends: the model can't get the image, and reads
 * a sentence in its place.
 */
export type ResultImage = ImageRef & { lost?: true }

/** A call of a tool: the tool's name and the call's input. */
export type ToolCall = {
  name: string
  input: Record<string, unknown>
}

/**
 * What is kept of a refused call for `retry_tool_call`, which makes it again
 * with changes instead of the model writing its whole input again.
 */
export type RefusedCall = {
  /** What the model names the call by: "r1", "r2", … */
  handle: string
  /**
   * The call that was refused, when it isn't the one the model wrote: the
   * result of a retry answers the refused call with the retry's changes.
   */
  call?: ToolCall
}

/**
 * The model's reasoning before or between what it writes: a thinking block
 * of Anthropic's API, a reasoning item of OpenAI's.
 *
 * It's the provider's own block, as it was received. It's sent back in its
 * place with the response it is part of, and never read or changed here: the
 * provider checks that it comes back as it was. A request to another
 * provider leaves it out.
 */
export type GenericReasoningBlock = {
  type: 'reasoning'
  /** The provider whose block it is (`AIProvider.name`). */
  provider: string
  block: Record<string, unknown>
}

/**
 * Content block in a message.
 */
export type GenericContentBlock =
  | GenericTextBlock
  | GenericSkillBlock
  | GenericNoteBlock
  | GenericImageBlock
  | GenericToolUseBlock
  | GenericToolResultBlock
  | GenericReasoningBlock

/**
 * Generic message format used internally.
 * Provider implementations convert to/from this format.
 */
export type GenericMessage = {
  role: 'user' | 'assistant'
  content: string | GenericContentBlock[]
}

// ============================================================================
// Conversation Persistence Types
// ============================================================================

/**
 * The conversation as the server stores it, sent to the client after each
 * turn. The client keeps both strings as they are and sends them back to
 * restore the conversation: only the server reads `state`, and it only takes
 * one that its own `hash` (an HMAC of the whole string) fits.
 */
export type ConversationStateSnapshot = {
  state: string
  hash: string
}

/**
 * Why the server doesn't restore a stored conversation.
 *
 * - `busy`: the agent works on the conversation that is open.
 * - `signature`: the state's signature doesn't fit. Another secret signed
 *   it (the secret changed, or the state comes from another environment),
 *   or it isn't what the server sent.
 * - `newer`: a newer version of the server stored it.
 * - `unreadable`: this server signed it and can't read it: an older version
 *   stored it, or it is broken. It can never be restored.
 */
export type RestoreRefusal = 'busy' | 'signature' | 'newer' | 'unreadable'

// ============================================================================
// Page Context Types
// ============================================================================

/**
 * Content field metadata for a block bundle.
 * Unifies editable text fields and droppable reference/link fields.
 */
export type BlockBundleContentField = (
  | { name: string; label: string; type: 'plain' | 'markup' }
  | {
      name: string
      label: string
      type: 'reference' | 'link'
      allowed: { type: string; bundles: string[] }[]
    }
) & {
  /** The user may not change the field. */
  readOnly?: boolean
}

/**
 * Block field (nested blocks) metadata for a block bundle.
 */
export type BlockBundleBlockField = {
  name: string
  label: string
  allowedBundles: string[]
  cardinality: number
  /** The user may not change what the field holds. */
  readOnly?: boolean
}

/**
 * Block bundle definition with field metadata.
 */
export type BlockBundle = {
  id: string
  label: string
  description?: string
  contentFields: BlockBundleContentField[]
  paragraphFields: BlockBundleBlockField[]
}

/**
 * Edit mode determines what actions the user is allowed to perform.
 */
export type EditMode = 'readonly' | 'editing' | 'translating' | 'review'

/**
 * Server-side tool metadata extracted at build time.
 * Contains only static properties needed by the server — no execute(), label(),
 * component, or other runtime-only fields.
 */
export type ServerToolMetadata = {
  name: string
  description: string
  /** What the tool is for, in a sentence: its line in a list of tools. */
  summary?: string
  category: 'query' | 'mutation'
  modes: EditMode[]
  paramsSchema: z.ZodType
  lazy?: boolean
  requiredAdapterMethods?: string[]
}

/**
 * Fragment definition for reusable content blocks.
 */
export type Fragment = {
  name: string
  label: string
  description?: string
}

/**
 * Page context sent from client to server on init.
 * Provides the AI agent with knowledge of the page and available block types.
 */
export type PageContext = {
  /** The page title */
  title: string
  /** The page entity type (use this as parent.type when adding root-level blocks) */
  entityType: string
  /** The page entity UUID (use this as parent.uuid when adding root-level blocks) */
  entityUuid: string
  /** The page bundle machine name (e.g., "page", "article") */
  entityBundle: string
  /** The page bundle label (e.g., "Article", "Landing Page") */
  bundleLabel: string
  /** The item entity type for blocks */
  itemEntityType: string
  /** Available block bundles */
  bundles: BlockBundle[]
  /** The UI/interface language code (e.g., "en", "de") */
  interfaceLanguage: string
  /** The content/entity language code (e.g., "en", "de") */
  entityLanguage: string
  /**
   * The code of the page's source language, for a page that can have
   * translations: they are made from it. It stays as it is, whatever
   * language is open.
   */
  sourceLanguage?: string
  /** Whether the entity is published or null if entity is not publishable */
  isPublished: boolean | null
  /** The current edit mode - determines what actions are available */
  editMode: EditMode
  /** Available fragments (reusable content blocks) */
  fragments: Fragment[]
  /** Content fields on the page entity itself (e.g., lead text, hero image) */
  entityContentFields: BlockBundleContentField[]
  /** The fields of the page entity itself that hold blocks. */
  entityParagraphFields: BlockBundleBlockField[]
  /** Available content search tabs (for the search_content tool) */
  contentSearchTabs?: {
    id: string
    title: string
    types: { type: string; bundles: string[] }[]
  }[]
}

// ============================================================================
// Error Types
// ============================================================================

/**
 * Classified error categories for AI provider errors.
 * Both Anthropic and OpenAI SDKs map to these via HTTP status codes.
 */
export const agentErrorTypeSchema = z.enum([
  'authentication', // 401 — bad API key
  'rate_limit', // 429 — too many requests
  'overloaded', // 529 (Anthropic) / 503 — service overloaded
  'not_found', // 404 — invalid model or endpoint
  'bad_request', // 400 — malformed request
  'connection', // Network/connection failure
  'unauthorized', // WebSocket auth token invalid or missing
  'unknown', // Anything else
])

export type AgentErrorType = z.infer<typeof agentErrorTypeSchema>

// ============================================================================
// Plan Types
// ============================================================================

/**
 * A step of a plan as the user sees it.
 */
export type ClientPlanStep = {
  label: string
  /** What the agent will do in it, as markdown: the user approves it. */
  description: string
  status: 'pending' | 'in_progress' | 'completed'
}

/**
 * Plan state sent to the client.
 */
export type ClientPlanState = {
  title: string
  steps: ClientPlanStep[]
}

// ============================================================================
// Usage Tracking
// ============================================================================

/**
 * Token pricing rates per million tokens, captured at the time of the turn.
 */
export type UsagePricing = {
  input: number
  cacheWrite: number
  /** For what is kept an hour. Without it: twice the input's price. */
  cacheWrite1h?: number
  cacheRead: number
  output: number
}

/**
 * A single usage turn as sent by the server and stored by the client.
 * Contains raw token counts and the pricing that was active at the time,
 * so cost can be computed correctly even after pricing changes.
 */
export type UsageTurn = {
  inputTokens: number
  outputTokens: number
  /** All tokens written to the cache, whatever their lifetime. */
  cacheCreationInputTokens: number
  /** How many of them are kept for an hour, when the provider says so. */
  cacheCreation1hInputTokens?: number
  cacheReadInputTokens: number
  pricing: UsagePricing | null
}

// ============================================================================
// Transcript Types
// ============================================================================

/**
 * One request of a field edit stream, as the route sent it to the model, and
 * what the model wrote. The conversation's transcript doesn't have it: the
 * stream is a request of its own. The route tells it to the editor only where
 * the mock is on (the dev server, an E2E build).
 */
export type FieldStreamRecord = {
  /** When the response ended, in milliseconds since the epoch. */
  at: number
  template: string
  model: string
  system: string
  message: string
  /** The response's text, before the parser made edits of it. */
  response: string
}

/**
 * What a section of the system prompt is written from, and so who shares
 * it: `site` (nothing of the page: every conversation of a site), `skills`
 * (the page's skills: the pages with the same skills), `pageType` (the
 * page's type: the pages of that type) or `page` (the page itself: the
 * conversations on it). The system prompt has them in this order.
 */
export type SystemPromptScope = 'site' | 'skills' | 'pageType' | 'page'

/**
 * A single system prompt entry in the structured transcript.
 */
export type TranscriptSystemPrompt = {
  id: string
  name: string
  content: string
  scope: SystemPromptScope
}

/**
 * A single message in the structured transcript.
 */
export type TranscriptMessage = {
  type: 'agent' | 'user'
  /** The message as it is sent to the model. */
  seen: GenericContentBlock[]
  /**
   * Written by the server itself: not the user's message, the model's
   * response or the results of its calls.
   */
  harness?: true
}

/**
 * Tool definition as included in the transcript.
 */
export type TranscriptToolDefinition = {
  name: string
  description: string
  input_schema: Record<string, unknown>
  /** Declared, but not before the model until a result refers to it. */
  deferred?: true
}

/**
 * Why a request has nothing before it to begin with: the conversation is new
 * or was restored. `rebuilt`: restored, with another model, system prompt or
 * other tools than those it was stored with. `truncated`: it was cut back to
 * an earlier message (a retry, an edited prompt), so only what was kept is
 * compared. `cut`: it starts again from a summary, so no message is.
 * `stripped`: the provider refused the reasoning of the earlier responses,
 * which is left out from here on, so the messages are compared without it.
 */
export type RequestBaseline =
  | 'new'
  | 'restored'
  | 'rebuilt'
  | 'truncated'
  | 'cut'
  | 'stripped'

/**
 * One thing a request changed of what the request before it had sent.
 */
export type RequestChange = {
  part: 'model' | 'system' | 'tools' | 'messages'
  /** For a person to read: which block, message or tools. */
  detail: string
}

/**
 * What the prefix guard found for one request. A request has to begin with
 * the one before it: the same model, system prompt and tools, and the same
 * messages with new ones after them. The provider's cache reads only an
 * unchanged beginning, and a thinking block is only valid after one.
 */
export type RequestVerdict = {
  /** Nothing of what was compared has changed. */
  unchanged: boolean
  /** Set when not everything was compared, with the reason. */
  baseline?: RequestBaseline
  changes: RequestChange[]
}

/**
 * One request to the model, in the transcript's request log.
 */
export type TranscriptRequest = {
  /** When it was sent, in milliseconds since the epoch. */
  at: number
  /** How many messages it sent. */
  messages: number
  /**
   * Set for a request that isn't a turn of the conversation: the one that
   * asks for a summary to start the conversation again from.
   */
  purpose?: 'summary'
  verdict: RequestVerdict
  /** Missing while the response is being written, and when it failed. */
  stopReason?: 'end_turn' | 'tool_use' | 'max_tokens' | 'stop' | 'refusal'
  /**
   * The policy area for which the provider's safeguards declined the request
   * (`stopReason` is `refusal`), or null when the provider named none.
   */
  refusalCategory?: string | null
  /** Missing when the provider reported none. */
  usage?: Omit<UsageTurn, 'pricing'>
}

/**
 * Structured transcript of the current conversation state.
 */
export type Transcript = {
  system: TranscriptSystemPrompt[]
  messages: TranscriptMessage[]
  tools: TranscriptToolDefinition[]
  /** Every request to the model since this connection's conversation began. */
  requests: TranscriptRequest[]
  /**
   * How many tool calls were refused for the shape of their input
   * (`Invalid input:`) since then.
   */
  refusedForShape: number
  /** Raw request payload from the last provider call (dev only). */
  lastRequest?: unknown
}

// ============================================================================
// WebSocket Protocol Messages
// ============================================================================

/**
 * Tool definition sent from client to server on init.
 */
export type ClientToolDefinition = {
  name: string
  description: string
  input_schema: Record<string, unknown>
  lazy?: boolean
  category?: 'query' | 'mutation'
  /**
   * The tool is declared, but its definition reaches the model only when a
   * result refers to it (`load_tools`, a skill). Set by the server, for a
   * provider that defers tools.
   */
  deferred?: true
}

/**
 * Validation schemas for client messages.
 * These are the single source of truth — the ClientMessage type is derived below.
 */

const blockBundleContentFieldSchema = z.union([
  z.object({
    name: z.string(),
    label: z.string(),
    type: z.enum(['plain', 'markup']),
    readOnly: z.boolean().optional(),
  }),
  z.object({
    name: z.string(),
    label: z.string(),
    type: z.enum(['reference', 'link']),
    allowed: z.array(
      z.object({
        type: z.string(),
        bundles: z.array(z.string()),
      }),
    ),
    readOnly: z.boolean().optional(),
  }),
])

const blockBundleBlockFieldSchema = z.object({
  name: z.string(),
  label: z.string(),
  allowedBundles: z.array(z.string()),
  cardinality: z.number(),
  readOnly: z.boolean().optional(),
})

const blockBundleSchema = z.object({
  id: z.string(),
  label: z.string(),
  description: z.string().optional(),
  contentFields: z.array(blockBundleContentFieldSchema),
  paragraphFields: z.array(blockBundleBlockFieldSchema),
})

const fragmentSchema = z.object({
  name: z.string(),
  label: z.string(),
  description: z.string().optional(),
})

const editModeSchema = z.enum(['readonly', 'editing', 'translating', 'review'])

/**
 * The volatile subset of [[PageContext]]: everything that can change while the
 * editor stays open (taking ownership flips `editMode`, publishing flips
 * `isPublished`, moving to a translation changes `entityLanguage`). The client
 * attaches a live snapshot to every user-written message; the server merges it
 * into its stored page context and announces changes to the LLM. The static
 * bulk of the context (bundles, fragments, field configs) is sent once on init.
 */
export const pageStateSchema = z.object({
  editMode: editModeSchema,
  entityLanguage: z.string(),
  isPublished: z.boolean().nullable(),
  title: z.string(),
})

export type PageState = z.infer<typeof pageStateSchema>

/**
 * What of a page context stays as it is while the editor is open. A system
 * prompt and a skill are written from it once per conversation, so neither
 * can read what changes ([[PageState]]): that reaches the model with the
 * user's messages.
 */
export type StablePageContext = Omit<PageContext, keyof PageState>

/** A page context without what can change while the editor is open. */
export function stablePageContext(context: PageContext): StablePageContext {
  const { editMode, entityLanguage, isPublished, title, ...stable } = context
  return stable
}

const pageContextSchema = z.object({
  title: z.string(),
  entityType: z.string(),
  entityUuid: z.string(),
  entityBundle: z.string(),
  bundleLabel: z.string(),
  itemEntityType: z.string(),
  bundles: z.array(blockBundleSchema),
  interfaceLanguage: z.string(),
  entityLanguage: z.string(),
  sourceLanguage: z.string().optional(),
  isPublished: z.boolean().nullable(),
  editMode: editModeSchema,
  fragments: z.array(fragmentSchema),
  entityContentFields: z.array(blockBundleContentFieldSchema),
  entityParagraphFields: z.array(blockBundleBlockFieldSchema),
  contentSearchTabs: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        types: z.array(
          z.object({
            type: z.string(),
            bundles: z.array(z.string()),
          }),
        ),
      }),
    )
    .optional(),
})

export type PageStructureBlock = {
  uuid: string
  bundle: string
  contentFields?: Record<string, string>
  fields?: Record<string, PageStructureBlock[]>
}

const pageStructureBlockSchema: z.ZodType<PageStructureBlock> = z.lazy(() =>
  z.object({
    uuid: z.string(),
    bundle: z.string(),
    contentFields: z.record(z.string(), z.string()).optional(),
    fields: z.record(z.string(), z.array(pageStructureBlockSchema)).optional(),
  }),
)

export const pageStructureSchema = z.object({
  totalParagraphs: z.number(),
  fields: z.record(z.string(), z.array(pageStructureBlockSchema)),
  entityContentFields: z.record(z.string(), z.string()).optional(),
})

export type PageStructure = z.infer<typeof pageStructureSchema>

/**
 * A block the user had selected when sending a message. Every message the user
 * writes carries its own snapshot, so the LLM can resolve "this" / "these"
 * against the selection as it was for that message, without an extra
 * `get_selected_paragraphs` round-trip.
 *
 * The bundle travels with the UUID for disambiguation. The label is carried for
 * client-side use; the marker sent to the LLM uses bundle and UUID only.
 */
export type SelectedBlock = {
  uuid: string
  bundle: string
  label: string
}

export const selectedBlockSchema = z.object({
  uuid: z.string(),
  bundle: z.string(),
  label: z.string(),
})

/** How many images a message of the user may have. */
export const MAX_MESSAGE_IMAGES = 10

/** How many images the result of a tool call may have. */
export const MAX_RESULT_IMAGES = 4

/**
 * How many images a conversation may have in a request. With more, it starts
 * again from a summary. The models with the smallest context take 100 in a
 * request.
 */
export const MAX_CONVERSATION_IMAGES = 90

/**
 * The most images that a conversation ever has, and that the server takes
 * for a restore: more than {@link MAX_CONVERSATION_IMAGES}, since its
 * summary may fail.
 */
export const MAX_KEPT_IMAGES = MAX_CONVERSATION_IMAGES + MAX_MESSAGE_IMAGES

/**
 * How long the bytes of an image may be, base64-encoded: 2.4 MB of them. The
 * editor scales an image to what the models look at, so a photo with a lot
 * of detail stays below it.
 */
export const MAX_IMAGE_DATA = 3_200_000

/**
 * How long the bytes of a conversation's images may be together,
 * base64-encoded. The server has them in memory, and sends all of them with
 * every request. Over it, the conversation starts again from a summary. A
 * message always fits.
 */
export const MAX_CONVERSATION_IMAGE_DATA = MAX_MESSAGE_IMAGES * MAX_IMAGE_DATA

/**
 * How long a message of the user may be, with the texts attached to it, in
 * characters. The models with the largest context don't take much more.
 */
export const MAX_PROMPT_LENGTH = 1_000_000

/**
 * How long everything a conversation holds may be, in characters, for it to
 * take another message. That is more than the models with the largest
 * context take, and its summary comes long before: this is for one whose
 * messages never reach the model.
 *
 * With one more message, it still fits into {@link MAX_SOCKET_MESSAGE} when
 * it's stored, at 3.1 bytes per character at most: a conversation that
 * doesn't fit can't be opened again.
 */
export const MAX_CONVERSATION_LENGTH = 4_000_000

/**
 * How long the reason may be that the user gives when they reject a plan, in
 * characters. It's recorded with the conversation, as the plan's answer.
 */
export const MAX_PLAN_REASON = 2000

/**
 * How large a message of the WebSocket may be, in bytes. The server refuses
 * a larger one before it has it in memory, and closes the connection. The
 * largest that the editor sends is a stored conversation.
 */
export const MAX_SOCKET_MESSAGE = 16_000_000

const imageFields = {
  id: z.string().regex(/^[0-9a-f]{64}$/),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
}

/** An image of a message, as the editor names it: the fields of its block. */
const imageRefSchema = z.object(imageFields)

export type ImageRef = z.infer<typeof imageRefSchema>

/** The bytes of an image, base64-encoded. */
const imageUploadSchema = z.object({
  id: imageFields.id,
  data: z.string().max(MAX_IMAGE_DATA),
})

export type ImageUpload = z.infer<typeof imageUploadSchema>

export const genericContentBlockSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: z.string() }),
  z.object({ type: z.literal('skill'), name: z.string(), text: z.string() }),
  z.object({
    type: z.literal('note'),
    text: z.string(),
    data: z.literal(true).optional(),
  }),
  z.object({ type: z.literal('image'), ...imageFields }),
  z.object({
    type: z.literal('tool_use'),
    id: z.string(),
    name: z.string(),
    input: z.unknown(),
  }),
  z.object({
    type: z.literal('tool_result'),
    tool_use_id: z.string(),
    content: z.string(),
    is_error: z.boolean().optional(),
    references: z.array(z.string()).optional(),
    refused: z
      .object({
        handle: z.string(),
        call: z
          .object({
            name: z.string(),
            input: z.record(z.string(), z.unknown()),
          })
          .optional(),
      })
      .optional(),
    images: z.array(imageRefSchema).optional(),
  }),
  z.object({
    type: z.literal('reasoning'),
    provider: z.string(),
    block: z.record(z.string(), z.unknown()),
  }),
])

const conversationStateSnapshotSchema = z.object({
  state: z.string(),
  hash: z.string(),
})

/**
 * Optional `routing` entry — additive to the transcript shape. When the
 * client makes its first-message routing fetch and `enableMock` is on, the
 * server returns this verbatim instead of calling the configured LLM. Lets
 * tests assert that the listed skills/tools actually flow through the
 * preprocess endpoint and get auto-loaded by the session. `language` is the
 * language the routing finds the user's message written in.
 */
const mockRoutingEntrySchema = z.object({
  type: z.literal('routing'),
  skills: z.array(z.string()).optional(),
  tools: z.array(z.string()).optional(),
  language: z.string().optional(),
})

export type MockRoutingEntry = z.infer<typeof mockRoutingEntrySchema>

/**
 * The tokens a scripted response reports when it ends. Without it, it reports
 * none.
 */
const mockUsageSchema = z.object({
  inputTokens: z.number(),
  outputTokens: z.number(),
  cacheCreationInputTokens: z.number().optional(),
  cacheCreation1hInputTokens: z.number().optional(),
  cacheReadInputTokens: z.number().optional(),
})

export type MockUsage = z.infer<typeof mockUsageSchema>

/**
 * Optional `stream` entry — additive to the transcript shape, like `routing`.
 * When the client streams field edits (`delegate_text_rewrite`) and
 * `enableMock` is on, the server replays `content` instead of calling the
 * configured LLM. It's the stream's raw output (`[[[FIELD:0]]]`, see
 * `FieldStreamParser`), and every stream of the conversation replays it.
 * With several entries, the requests of one rewrite get them in their order
 * (the first, then its readability retries), and the last one from then on.
 * `usage` is the tokens each stream reports when it ends; without it, it
 * reports none, as the mocked conversation does. With `cutOff` the stream
 * ends at its output limit: the field its `content` ends in isn't complete.
 * With `error` the request fails after the `content`, with that message.
 * With `refused` the provider's safeguards decline it after the `content`.
 */
const mockStreamEntrySchema = z.object({
  type: z.literal('stream'),
  content: z.string(),
  usage: mockUsageSchema.optional(),
  cutOff: z.literal(true).optional(),
  error: z.string().optional(),
  refused: z.literal(true).optional(),
})

export type MockStreamEntry = z.infer<typeof mockStreamEntrySchema>

/**
 * Optional `restore` entry — additive to the transcript shape, like `routing`.
 * A session with a script doesn't restore the entity's latest conversation
 * when it connects, so that tests start from an empty history; with this
 * entry it does, as a session without a script. Lets a test of the restore
 * keep a script, so that nothing it does can reach the configured LLM.
 */
const mockRestoreEntrySchema = z.object({
  type: z.literal('restore'),
})

export type MockRestoreEntry = z.infer<typeof mockRestoreEntrySchema>

/**
 * Optional `summary` entry: what the mock answers when the server asks for a
 * summary of the conversation, to start it again from (the conversation is
 * over its context ceiling). `usage` is what that request reports. Without
 * the entry, the mock answers with a fixed sentence.
 */
const mockSummaryEntrySchema = z.object({
  type: z.literal('summary'),
  content: z.string(),
  usage: mockUsageSchema.optional(),
})

/**
 * Optional `ceiling` entry: the context ceiling of this connection's
 * conversations, in tokens, in place of the module's `contextCeiling`. With
 * a `usage` on an agent entry that is over it, a test reaches the ceiling.
 */
const mockCeilingEntrySchema = z.object({
  type: z.literal('ceiling'),
  tokens: z.number().int().positive(),
})

/**
 * Wire schema for a mock-provider script — the same shape as the transcript
 * export produced by the "Copy conversation JSON" action. Pasting an exported
 * transcript verbatim is a valid script; the mock replays only the `agent`
 * entries for the conversation loop, one per response, and an entry's
 * optional `usage` is what that response reports. It skips the entries marked
 * `harness`: the server wrote those itself (a pre-seeded result, a tool it
 * ran for a prompt), and writes them again. An `agent` entry with `cutOff`
 * is a response that reaches its output limit: its text ends there, and the
 * last of its tool calls is never complete. One with `error` is a request
 * that fails after the entry's content, with that message, as when the
 * provider reports an error. One with `refused` is a request that the
 * provider's safeguards decline after the entry's content: the response
 * isn't one of the conversation's, so the request after it gets the same
 * entry. The `routing`, `stream` and
 * `restore` entries are optional (additive to the transcript shape) and drive
 * the first-message routing preprocess, the field edit streams and the
 * restore of the latest conversation.
 */
const mockScriptSchema = z.array(
  z.union([
    z.object({
      type: z.enum(['user', 'agent']),
      content: z.union([z.string(), z.array(genericContentBlockSchema)]),
      usage: mockUsageSchema.optional(),
      harness: z.literal(true).optional(),
      cutOff: z.literal(true).optional(),
      error: z.string().optional(),
      refused: z.literal(true).optional(),
    }),
    mockRoutingEntrySchema,
    mockStreamEntrySchema,
    mockRestoreEntrySchema,
    mockSummaryEntrySchema,
    mockCeilingEntrySchema,
  ]),
)

export type MockScript = z.infer<typeof mockScriptSchema>

/**
 * How a turn ended, when not with a reply that the model finished:
 *
 * - `calls_cut_off`, `calls_failed`: the server ended it, since its
 *   responses got nowhere (several in a row reached the output limit inside
 *   a tool call, or had no tool call that succeeded);
 * - `reply_cut_off`: the reply reached the output limit, and ends there;
 * - `refused`: the provider's safeguards declined the request. There is no
 *   reply, and the server's conversation no longer has the turn: the
 *   message it began with has no entry there any more.
 *
 * The panel says so in a line after the reply.
 */
export const turnEndSchema = z.enum([
  'calls_cut_off',
  'calls_failed',
  'reply_cut_off',
  'refused',
])

export type TurnEnd = z.infer<typeof turnEndSchema>

/**
 * Body shape of the routing preprocess request. `mockRouting`, when set
 * alongside `enableMock`, short-circuits the LLM call and the server returns
 * the listed skills/tools and the language directly. Clients with a mock
 * script always send it.
 */
export const routingRequestSchema = z.object({
  /** A fresh token from the adapter's `getAuthToken('agent')`. */
  authToken: z.string(),
  prompt: z.string(),
  /**
   * The type of each paragraph that is selected in the editor, empty when
   * nothing is. The routing is told the types and how many of each: "make
   * this shorter" is about a text, an image or nothing.
   */
  selectedBundles: z.array(z.string()).optional(),
  toolNames: z.array(z.string()),
  pageContext: pageContextSchema,
  mockRouting: z
    .object({
      skills: z.array(z.string()).optional(),
      tools: z.array(z.string()).optional(),
      language: z.string().optional(),
    })
    .optional(),
})

export type RoutingRequest = z.infer<typeof routingRequestSchema>

/** What the routing preprocess found for a conversation's first message. */
export type RoutingResponse = {
  skills: string[]
  tools: string[]
  /**
   * The language the user wrote the message in, as a code ("en"). Null when
   * the message shows none, or wasn't routed.
   */
  language: string | null
  usage: UsageTurn | null
}

/** One entry of the editor's history, as the page's changes name it. */
const pageChangeSchema = z.object({
  /** What was done, as the editor's history labels it. */
  label: z.string().max(300),
  /** The id of the mutation's plugin. */
  kind: z.string().max(100).optional(),
  /** The paragraph it changed, where the history knows one. */
  uuid: z.string().max(100).optional(),
})

export type PageChange = z.infer<typeof pageChangeSchema>

/** How many changes a report lists of each kind. The rest is counted. */
export const MAX_PAGE_CHANGES = 20

/**
 * What changed on the page since the editor's last report, other than
 * through the agent's own tool calls. The editor reads it from its history.
 */
export const pageChangesSchema = z.object({
  /**
   * Whose changes: the user's, while the conversation runs. Not known for
   * what changed since a stored place: a restored conversation, or a message
   * that is replaced without the page going back to it.
   */
  by: z.enum(['user', 'unknown']),
  /** What was done, in its order. */
  made: z.array(pageChangeSchema).max(MAX_PAGE_CHANGES),
  /** What was undone, the last change first. */
  undone: z.array(pageChangeSchema).max(MAX_PAGE_CHANGES),
  /** How many more changes there are than listed. */
  omitted: z.number().int().positive().optional(),
  /**
   * The history no longer has the entry of the last report: changes were
   * undone and others made, or all of them were published or discarded.
   */
  rewritten: z.literal(true).optional(),
})

export type PageChanges = z.infer<typeof pageChangesSchema>

export const clientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('init'),
    toolNames: z.array(z.string()),
    pageContext: pageContextSchema,
    /**
     * Mock-provider script. Honoured only when the module's `enableMock`
     * config is true; absent or ignored in production. See [[mockScriptSchema]].
     */
    mockScript: mockScriptSchema.optional(),
  }),
  z.object({
    type: z.literal('start'),
    /** Empty for a message that is only images. */
    prompt: z.string().max(MAX_PROMPT_LENGTH),
    /**
     * The message's images. The bytes of each came before it (`image`), or
     * the browser no longer has them.
     */
    images: z.array(imageRefSchema).max(MAX_MESSAGE_IMAGES).optional(),
    selectedBlocks: z.array(selectedBlockSchema).optional(),
    /**
     * Live editor state at the moment the user sent this message. Always a
     * fresh snapshot (never replayed from an earlier send) — the server
     * compares it with what the LLM was last told and records a note when
     * something changed.
     */
    pageState: pageStateSchema.optional(),
    autoLoadTools: z.array(z.string()).optional(),
    autoLoadSkills: z.array(z.string()).optional(),
    /**
     * The language the message is written in, as the routing found it for a
     * conversation's first message. The agent talks to the user in it; the
     * server takes the editor's interface's when there is none.
     */
    userLanguage: z.string().max(20).optional(),
    preSeededResults: z
      .array(
        z.object({
          toolName: z.string(),
          params: z.record(z.string(), z.unknown()),
          result: z.unknown(),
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
    /**
     * The message this one replaces (a retry or an edit): the id under which
     * the server recorded it (`prompt_recorded`). The server removes it and
     * everything after it, then records this one.
     */
    replaces: z.string().optional(),
    /** What changed on the page since the editor's last report. */
    pageChanges: pageChangesSchema.optional(),
  }),
  z.object({
    type: z.literal('tool_result'),
    callId: z.string(),
    result: z.unknown(),
    error: z.string().optional(),
    /**
     * The error is a denial: the user may not do what the call asks, and no
     * change of its input can make it succeed. The model is offered no retry
     * of the call.
     */
    denied: z.boolean().optional(),
    skipLlmResponse: z.boolean().optional(),
    /** What the user changed on the page up to this call. */
    pageChanges: pageChangesSchema.optional(),
    /**
     * The images that the tool returned beside its result. Their bytes came
     * before it, each as an `image` message.
     */
    images: z.array(imageRefSchema).max(MAX_RESULT_IMAGES).optional(),
  }),
  z.object({ type: z.literal('cancel') }),
  z.object({ type: z.literal('get_transcript') }),
  z.object({ type: z.literal('new_conversation') }),
  /**
   * An image of what follows: of the user's message (`start`), of a tool's
   * result (`tool_result`), or of the stored conversation
   * (`restore_conversation`). Each comes on its own: all of them can be more
   * than a message may hold.
   */
  z.object({ type: z.literal('image'), image: imageUploadSchema }),
  z.object({
    type: z.literal('restore_conversation'),
    state: conversationStateSnapshotSchema,
  }),
  z.object({ type: z.literal('plan_approve') }),
  /**
   * The user rejects the plan that waits for its answer. With a `reason`,
   * the model goes on from it; without one, the turn ends.
   */
  z.object({
    type: z.literal('plan_reject'),
    reason: z.string().max(MAX_PLAN_REASON).optional(),
  }),
  z.object({ type: z.literal('ping') }),
])

/**
 * Messages sent from client to server over WebSocket.
 */
export type ClientMessage = z.infer<typeof clientMessageSchema>

/**
 * Messages sent from server to client over WebSocket.
 */
export type ServerMessage =
  | {
      type: 'tool_call'
      callId: string
      tool: string
      params: Record<string, unknown>
    }
  | { type: 'thinking'; content?: string }
  /**
   * The model started a tool call: its input is still streaming. The client
   * shows the tool until the call arrives (`tool_call`) or the turn ends.
   */
  | { type: 'tool_start'; tool: string }
  | { type: 'text_delta'; content: string }
  /**
   * The request failed and is sent again: the response so far isn't part of
   * the conversation, and the next one takes its place. The client removes
   * its text. A response that isn't discarded is recorded, so its text stays,
   * also when it failed or was stopped.
   */
  | { type: 'response_discarded' }
  /**
   * The user's message of the `start` is in the conversation, under this id.
   * A later `start` names it to replace the message (`replaces`).
   */
  | { type: 'prompt_recorded'; entryId: string }
  /**
   * The conversation is over its context ceiling: the server asks the model
   * for a summary of it, which takes a while.
   */
  | { type: 'summarising' }
  /**
   * The conversation starts again from a summary of it. Its earlier messages
   * are no longer the server's: a retry or an edit can't name them.
   * `keepsPrompt`: the message the user just sent isn't one of them (the
   * summary was written before it was recorded).
   */
  | { type: 'conversation_summarised'; keepsPrompt: boolean }
  /**
   * The turn is over. `message` is the reply's text. `ended` says how the
   * turn ended, if not with a reply that the model finished.
   */
  | { type: 'done'; message?: string; ended?: TurnEnd }
  | {
      type: 'error'
      errorType: AgentErrorType
      message: string
      detail?: string
    }
  | { type: 'transcript'; transcript: Transcript }
  | {
      type: 'server_tool_result'
      tool: 'load_skills' | 'load_tools' | 'create_plan' | 'complete_plan_step'
      label: string
    }
  /**
   * The plan as it is now, or that there is none. `rejected` comes with a
   * plan that is taken back since the user rejected it, with the reason they
   * gave: the panel says so in the conversation.
   */
  | {
      type: 'plan_update'
      plan: ClientPlanState | null
      rejected?: { reason: string | null }
    }
  /**
   * The conversation to store. `images` are the ids of the images it has:
   * the client sends their bytes along when it's restored.
   */
  | {
      type: 'conversation_state'
      state: ConversationStateSnapshot
      images: string[]
    }
  | {
      type: 'usage'
      usage: UsageTurn
      /**
       * What the request took, sent when its response begins, without the
       * response's own tokens. The `usage` at the response's end replaces
       * it. A response that is stopped has only this one.
       */
      partial?: true
    }
  /**
   * The answer to `new_conversation`: the messages before it were the
   * earlier conversation's, those after it are the new one's.
   */
  | { type: 'conversation_started' }
  | { type: 'conversation_restored' }
  | { type: 'conversation_restore_failed'; reason: RestoreRefusal }
