# Custom Tools

Tools are the primary way the agent interacts with the page. You can define
custom tools to extend the agent with project-specific capabilities.

## File Location

Place tool files in `blokkli/tools/` in the Nuxt app's root directory, next to
`nuxt.config.ts` (not in `app/`). Each tool is a TypeScript file (or directory
with `index.ts`) that default-exports a tool definition. They are
auto-discovered at build time.

```
blokkli/
  tools/
    my-query-tool.ts
    my-mutation-tool/
      index.ts
      Component.vue
```

## Basic Structure

A tool's parameters are a [zod](https://zod.dev) schema. zod is a peer
dependency of blökkli: your tools and blökkli's use your app's copy.

```ts
// blokkli/tools/my-tool.ts
import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'

export const paramsSchema = z.object({
  uuid: z.string().describe('The block UUID'),
})

export const resultSchema = z.object({
  found: z.boolean(),
})

export default defineBlokkliAgentTool({
  name: 'my_tool',
  description: 'Describe what this tool does — this text is shown to the LLM.',
  category: 'query',
  modes: ['editing', 'translating', 'readonly', 'review'],
  label: ($t) => 'Loading...',
  paramsSchema,
  resultSchema,

  execute: (ctx, params) => {
    const block = ctx.app.blocks.getBlock(params.uuid)
    return {
      label: 'Found block',
      result: { found: !!block },
    }
  },
})
```

## Properties

### Required

| Property       | Type                    | Description                                                                                         |
| -------------- | ----------------------- | --------------------------------------------------------------------------------------------------- |
| `name`         | `string`                | Unique tool name in `snake_case`                                                                    |
| `description`  | `string`                | Description shown to the LLM                                                                        |
| `category`     | `'query' \| 'mutation'` | Whether the tool reads or modifies state                                                            |
| `modes`        | `EditMode[]`            | Edit modes in which the tool can be called (`'editing'`, `'translating'`, `'readonly'`, `'review'`) |
| `label`        | `($t) => string`        | Label shown while the tool is executing                                                             |
| `paramsSchema` | `z.ZodType`             | Zod schema for input parameters                                                                     |
| `resultSchema` | `z.ZodType`             | Zod schema for the result                                                                           |
| `execute`      | `(ctx, params) => ...`  | The tool implementation                                                                             |

### Optional

| Property                 | Type               | Description                                                                                                                                                                                                                   |
| ------------------------ | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `summary`                | `string`           | What the tool is for, in a sentence. The system prompt lists a `lazy` tool with it, in place of its description (see [Lazy Tools](#lazy-tools)).                                                                              |
| `icon`                   | `string`           | Icon name displayed in the UI                                                                                                                                                                                                 |
| `lazy`                   | `boolean`          | If `true`, the LLM loads the tool with `load_tools` before it uses it. Listed by name in the system prompt.                                                                                                                   |
| `requiresApproval`       | `boolean`          | If `true`, mutation tools require explicit user approval before applying.                                                                                                                                                     |
| `requiredAdapterMethods` | `AdapterMethods[]` | Adapter methods that must exist for this tool to be available.                                                                                                                                                                |
| `isAvailable`            | `(app) => boolean` | Called once when the agent connects; the tool is left out when it returns `false` (may be async). For what the site has, not for what the user may do: see [A Tool That Needs a Permission](#a-tool-that-needs-a-permission). |
| `component`              | `Component`        | Vue component for interactive tools (see below).                                                                                                                                                                              |
| `buildDetails`           | `(result) => any`  | What the tool's line in the conversation shows when expanded, from the result. Kept in memory only.                                                                                                                           |
| `detailsComponent`       | `Component`        | Renders the value of `buildDetails` (its `details` prop).                                                                                                                                                                     |

### Two Builds of a Tool

A tool file is built twice: for the browser, where the tool runs, and for the
server, reduced to `name`, `description`, `summary`, `category`, `paramsSchema`,
`modes`, `lazy` and `requiredAdapterMethods`. The server declares the tool to
the model from that and checks every call's input against the schema before it
reaches the editor. So:

- **`paramsSchema` and what it imports must also run on the server** (no browser
  globals, no Vue components).
- **Export both schemas** (`export const paramsSchema`, `resultSchema`): the
  generated types read them, so that a prompt can run the tool typed.
- **`name` is a string literal:** it's read at build time for those types.

## Query Tools

Query tools read data without modifying state. They execute immediately without
user approval.

The `execute` function must return a `QueryResult`:

```ts
type QueryResult<T> = {
  label: string // Shown in the conversation UI
  result: T // Data sent to the LLM
  affectedUuids?: string[] // Blocks to scroll into view (never changes the selection)
}
```

### Example: Query Tool

```ts
import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'

export const paramsSchema = z.object({
  message: z.string().optional().describe('Optional message to echo back'),
})

export const resultSchema = z.object({
  success: z.boolean().describe('Whether the ping was successful'),
  message: z.string().describe('Response message'),
  timestamp: z.number().describe('Unix timestamp of the response'),
})

export default defineBlokkliAgentTool({
  name: 'ping',
  description:
    'A simple test tool that returns a success response. Use this to verify the agent is working.',
  category: 'query',
  modes: ['readonly', 'editing', 'translating', 'review'],
  label: () => 'Pinging...',
  paramsSchema,
  resultSchema,
  execute: (_ctx, params) => {
    return {
      label: 'Pong!',
      result: {
        success: true,
        message: params.message ? `Pong: ${params.message}` : 'Pong!',
        timestamp: Date.now(),
      },
    }
  },
})
```

## Mutation Tools

Mutation tools modify state. They return a `MutationAction` that the framework
applies: at once, or after the user's approval when the tool has
`requiresApproval: true` (and the user hasn't turned approvals off).

The model gets `{ success: true, historyIndex, …result }` (with the new
paragraphs for an action of the type `add`), or
`{ success: false, rejected: true }` when the user rejected the change.

```ts
type MutationAction = {
  type: 'add' | 'delete' | 'move' | 'rewrite' | 'options'
  label: string // Shown in the conversation UI
  apply: (adapter) => Promise<MutationResponseLike>
  revert?: () => void // Called if user rejects (for preview-based tools)
  result?: Record<string, unknown> // Extra data included in the LLM response
  after?: () => Promise<Record<string, unknown> | undefined> // Joins `result` once the change is saved
  affectedUuids?: string[] // Blocks to select and scroll into view
}
```

`result` is built before the change is saved. For what can only be read from the
page afterwards, return it from `after`: it's called once the change is saved,
and what it returns joins the result. The composition's tools use it for what
the editor's checks flag in what they wrote. An error it throws only leaves its
part out: the change is saved.

### Example: Mutation Tool

```ts
import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'

export const paramsSchema = z.object({
  uuid: z.string().describe('UUID of the block to archive'),
})

export const resultSchema = z.object({
  success: z.boolean(),
})

export default defineBlokkliAgentTool({
  name: 'archive_block',
  description: 'Archive a block by setting its status option to archived.',
  category: 'mutation',
  modes: ['editing'],
  label: () => 'Archiving block...',
  requiredAdapterMethods: ['updateOptions'],
  paramsSchema,
  resultSchema,

  execute: (ctx, params) => {
    return {
      type: 'options',
      label: 'Archive block',
      apply: (adapter) => {
        return adapter.updateOptions([
          { uuid: params.uuid, key: 'status', value: 'archived' },
        ])
      },
      affectedUuids: [params.uuid],
    }
  },
})
```

## The Execute Context

The `ctx` parameter provides:

| Property             | Type             | Description                                              |
| -------------------- | ---------------- | -------------------------------------------------------- |
| `ctx.app`            | `BlokkliApp`     | The full blökkli app instance (state, DOM, blocks, etc.) |
| `ctx.adapter`        | `BlokkliAdapter` | The adapter with required methods guaranteed             |
| `ctx.itemEntityType` | `string`         | The item entity type from module config                  |
| `ctx.pageContext`    | `PageContext`    | The page context sent when the agent connected, or null  |
| `ctx.reportUsage`    | `function`       | Counts the tokens of a model call the tool makes itself  |
| `ctx.applyMutation`  | `function`       | Saves a change that a tool with a component makes itself |

## Required Adapter Methods

If your tool depends on optional adapter methods, declare them with
`requiredAdapterMethods`. The tool is only registered when those methods exist
on the adapter:

```ts
export default defineBlokkliAgentTool({
  name: 'my_tool',
  requiredAdapterMethods: ['swapBlocks'] as const,
  // ...
  execute: (ctx, params) => ({
    type: 'move',
    label: 'Swap blocks',
    // swapBlocks is guaranteed to exist and typed as non-optional
    apply: (adapter) => adapter.swapBlocks(params.first, params.second),
  }),
})
```

## Interactive Component Tools

For tools that need user interaction beyond simple approve/reject, provide a Vue
component:

```ts
export default defineBlokkliAgentTool({
  name: 'batch_edit',
  component: BatchEditComponent,
  // ...
  execute: (ctx, params) => {
    // Return data passed to the component as props
    return { blocks: params.uuids.map((uuid) => ctx.app.blocks.getBlock(uuid)) }
  },
})
```

The component receives `{ context, params }` props, where `params` is what
`execute` returned (not the model's input), and must emit a `'done'` event with
the final result matching `resultSchema`. The component is responsible for
rendering the UI, applying changes, and emitting the result.

Apply a change with `context.applyMutation()`:

```ts
const response = await props.context.applyMutation(() =>
  props.context.adapter.updateFieldValueBatched({ items, entityItems: [] }),
)
if (!response?.success) {
  // Tell the model with `emit('done', { error: '…' })`.
}
```

It never throws: a response without `success` says what the backend objected to
(`errors`, `violations`), or that the request itself failed (`requestFailed`).
In that case it isn't known whether the change was saved, so don't tell the
model that it wasn't.

It locks the editor while the change is saved, and the change counts as the
agent's. If the user stops the response meanwhile, the call still ends with what
the component emits. The model is told what the user changes while a tool runs
(see [Changes of the Page](/modules/agent/architecture#changes-of-the-page)): a
change that's saved another way, for example with
`state.mutateWithLoadingState`, is reported to it as the user's. A tool without
a component returns its change from `execute` instead, and needs none of this.

A component that calls a model itself counts the tokens in the conversation's
usage with `context.reportUsage(usage)`, as soon as the call reports them: the
tokens were spent, whether the tool then applies, fails or is cancelled.

The result a component emits can carry two keys that the model never gets
(`ComponentToolResult` in `#blokkli/agent/app/types` is the type of such a
result):

- `_details`: what `buildDetails` gets in place of the result, for the tool's
  line in the conversation. Use it for what the user should be able to look up
  (each field's text before and after) and the model has no use for.
- `_skipLlmResponse: true`: the model has nothing to add to this result. Only
  read for a tool that a prompt runs before the model's first response
  (`autoExecuteTools`, see [Custom Prompts](/modules/agent/custom-prompts)):
  when every such tool says so, the turn ends without a request to the model. A
  call that the model made is always answered.

## Lazy Tools

Mark tools as `lazy: true` to keep their descriptions and parameters out of the
model's context until it needs them. The LLM sees their name and a sentence on
what they're for in the system prompt, and loads them on demand via the built-in
`load_tools` tool (a skill or a prompt can load them too):

```ts
export default defineBlokkliAgentTool({
  name: 'advanced_search',
  lazy: true,
  summary: 'Search the site for pages, by text, type and date.',
  description: 'Searches the site for pages. …', // What the model needs to call it.
  // ...
})
```

This is useful for tools that are rarely needed or have large schemas. Keep the
three to five tools the agent uses most not lazy.

The model picks the tools to load from the system prompt's list, and gets a
tool's description when it loads it. So give a lazy tool a `summary`: one
sentence on what it's for, which is its line in the list. The description then
says how to use it, and is read only by a conversation that needs the tool.
Without a summary, the list has the whole description.

The list has two groups, by a tool's `category`: the tools that read (`query`)
and the ones that change the page (`mutation`). A tool that isn't for every edit
mode is marked with its modes.

A conversation's list of tools never changes: every tool is declared with its
first request, the lazy ones deferred (Anthropic's `defer_loading`), and the
result of `load_tools` names the tools it loaded. With a provider or model that
can't defer tools, every tool is declared in full and `lazy` has no effect.

## Edit Modes

A tool's `modes` say in which edit modes it can be called. The tool is declared
in every mode, since the mode can change while a conversation runs (the user
takes ownership of the page) and the tools can't. Its description gets a
sentence that names its modes ("Only in the edit mode "editing"."), and a call
in another mode is refused with that reason before it reaches the editor.

## Results Stay in the Conversation

A tool's result stays in the conversation as it was returned: every later
request sends it again, unchanged. So:

- **Return what the model needs, and no more.** Offer parameters that narrow a
  result (a limit, a paragraph, a field) instead of returning everything. A
  result over 100,000 characters is cut, with a note that says how much is
  missing.
- **A mutation's result should say what it changed.** The model then knows that
  what it read before is outdated, and doesn't have to read it again.
- **A write that builds on a read can check that read**: return a version with
  the read, take it with the write, and refuse a write from an outdated one.

## A Call the Tool Refuses

Return `{ error: '…' }` from `execute` to refuse a call. The text goes to the
model, so it should say what is wrong and what to do instead.

When the call's input is long (over 2,000 characters), the model doesn't have to
write it again: the error then names a handle, and the built-in
`retry_tool_call` makes the call again with only what the model changes
(properties by their path, or text inside a string property). Your tool gets the
whole changed input, as with any call. So name the property that is wrong, and
for a long text the part of it: the model fixes what the error names. See
[A Refused Call](./architecture#a-refused-call).

## A Tool That Needs a Permission

Check the permission in `execute`, and return the error with `denied: true`:

```ts
export default defineBlokkliAgentTool({
  name: 'list_pages',
  // ...
  execute(ctx, params) {
    if (!ctx.app.permissions.hasPermission('list_entities')) {
      return {
        error:
          'The user may not list the pages. Say so, and ask for the address of the page they mean.',
        denied: true,
      }
    }
    // ...
  },
})
```

- **Not with `isAvailable`.** The tools are the beginning of every conversation,
  and the conversations of a site share that beginning in the provider's cache.
  A list of tools that depends on who the user is can only be shared by users
  with the same permissions. `isAvailable` and `requiredAdapterMethods` are for
  what the site has: a feature that is switched off, an adapter method that
  isn't there.
- **`denied: true` marks an error that no change of the call can fix.** The
  model then isn't offered to make the call again with changes, which it is for
  other errors of a call with a long input. Leave it out for everything else.
- **Check before anything else,** so that the call costs nothing: no request to
  the server, nothing read.
- **Say what the model should do,** as with any error: tell the user, and what
  it can offer in its place.
