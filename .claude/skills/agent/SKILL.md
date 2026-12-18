---
description:
  Reference for the blökkli agent module — AI assistant integrated into the
  editor via WebSocket, MCP-style tools, and streaming LLM providers
---

# Agent Module Skill

The agent module (`src/modules/agent/`) adds an AI assistant to the blökkli
editor. It runs as a sidebar feature where users chat with an LLM that can query
and mutate page content through a tool system.

## Module Structure

```
src/modules/agent/
├── index.ts                    # Module entry: registers feature, aliases, server handlers
├── build/                      # AgentCollector + code generation templates
├── runtime/
│   ├── app/                    # Client-side code
│   │   ├── composables/        # agentProvider, defineBlokkliAgentTool/Prompt
│   │   ├── features/agent/     # Main feature UI (sidebar panel)
│   │   ├── helpers/            # Tool resolution, execution, schema generation
│   │   ├── tools/              # Built-in MCP tools
│   │   └── types/              # Tool, conversation, prompt types
│   ├── server/                 # Server-side code
│   │   ├── agent.ts            # WebSocket handler entry point
│   │   ├── classes/Session/    # Conversation state, agent loop, tool orchestration
│   │   ├── classes/SessionManager/ # Per-peer session management, auth
│   │   ├── providers/          # LLM providers (anthropic, openai)
│   │   ├── default-system-prompts/  # Modular system prompt sections
│   │   ├── default-skills/     # Built-in skills (loaded on demand)
│   │   ├── server-tools/       # In-process tools (load_tools, create_plan, …)
│   │   └── helpers/            # Hashing, errors, selection marker, page state note
│   └── shared/                 # WebSocket protocol types, page context, plan state
└── css/                        # Agent UI styles (partials in css/partials/)
```

## Configuration

```typescript
// nuxt.config.ts
import agent from '@blokkli/editor/agent'

blokkli: {
  modules: [
    agent({
      provider: 'anthropic' | 'openai',   // Required
      models: [                           // Required, at least one
        { name, label, isDefault?, routing?, pricing? },
      ],
      allowedFetchOrigins?: string[],     // Whitelist for web_fetch tool
      debugPrompt?: boolean,              // Dev: allow asking about internals
      defaultPrompts?: string[],          // Welcome screen suggestions
      agentName?: string,                 // Defaults to 'Superblökkli'
      enableMock?: boolean,               // E2E: replay scripted replies
      routes?: { agent?, fetch?, stream?, routing? },
    }),
  ],
}
```

## Communication Flow

1. Client opens WebSocket to `/api/blokkli/agent`
2. Client authenticates with HMAC token (from the adapter's
   `getAuthToken('agent')`, checked by `validateAuthToken` in
   `src/runtime/server/helpers/authToken.ts` for that purpose only)
3. Client sends page context + available tools (JSON schemas). The tool list is
   capability-filtered (adapter methods, `isAvailable`) but NOT mode filtered —
   the server gates tools by the current edit mode per turn and refuses
   out-of-mode calls at execution time
4. User sends a message → server streams LLM response. Every user message
   carries the live page state (edit mode, language, published, title) plus the
   current selection; the server merges the state into its context and prepends
   `[Editor context …]` / selection markers to the user message
5. LLM can call tools → server sends `tool_call` → client executes → sends
   `tool_result` → loop continues until final text response

## Tool System

Tools use an MCP-inspired pattern with Zod schemas for parameters.

- **Query tools** (`category: 'query'`): Read-only, execute immediately
- **Mutation tools** (`category: 'mutation'`): Require user approval
- **Lazy tools**: Loaded on demand via `load_tools` (or a skill's `tools`) to
  keep context small
- **Interactive tools**: Render Vue components for user interaction (e.g., diff
  UI for batch rewrites)
- **Tool factories**: Generate tools dynamically from runtime context

Built-in tools are in `runtime/app/tools/`. Projects can add custom tools in
`blokkli/tools/*.ts` using `defineBlokkliAgentTool()`.

## Plan System

For complex tasks, the agent creates multi-step plans with labeled steps. The
user approves or rejects the plan before execution. State is managed in
`Session.ts` and shown via the Plan UI component.

## System Prompts

Assembled from weighted sections in `runtime/server/default-system-prompts/`.
Sections cover agent role, workflow rules, tool descriptions, page architecture,
available bundles, interaction rules, and security constraints.

Projects can add custom sections in `blokkli/system-prompts/*.ts` using
`defineBlokkliAgentSystemPrompt()`.

## Skills (Server-Side)

On-demand knowledge blocks the LLM loads via the `load_skills` server tool.
Keeps the base prompt lean. Built-in skills are in
`runtime/server/default-skills/`.

Projects can add custom skills in `blokkli/skills/*.ts` using
`defineBlokkliAgentSkill()`.

## Agent Prompts (Client-Side)

Predefined prompts shown in the dropdown of a selected block and — for prompts
that opt in via `contexts: ['item', 'welcome']` — on the welcome screen.
Projects can add them in `blokkli/prompts/*.ts` using
`defineBlokkliAgentPrompt()`. Resolving (`resolveAgentPrompts`) and running
(`runAgentPrompt`, including `preExecute`) live in `runtime/app/helpers/`.

## Conversation Persistence

Conversations are persisted via adapter methods (`agentConversations.upsert`,
`load`, `loadLatest`, `list`, `delete`). The server's state is one compressed
string with an HMAC of all of it (`server/helpers/storedState.ts`); the client
stores both unparsed. The panel's items are validated with Zod schemas on
restore.

## The Conversation on the Server

- `classes/ConversationLog`: the conversation's entries (`prompt`, `response`,
  `results`; `harness` marks what the server wrote itself). It only grows;
  `messages()` is what a request sends, every entry as it was recorded.
- `classes/Round`: one response of the model with its calls and their results,
  appended to the log in one step. A server tool returns its result
  (`ServerToolResult`) and never writes to the log.
- A provider hands over each block of a response when it's complete (the `block`
  stream event). Text for the editor's user goes through `transformText`; the
  log keeps what the model wrote.
- `helpers/prefixGuard.ts` compares every request with the one before it.
- A `note` block is a fact the server tells the model (`helpers/notes.ts`): that
  the user stopped a response, that it was cut off, that it failed. It's
  appended where it was observed, as an entry of its own, and sent with the
  message that follows it.
- A stop (`cancel`) doesn't end the tool calls: the client returns a result for
  every `tool_call` it got, and the loop records the response before it sends
  `done`. The client stays busy until then.
- Retry and edit name the user's message by the id the server recorded it under
  (`prompt_recorded`, then `start`'s `replaces`).
- What changes on the page without the agent reaches the model as a note: the
  client's tracker (`app/helpers/pageChanges.ts`, created in `Container.vue`)
  reads the editor's history and sends `pageChanges` with `start` and
  `tool_result`; the server words the note
  (`server/helpers/pageChangesNote.ts`). `toolsProvider.dispatch` skips the
  entries a call makes itself. The tracker's place is `pageCursor` in the stored
  `clientState`. A new path that runs a mutation for the agent outside
  `dispatch` has to skip its entries too, or they're reported as the user's.

## Adapter Extensions

The module extends the blökkli adapter with:

- `swapBlocks(first, second)` — Swap two blocks
- `agentConversations` — Conversation CRUD operations

Its token comes from blökkli's own adapter method `getAuthToken(purpose)`, with
the purpose `agent`.

## E2E Testing

For Playwright E2E tests against the agent (calling tools directly, or driving
the full LLM loop via a mock provider with paste-from-transcript scripts), see
`/agent-e2e-testing`.
