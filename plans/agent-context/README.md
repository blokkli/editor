# The agent's context

What the model sees of a conversation, and what it costs. Written on 2026-11-27,
after phase 4 of compositions, from what a session with the composition tools
showed. The order was decided on 2026-12-18 (below); each idea is still planned
when its phase comes.

The pruning dates from when the models had a context of 200K tokens. The current
ones have 1M (Haiku 5.5, Sonnet 5.5, Opus 5.5), and a cached prefix costs a
tenth of the input price. Rewriting the history to keep it short now costs more
than it saves, and the model loses what it needs.

## The order

One cause, two symptoms: the model can't rely on what it sees of its own past. A
read that went stale makes it read again; a pruned input, or a refused call that
left nothing behind, makes it write again. The unchanged history (idea 1) is the
centre. What doesn't depend on it comes first, and stays part of the end state.

**How we work through it:** one row at a time. I propose, the user decides, then
I build it. Update this table after every decision and every commit.

Status: `open` · `proposed` (waiting) · `decided` (with the decision) ·
`done <commit>` · `dropped` (with the reason).

| #   | What                                                                                                                                                                                                                | Status                                                                                                                                                                                                                                                                                                                                   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | The two small fixes in the sandbox's config. No baseline: decided 2026-12-18, see "How we check".                                                                                                                   | open                                                                                                                                                                                                                                                                                                                                     |
| 1a  | An edit's result shows the change (idea 2, its first point).                                                                                                                                                        | open                                                                                                                                                                                                                                                                                                                                     |
| 1b  | `edit_composition` takes several edits (idea 3).                                                                                                                                                                    | decided 2026-12-18: the design in idea 3 as proposed (`edits` instead of the three parameters, every edit that fails named, all or nothing). Built 2026-12-18: unit spec (10, 9 seen red against a stub), the two composition agent E2E specs (27; the two new tests and the two that moved seen red against the old tool), verify green |
| 1c  | `update_composition` checks the version it was written from (idea 2, its third point).                                                                                                                              | open                                                                                                                                                                                                                                                                                                                                     |
| 1d  | No invalid inputs: strict tool use (idea 6).                                                                                                                                                                        | open                                                                                                                                                                                                                                                                                                                                     |
| 2   | The history switch (idea 1), with the notes about the user's changes and without `volatile` (the rest of idea 2). Fixes F36 of the compositions trial, for every tool. Its first step: the replay ("How we check"). | open                                                                                                                                                                                                                                                                                                                                     |
| 3   | The ceiling (idea 4). Before phase 2 reaches a project whose model has a smaller context.                                                                                                                           | open                                                                                                                                                                                                                                                                                                                                     |
| 4   | A refused write is kept (idea 7). After phase 2: until then, the refused call's input can be pruned before the model fixes it.                                                                                      | open                                                                                                                                                                                                                                                                                                                                     |
| 5   | Thinking blocks sent back (idea 5).                                                                                                                                                                                 | open                                                                                                                                                                                                                                                                                                                                     |

Phase 1 doesn't fix F36: the blocks were deleted after stale reads of ordinary
content, which only phase 2 ends.

To check before planning its phase:

- 1d: whether every tool's schema fits the JSON Schema subset strict mode takes.
- 2: how the client's edit history reaches the server, for the notes about the
  user's changes.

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

#### The design (decided 2026-12-18)

**The parameters:** `uuid`, `edits`, `texts`, `paragraphs`. `edits` replaces
`old_string`, `new_string` and `replace_all`: one change is a list of one. Two
ways to say the same thing would need a rule for a call with both, and the
feature isn't released. Without `edits` (or with an empty list), a call changes
only texts or the placed paragraphs' values, as today.

**Applying them** is a pure function of its own (`runtime/agent/edits.ts`: the
source and the edits in, the new source or the errors out), which the tool calls
before `prepareWrite`:

- in order, each to the source as the edits before it left it;
- an `old_string` occurs once in that source, or the edit has `replace_all`;
- `new_string` is taken literally (`$&` is no pattern, as today);
- refused: an empty `old_string`, and an `old_string` equal to its `new_string`
  (today that compiles and writes the same source again).

**When edits don't apply,** nothing is written, and the error lists every one of
them by its number, not only the first, with each kind's way out once:

```
Nothing was changed: 2 of 4 edits don't apply. Fix them and send all the edits again.
- Edit 2: old_string was not found.
- Edit 4: old_string occurs 3 times.
Not found: call get_composition and copy the text exactly, whitespace included. The edits apply in order, so the text may be in a part that an edit before it changed. A placed paragraph's values aren't in the source: they go in paragraphs.
Several times: add more of the surrounding text so that it occurs once, or set replace_all.
```

The edits after a failed one are still tried, on the source without it. One that
only fails because it builds on the failed one is then listed too; the sentence
about the order is for it. A call with one edit gets one line, as before.

**Why not what applies:** saving the edits that match and reporting the rest
would spare the model sending them again. But a call's `texts` and `paragraphs`
belong to its edits: the text for a reference that a failed edit would have
added is then a text without a reference, and the whole write is refused anyway,
with an error about the text. And a half-applied change is a step in the user's
history. Sending them again goes with idea 7: the source with the edits that
applied is the draft, and the next call brings only the one that failed.

**Then one write:** `prepareWrite` as today, so one compile, one measurement,
one mutation, one approval and one undo step. The result stays
`{ warnings, note? }`; what it shows of the change is 1a. A refused compile
names lines of a source the model never saw as a whole (today too, after one
edit): the lines' text in the error is 1a as well.

**What the model reads:** the tool's description (every change to a composition
in one call, in `edits`), the skill's points 4 and 6, and `update_composition`'s
pointer to it. Not the guide, so the model test has nothing to check.

**The rest:** `docs/modules/agent/architecture.md` (the tools' table) and the
composition skill for this repository.

**Tests,** each seen red first, none with a model:

- unit, `edits.spec.ts`: the order; an edit that builds on the one before; once,
  several times, `replace_all`; `$&` in a `new_string`; the same string; the
  empty one; every edit that doesn't apply is named, one that builds on it too;
- E2E, `composition.test.ts`: two edits and a text in one call are one
  `pbUpdateComposition` and one undo step; a call whose second edit doesn't
  apply leaves the source and the history as they were. Today's four calls with
  an `old_string` take the new shape.

**Decided on 2026-12-18,** each as proposed: `edits` instead of the three
parameters, not beside them; every edit that doesn't apply is named, not only
the first; all or nothing.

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

### 6. No invalid inputs: strict tool use

Added on 2026-12-18. A call whose input doesn't fit its schema is refused whole
(`Session.validateClientToolInput` parses it with the tool's Zod schema and
answers `Invalid input: …`), and the model sends all of it again. A wrong type
in one property of `create_composition` costs the whole source a second time.

- **`strict: true` on the tools:** the API then holds the model's input to the
  schema, so the mistake can't be made (Anthropic's docs, "Strict tool use"; on
  every current model). Today the Anthropic provider sets nothing and the OpenAI
  provider `strict: false`.
- **Zod stays** as the check behind it, and for the providers without it.
- **To check:** strict mode takes a subset of JSON Schema. Which tools' schemas
  need a change, and what a project's own tool with an unsupported schema gets
  (not strict, with a warning at the build).

Only for the shape. What a tool finds wrong when it runs (an unknown text key, a
field the paragraph type doesn't have, a source that doesn't compile) is idea 7.

### 7. A refused write is kept

Added on 2026-12-18. A write the tool refuses stores nothing: the skill says
"fix them all and send it again", and the model writes the whole source, its
texts and its paragraphs' values again for one wrong value. Any tool has this;
compositions are where it hurts, and a large `new_string` of `edit_composition`
has it too. Several edits in one call (idea 3) don't help: there is nothing to
edit yet.

What file tools do: the artifact is written first and checked after, so a failed
check never throws it away. Here:

- **A tool can keep its refused input as a draft** (an option of
  `defineBlokkliAgentTool`, with one store for all tools). The error says so,
  and a small call fixes the draft and writes it. For compositions that call is
  `edit_composition`. Nothing invalid reaches the backend.
- **Not chosen for now:** a generic tool that patches the last refused call's
  input, for every tool. No code per tool, but no known pattern either, and the
  other tools' calls are small. Again when a second tool needs it.
- **Not chosen:** saving the valid part. A source that doesn't compile can't be
  signed, and the one mutation is all or nothing on purpose.

To decide:

- **How long a draft lives:** until its write succeeds, the conversation ends,
  or the user changes that composition.
- **How the model reads it:** `get_composition` returns the draft, marked, so an
  `old_string` can be copied exactly. The errors already name the lines.
- **A new composition has no uuid:** `create_composition` returns a draft id
  that `edit_composition` takes in its place.

## How we check

Decided on 2026-12-18: no scripted conversations against the model as a
baseline. They cost real requests, the model's answers differ from run to run,
and the script itself takes trial and error. That the problem exists is known
("Today", and the compositions trial); what needs checking is that a fix works.
From the cheapest:

1. **Counted from the code:** unit tests and the E2E tests with the mock
   provider. Most of phase 1.
2. **The replay,** for what phase 2 costs: the history only grows and the
   model's view is a pure function of it (`projectForLlm`), so a recorded
   conversation gives, request by request, what today's pruning sent and what an
   unchanged history would send. Anthropic's token counting endpoint is free;
   the cache's reads and writes follow from how much of a request's beginning is
   unchanged. It says what the same conversation costs, not how the model then
   behaves, and its cache numbers are worked out, not measured. Built as phase
   2's first step.
3. **One request, not a conversation,** for a question about behaviour: a
   recorded history up to one decision, sent once in each form, and only the
   next tool call is read (after an edit: does it read the composition again?).
   A few cents; only when a decision depends on it.
4. **Whole conversations only when they happen anyway:** the user's own work
   with the agent, the client's second trial run. With their transcript saved.

**Recording** needs a small addition before phase 2: the transcript the editor
can ask for (`get_transcript`) has every message's full content, but not the
usage of each request (`createUsageTurn`, `server/helpers/models.ts`; the client
keeps them with the conversation). `tmp/transcript-compositions.json`
(2026-11-26) is one request as the model saw it, pruned: no use for the replay.

## Small fixes on the way

In `sandbox/frontend/nuxt.config.ts`:

- **The routing model** is `claude-haiku-4-5` ($1/$5 per million tokens, 200K).
  Haiku 5.5 costs $0.10/$0.50, with 1M. It only preprocesses prompts
  (`server/helpers/routing.ts`), not the conversation.
- **Sonnet 5.5's cache reads** cost $0.10 per million tokens; the config says
  0.2, so the usage display shows them at double.

Check the beta names and the models' support in the API's docs before using
them: they change.
