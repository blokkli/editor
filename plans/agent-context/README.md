# The agent's context

What the model sees of a conversation, and what it costs. Written on 2026-11-27,
after phase 4 of compositions, from what a session with the composition tools
showed. Not decided yet: these are findings and ideas, to be planned once the
composition feature is done.

The pruning dates from when the models had a context of 200K tokens. The current
ones have 1M (Haiku 5.5, Sonnet 5.5, Opus 5.5), and a cached prefix costs a
tenth of the input price. Rewriting the history to keep it short now costs more
than it saves, and the model loses what it needs.

## Today

**Done since, on 2026-11-27,** after the agent looped on the icons test (the
guide and four compositions, about 9,700 tokens, pushed each other out of the
6,000): the budget is 50,000 tokens, and the Anthropic provider marks the last
message for the cache (`withCacheBreakpoint`), the fourth breakpoint. The same
test then read 93,803 tokens from the cache and sent 33 without it. What follows
describes the state before; the stale markers and the age limit still rewrite
the history.

### The pruning

`ConversationHistory.projectForLlm()`
(`src/modules/agent/runtime/server/classes/ConversationHistory/index.ts`) builds
the model's view anew for every request, from the unchanged canonical history.
Three rules compress it:

- **Age:** user turns older than the last 8 (`KEEP_RECENT_TURNS`) are
  compressed.
- **Size:** tool results beyond 6,000 tokens (`DEFAULT_LIVE_TOKEN_BUDGET`,
  estimated as characters / 4), counted from the newest, which is always kept
  whole. The relay that crosses the budget and everything before it are
  compressed.
- **Volatile reads:** a result of a `volatile` tool becomes
  `{"stale":true,"summary":"…"}` as soon as any later tool result is a
  successful mutation (`computeStaleToolUseIds`), whatever its age.

Compressed means:

- a result shrinks to its summary (`prunedSummary`), or its first 100 characters
  (`shared/toolResult.ts`);
- the assistant's tool calls before the boundary lose their input:
  `{ "_pruned": true }` (`AssistantMessage.withPrunedToolUseInputs()`).

### What that does to a composition

- **`get_composition` is volatile.** After the agent's next edit, on any
  paragraph, its read is gone. Its own calls stay, while they're inside the
  limits: `create_composition`'s source as it wrote it, and each
  `edit_composition`'s `old_string`/`new_string`. The edit results carry no
  source (`{ success, historyIndex, warnings }`). So it reads again before every
  edit: four edits are four reads and four edits.
- **The source it wrote isn't the source it reads.** The placed paragraphs'
  values leave the stored source and come back at the end of their tag
  (`writeParagraphValues`, `composition/runtime/agent/tags.ts`). An `old_string`
  copied from its own create call can miss on those tags.
- **The user's changes aren't announced.** The `[Editor context …]` note
  (`server/helpers/pageStateNote.ts`) covers the edit mode, the language and the
  published state. An image swapped, a label edited or an undo by the user
  doesn't mark the agent's reads stale; only its own mutations do.
  - `edit_composition` is safe: it applies to the current source, so a stale
    `old_string` is refused, not misapplied.
  - `update_composition` isn't: written from an old read, it overwrites the
    user's changes.
- **The guide can drop out in the middle of a task.** It is 14,779 characters
  (about 3,700 tokens by the estimate) in the transcript of 2026-11-26. With the
  read of a long composition after it, the tool results pass 6,000 tokens and
  the guide becomes `{"summary":"composition guide"}`, while the agent is still
  writing.

- **Seen on 2026-11-27** (the hero brief, after the programme, Sonnet 5.5): the
  agent read the guide four times in one turn, by then 19,309 characters (about
  4,800 tokens). Each next tool result pushed it out again, and the agent asked
  for it again. It searched the media library fourteen times in the same turn,
  its earlier results compressed to their summaries in the same way.

- **Seen on 2026-12-15** (a trial in a real project, 9 conversations that each
  turned a page's content into a composition): after `create_composition`, the
  reads of the content were `{"stale":true,"summary":"fields for 6 paragraphs"}`
  in the same turn. In 6 conversations the agent then said it had never read the
  content and read it all again. In one it said it had invented the opening
  hours (they were right), deleted 7 blocks and didn't undo it; in two others it
  deleted blocks and undid it. Nothing tells the model what `stale` means.

### Caching

- **The provider marks only the tools and the system prompt** (`convertTools`
  and `convertSystemPrompt` in `server/providers/anthropic.ts`): the last tool,
  and the end of the static and the per-page groups. The conversation itself is
  never cached. Every request of a turn's tool loop sends the whole history
  again at full input price; the pruning is the only thing that keeps it short.
- **The pruning would break a cache on the history anyway.** It changes earlier
  messages on almost every request: the stale markers after each mutation, the
  budget's boundary as results come in, the age boundary each turn. A cache
  needs the beginning of the request unchanged.
- **Even the cache that exists is reset during a turn.** Each request rebuilds
  the tools and the system prompt (`Session/index.ts`, where `allTools` and
  `buildSystemPrompt` are called):
  - the tools come first in the request, and `load_tools` (and each skill that
    loads tools) adds tools to them;
  - `load_tools`' own description lists the tools not loaded yet, so it changes
    with each load;
  - the system prompt holds the plan's progress and the list of unloaded tools.

### Thinking

The Anthropic provider sends no `thinking` parameter and ignores thinking blocks
in the stream. Sonnet 5.5 thinks by default (adaptive), so the thinking happens
and is billed, but it isn't sent back: between two tool calls of the same turn,
the model loses the reasoning behind its earlier calls.

Sending the blocks back needs an unchanged history: on Sonnet 5.5, Haiku 5.5 and
Opus 5.5 a thinking block is bound to everything before it, and an edited
earlier message, system prompt or tool list invalidates every later block. For
accounts created on or after 2026-08-31 the request then fails with a 400.
Dropping all thinking blocks, as today, is allowed.

### Several changes in one go

The model can already send several `edit_composition` calls in one response. The
server runs them one at a time, in order (`dispatchClientTool` is awaited per
call), and each reads the current source when it runs, so the second sees the
first's change. Each `old_string` was written against the same read, so they
must touch different places.

Each call is its own compile, its own Drupal mutation, its own approval (unless
auto-approve is on) and its own undo step. When the third of four fails, the
first two stay. The other way is `update_composition` with the whole source: one
step, but the model writes all of it again, which is where the cut-off of
2026-11-26 came from.

## Ideas

In this order: the first is the foundation, the second and the fifth depend on
it. The third stands alone and can come first.

### 1. An unchanged history, cached

- **The model sees the history as it happened:** no stale markers, no `_pruned`
  inputs, no age or budget limits. `projectForLlm` becomes the canonical history
  (with the ceiling of idea 4).
- **A cache marker on the last message,** moving with each request (Anthropic:
  `cache_control` on the last block, or the request's top-level
  `cache_control`). Each request reads everything before it from the cache.
- **What changes between requests goes to the end:**
  - the plan's progress and the list of unloaded tools become text appended to
    the messages (or a mid-conversation `role: "system"` message, on the models
    that take one);
  - `load_tools` gets a fixed description;
  - the system prompt stays the same for the whole conversation.
- **The tools stay the same for the whole conversation:**
  - On the 5.5 models (and Opus 5, Fable): every tool is declared from the
    start, the lazy ones with `defer_loading: true`, and `load_tools` makes them
    visible with a `tool_addition` in a `role: "system"` message (beta
    `inline-tools-2026-09-15`, or `mid-conversation-tool-changes-2026-07-01` on
    Bedrock and Vertex). The cache survives, and so do the thinking blocks.
  - Elsewhere, each load costs one cache reset.
- **The OpenAI provider gains too:** its automatic prefix caching also needs an
  unchanged beginning. Only the cache markers are Anthropic's.
- **The 5-minute cache** covers a turn's tool loop. Between two user messages
  more than five minutes apart it's gone; the one-hour cache costs twice as much
  to write. To be measured, not decided up front.

### 2. Tell the agent what changed, instead of hiding old reads

What Claude Code's harness does with files: a read stays, edits say what they
changed, and a change by someone else comes with a note.

- **Edit results show the change:** `edit_composition` returns the edited part
  with a few lines around it. The last read and the edits are then the current
  state; no read before each edit.
- **The user's changes come with a note:** when the user changes the page
  between two messages (an image swapped, a label, an undo), the next message
  says so, with the paragraphs it touched: "The user changed composition c429…:
  replaced the image hero". The client has the entries in its edit history. The
  same for changes the user makes while the agent works, after the tool result
  that follows them.
- **`update_composition` checks the version:** `get_composition` returns a hash
  of the source, `update_composition` takes it and refuses when the source
  changed since ("read it again"), as Claude Code's Write refuses a file changed
  since its read.
- **Volatile goes:** the flag, `computeStaleToolUseIds` and the `stale` form.
  What it protected against (trusting an old read) is covered by the notes and
  the checks above.

### 3. Several changes in one call

`edit_composition` takes `edits: [{ old_string, new_string, replace_all? }]`:

- applied in order to the current source, each to the result of the one before;
- compiled once, one mutation, one approval, one undo step;
- all or nothing: when one doesn't match, nothing is written, and the error
  names which edit and why.

Independent of the rest; could go with the composition work.

### 4. A ceiling, in rare big steps

A conversation can still outgrow a model, and a project may configure one with a
smaller context. So a ceiling stays, but it compresses rarely and in one go:

- when the conversation passes a threshold (say 150K tokens), everything older
  than the last few turns is compressed at once: one cache reset, then the
  history stays unchanged again;
- on Anthropic, the server's compaction (beta `compact-2026-01-12`) or context
  editing (`clear_tool_uses_20250919`, beta `context-management-2025-06-27`) can
  do it instead. Neither counts as an edit for the thinking blocks.

The persistence limit of 7 turns (`PERSISTENCE_KEEP_TURNS`) is a separate
question (storage, not the model's view).

### 5. Thinking blocks sent back

With idea 1 in place, the provider keeps the thinking blocks (with their
signatures) in the assistant's content and sends them back unchanged. The model
keeps its reasoning across the tool calls of a multi-step task. With
`display: "summarized"` the UI could show it; the default is empty text.

To test against the check from an older account: the beta
`thinking-binding-controls-2026-08-01` and
`thinking.block_binding.prefix_mismatch_behavior: "error"`.

## Measure first

The server sends the usage of each turn with its cache reads and writes
(`createUsageTurn`, `server/helpers/models.ts`). Before and after idea 1: the
same scripted conversation (a composition, then four edits over three turns),
comparing input tokens, cache reads, cache writes and the cost per turn.

## Small fixes on the way

In `sandbox/frontend/nuxt.config.ts`:

- **The routing model** is `claude-haiku-4-5` ($1/$5 per million tokens, 200K).
  Haiku 5.5 costs $0.10/$0.50, with 1M. It only preprocesses prompts
  (`server/helpers/routing.ts`), not the conversation.
- **Sonnet 5.5's cache reads** cost $0.10 per million tokens; the config says
  0.2, so the usage display shows them at double.

Check the beta names and the models' support in the API's docs before using
them: they change.
