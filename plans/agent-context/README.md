# The agent's context

What the model sees of a conversation, and what it costs. Written on 2026-11-27,
after phase 4 of compositions, from what a session with the composition tools
showed. The order was decided on 2026-12-18 (below), and every row is built or
dropped since. How the agent handles a conversation now is in
`docs/modules/agent/architecture.md`; why, and what the checks with the model
showed, in `unchanged-history.md`. What was found on the way and not changed is
under "Left alone", at the end.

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

| #   | What                                                                                                                                                                                                                                                                                  | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | The two small fixes in the sandbox's config. No baseline: decided 2026-12-18, see "How we check".                                                                                                                                                                                     | Built 2026-12-18, with a third fix found on the way (a rewrite's usage was priced as the default model's): "Small fixes on the way". Done `2d07bdadd`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 1a  | An edit's result shows the change (idea 2, its first point).                                                                                                                                                                                                                          | decided 2026-12-18 after reading what others do (the design under idea 2). Built 2026-12-18: unit specs for the ranges, the parts and the messages, E2E for the tools and for what the model still sees of a read (each seen red first), verify green; checked with the model (13 requests). Done `9aca87325`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 1b  | `edit_composition` takes several edits (idea 3).                                                                                                                                                                                                                                      | decided 2026-12-18: the design in idea 3 as proposed (`edits` instead of the three parameters, every edit that fails named, all or nothing). Built 2026-12-18: unit spec (10, 9 seen red against a stub), the two composition agent E2E specs (27; the two new tests and the two that moved seen red against the old tool), verify green. Done `4da2d4704`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 1c  | `update_composition` checks the version it was written from (idea 2, its third point).                                                                                                                                                                                                | decided 2026-12-18 with 1a (the design under idea 2). Built 2026-12-18, before 1a: E2E for a missing, an outdated and an undone version and for an unpaired source (seen red first). Done `9aca87325`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 1d  | No invalid inputs: strict tool use (idea 6).                                                                                                                                                                                                                                          | dropped 2026-12-18: strict mode doesn't take the schemas of the tools it's for, and not every tool at once (the check under idea 6). Instead: the recording counts the calls refused for their shape (phase 2's first step), and idea 7 keeps such a call too.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 2–5 | The unchanged history (idea 1) with the notes about the user's changes and without `volatile` (the rest of idea 2), the ceiling (idea 4), a refused write that is kept (idea 7), thinking blocks sent back (idea 5): one design. Fixes F36 of the compositions trial, for every tool. | decided 2026-12-18, from research and after a Plan agent's validation: `unchanged-history.md`. Built in the phases below (P0 to P8, as that file names them).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| P0  | Checks with the model, before anything is built.                                                                                                                                                                                                                                      | done 2026-12-18 (no commit: 36 requests, 68 cents). All four passed: `unchanged-history.md`, "What the checks showed".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| P1  | The prefix guard and the request log, the mock provider's turn and usage, a loop test without a browser.                                                                                                                                                                              | Built 2026-12-18: the guard reports only (`transcript.requests`, shown in the transcript panel). Unit specs for the guard (20) and the loop (8: a `Session`, the mock provider and a scripted peer), E2E `request-log`, each seen red first. The loop test pins today's three rewrites. The providers' capabilities move to P3, where they are first read. Done `3311bc265`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| P2a | Nothing is rewritten: the projection, `volatile`, `prunedSummary` go; a result's cap; the whole conversation stored.                                                                                                                                                                  | Built 2026-12-18. A request sends, and the state stores, every message as recorded (`toWireAll`); the loop test asserts that no request rewrites a message. `volatile` and `prunedSummary` are gone from the tool's type, 51 tools, the strip plugin and the docs. A result is capped at 100,000 characters when recorded, the note included, so a capped result isn't cut again on a restore. Found on the way: nuxt-security answers 413 to a save of 2 MB or more, and the client only logs it. The sandbox allows 16 MB for that route, the docs say so, and E2E `conversation-size` saves and restores 3 MB. Done `baf479873`, `d49a148ce`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| P2b | `ConversationLog` and `Round`, blocks as received, the state as one signed string.                                                                                                                                                                                                    | Built 2026-12-18. The log's entries are `prompt`, `response` and `results`, each with an id and `harness` for what the server wrote itself; `messages()` sends two user entries in a row as one message, so a restore no longer refuses them (bug 1, its restore half). A `Round` collects a response's blocks and results and appends both in one step: `create_plan` returns its result like any tool, recorded once with the user's answer (bug 2). The server's own calls get ids from the log's counter (bug 4), and don't move the mock's turn. Providers hand over complete blocks (`block` event); the text is stored as written, "ß" becomes "ss" only on the way to the editor. The state is one deflated, base64 string with an HMAC of all of it (`storedState.ts`); the client stores both strings unparsed. Decided: compressed (E2E `conversation-size` now uses a text that doesn't repeat). Until P2c: retry and edit still name a user message by its index, a cancelled round is dropped (also one that waits for a plan's approval), a failed prompt is removed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| P2c | Cancel and failures, entry ids for retry and edit.                                                                                                                                                                                                                                    | Built 2026-12-18. A stop no longer drops the round: the client returns a result for every call it got, the server records the response with the text that was shown and a note, then sends `done`; the client is busy until then. A response cut off at the output limit loses its unfinished call and gets a note that names it. A failed request keeps the user's message; what a response did before it failed is recorded. `note` blocks are new (`server/helpers/notes.ts`), sent as bracketed text until P3. Retry and edit name the message by the id the server recorded it under (`prompt_recorded`, `start`'s `replaces`): bugs 1 and 3. Not as planned: the `cancel` carries no outcomes (a tool that still runs has none); the mutation index per call comes with P2d. E2E `stop` and `retry`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| P2d | The user's changes: the client's report and the note.                                                                                                                                                                                                                                 | Built 2026-12-18. The editor reports with `start` and every `tool_result` what changed on the page without the agent (`pageChanges`: done, undone, or only that the history was rewritten), read from its history by a tracker (`app/helpers/pageChanges.ts`) that skips the entries of the agent's own calls. The server records a note (`server/helpers/pageChangesNote.ts`, check 3's wording): before the user's message, or after the results of a response's calls. The tracker's place is stored with the conversation, so a restored one reports what changed since as changes "that this conversation doesn't show". E2E `page-changes`. Found on the way: `getAgentTranscript` left the transcript's dialog open, which took the next click.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| P3  | The head: the system prompt rendered once, every tool declared and the lazy ones deferred, capabilities.                                                                                                                                                                              | Built 2026-12-18. `buildHead` (`server/helpers/requestHead.ts`) writes the system prompt and the tools once per conversation; the loop sends them as they are. Sections and skills are written from `StablePageContext`; `modes`, `activePlan`, `loadedSkills` and `lazyTools` are gone from their context, a section on the edit modes and one on how plans work are new. Every tool is declared, by name, with its modes in its description; lazy ones are deferred where `capabilities(model)` says so, and `load_tools` and `load_skills` answer with `references` (Anthropic: `tool_reference`). What a prompt or the routing loads is a call the server writes. What is loaded is read from the log; the stored state loses `activatedLazyTools`. The plan's tools are always declared and refuse with the reason. The editor's state comes as notes in an entry of its own (in full with the first message and after a restore), the selection as a note in the user's message; notes go into one system message after the user message where the model takes one. The guard throws where the mock is enabled. Not as planned: a note with the page's title is marked `data` and never sent as a system message; the head sorts the paragraph types (the backend's order differs per session, found by E2E). Unit: 59 more tests, 323 in all (the loop's snapshot of three rewrites is now none); E2E `mode-context`, `mode-guard`, `ownership-flow`, `selection-context`, `routing-autoload` rewritten.                                            |
| P4  | The cut at the ceiling.                                                                                                                                                                                                                                                               | Built 2026-12-18. `contextCeiling` (a module option, 150,000 tokens, at least 50,000) is compared with what the last request took, as the provider counted it (kept on the response's entry, so it holds after a restore). Over it, `Session.summarise` asks the model for a summary with the same head and one more message (`helpers/cut.ts`; the guard compares it without recording it), `log.cut` replaces the entries by the summary, a running plan, the editor's state and, in the middle of a turn, the user's last message as written, and what was loaded is loaded again. Before the next message is recorded, or between two requests of a turn. A failed or stopped summary leaves the log as it was. The client shows that it happens, marks the place and offers no retry or edit above it; the retry of an error sends a summarised message once more instead. The mock answers a summary request from a `summary` entry and takes its ceiling from a `ceiling` entry; its turn count goes on across a cut (`turnsBefore`, stored). Not as planned: a conversation is only cut when it has also doubled since its first request (or its first after a cut), so that one that begins near the ceiling doesn't ask for a summary with every request. Unit: 34 more tests, 357 in all; E2E `context-ceiling` (4 tests, with a restore), 100 in the agent's set.                                                                                                                                                                              |
| P5  | Restoring: the plan and the head's hash in the state, stubs for tools that are gone.                                                                                                                                                                                                  | Built 2026-12-18. The stored state gains `headHash`, the hash of the system prompt and the tools that the conversation's last request went out with; the head is built anew with a restored conversation's next message (`Session.conversationHead`), and another hash makes the guard's baseline `rebuilt` instead of `restored` (what phase 6 moves `thinkingFrom` by). The plan isn't a field beside the log but recorded in it: `LogEntry.plan` on the results of each response that changed it and on a summary's entry, `log.plan` reads the last one. So a restore has the plan (it was lost), a retry or an edit of a message gives it back as it was before that message (it stayed what the removed messages had made it: a model that began a plan again was refused), and the cut carries it. The client gets a `plan_update` after a restore and when a message is replaced. `stepHasWork` is part of the plan (`server/helpers/plan.ts`). A tool that the log names (a call or a reference, `log.namedTools`) and that the page no longer has is declared as a stub (`RequestHead.gone`: deferred, "no longer available"), only where the provider defers tools; it's in no list, `load_tools` doesn't know it, a call to it is refused. The stubs are part of the hash, so a conversation restored twice on the same page is `restored` the second time. Left alone: a restore that fails leaves the server's earlier conversation in the session while the client clears its own.                                                          |
| P6  | Thinking blocks kept and sent back.                                                                                                                                                                                                                                                   | Built 2026-12-18. A response's reasoning is a block of its own, `{ type: 'reasoning', provider, block }`: the provider's block as received (Anthropic's `thinking` and `redacted_thinking`, OpenAI's reasoning item), sent back in place, and only to the provider it came from. The Anthropic provider reads the complete blocks from the SDK's stream (`streamEvents`) and builds its request in `buildRequest`. The capability `thinking` (Opus, Sonnet, Haiku from 5.5; Fable, Mythos from 5.1) makes the loop and the request for a summary ask for adaptive thinking; with `enableMock` they also ask for an error on a block that fails its check (`prefix_mismatch_behavior: "error"`, a beta sent as a header). `log.forgetReasoning()` leaves the reasoning so far out of what is sent (`reasoningFrom`, stored; the plan's `thinkingFrom`): after a restore with another head, and when the provider refuses the reasoning (`RefusedReasoningError`: the guard's baseline `stripped`, one more request where the mock is off, the error shown where it is on). `Round` doesn't record reasoning that nothing follows. The transcript shows the blocks that are sent. Unit: 32 more tests, 418 in all, each seen red first. Checked with the model (check 7, 16 requests, 10 cents): thinking sent back in the middle of a turn and after it is accepted and the cache read; a changed first message is refused, and accepted again without the reasoning. Not checked: OpenAI's path (no key), a response with an empty text block (none came). |
| P7  | `retry_tool_call`.                                                                                                                                                                                                                                                                    | Built 2026-12-18. A refused call of one of the page's tools with an input over 2,000 characters (refused for its shape, or by the tool's `{ error }`) gets a handle in its error (`r1`, `r2`, …) and `refused: { handle }` on its result's block, never sent. `retry_tool_call` (a server tool, always declared, in the words of check 2) takes the handle, `set` (properties by path) and `edits` (text inside a string property), and answers with the changed call: a server tool may return `{ call }` instead of `{ result }`, and the loop makes that call with every check the model's own get (mode, shape, approval), so the editor shows the tool itself. A retry that is refused too gets a handle of its own, with the input it made kept beside its result. Handles are counted from the log (`refusedCount`, `refusedBefore` across a summary): none after a cut, none for a stopped call. `applyEdits` and `describeFailures` moved to the agent's `shared/textEdits.ts`, the hints a parameter; `edit_composition` imports them. Unit: 50 more tests and the 17 moved ones, 485 in all, each seen red first. E2E: `retry-tool-call.test.ts` (a refused `add_paragraphs`, retried with `set`). Not checked with the model again (check 2 had the same words).                                                                                                                                                                                                                                                                               |
| P8  | Docs and skills.                                                                                                                                                                                                                                                                      | Done 2026-12-18. Each phase wrote its own docs; this one brought this file up to date (the ideas say what was built, "Today" is "Before") and had the agent's docs and skills read against the code by a second reader: 24 statements that the code doesn't back, each checked and corrected. Most were older than this plan: tool factories that don't exist, mutations that "need approval" (only with `requiresApproval`), `init` sending tool definitions (it sends names; the server builds the schemas), a `text` message, the order of the system prompt's sections (by cache group first), the adapter's conversation types, the methods the feature requires. Added: the limits of a turn, the two builds of a tool file, what a mutation returns to the model, a prompt's `tools`, `skills` and `preExecute`, the charts module's tools. `bun run docs:build` passes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

In the text below, "phase 1" is the rows 1a to 1d and "phase 2" the unchanged
history (row 2, now P1 to P3). Phase 1 doesn't fix F36: the blocks were deleted
after stale reads of ordinary content, which only phase 2 ends.

## Before

The state on 2026-11-27, which the rows above replaced: kept as the record of
why. None of it is in the code any more.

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

Built (rows P1 to P3). The design is `unchanged-history.md`; in short:

- **A conversation has a head and a log.** The head is the system prompt and the
  tools, built once. The log is the messages, and only grows. A request sends
  both as they are.
- **What changed between two requests has a place at the end:** a load's result
  refers to its tools, the results of the plan's tools say what is next, and the
  page's state and the user's changes are notes of the user's message.
- **Every tool is declared from the first request,** the lazy ones deferred
  where the provider can (the 5.5 models). Elsewhere all are declared in full.
- **The last message carries a cache marker.** A guard compares every request
  with the one before it, and the request log shows what the cache read.

Proposed here and not built: a `tool_addition` in a system message (a beta; a
`tool_reference` in the load's result needs none), and the plan's progress and
the unloaded tools as text appended to the messages (the results say it). The
one-hour cache is still to be decided, from the request log.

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

All four are built: the edits' results (row 1a), the notes about the user's
changes (P2d), the version check (1c), and `volatile` is gone (P2a).

#### 1a: the design (decided 2026-12-18)

**What stands in its way today:** `get_composition` is `volatile`. After any
successful mutation, its result becomes `{"stale":true,…}`: the agent's first
edit hides the read the edit's result builds on. With only the changed lines in
the result, the model then has those lines and no source, and reads again for
the next change elsewhere. So 1a has two halves, and the second needs 1c.

**1. The result shows what changed.** A successful `edit_composition` returns,
beside `warnings`, the source's new version, its number of lines, and the
changed parts of the source as it is stored now:

```json
{
  "success": true,
  "version": "c1k2x9f",
  "lines": 24,
  "changed": [
    {
      "line": 9,
      "text": "    <h2>{{ texts.title }}</h2>\n    <p class=\"note\" :title=\"texts.aside\">{{ texts.note }}</p>\n    <p class=\"intro\">{{ texts.intro }}</p>"
    },
    { "line": 21, "text": "  display: grid;\n  gap: var(--space-md);\n}" }
  ],
  "warnings": []
}
```

- `text` is the source's own lines, without line numbers in it, as
  `get_composition` gives the source: an `old_string` can be copied from it.
  `line` is the number of its first line, for the warnings, which name lines.
- Each part is the changed lines with 10 lines around them (the example shows
  fewer); parts that touch become one. A change of more than 40 lines shows its
  first and last 3 (the model wrote the rest in this call). At most 10 parts,
  then `more: <n>` (a `replace_all` over many places). When the parts cover more
  than half of the source, the result is the whole source, as one part from
  line 1.
- Where they come from: `applyEdits` keeps the ranges it changed, moved along by
  the edits after them; `changedParts` turns ranges into parts. A range is where
  `new_string` differs from `old_string`: not the text around a change that an
  edit repeats to say where it is. No diff library. Line endings in an edit's
  strings become `\n` first, as the compiler stores them, so the ranges fit the
  stored source.
- Nothing for a call that only changes texts or values, and nothing for
  `create_composition` and `update_composition`: the model wrote all of it.

**2. The read stays.** `get_composition` loses `volatile`. One line in the
composition module; the history's mechanism stays as it is until phase 2, for
every other read. What the flag protected:

- an edit from an old read: `edit_composition` applies to the current source, so
  an `old_string` that is gone is refused, not misapplied;
- `update_composition` from an old read, which overwrites: 1c's check. Hence 1c
  first;
- the agent's own changes by other tools (`update_text_fields` on a wording):
  the model made them, and they are in its history;
- the user's changes: never marked a read stale ("Today").

The size and age limits can still compress an old read to `composition source`;
the model then reads again. They compress from the oldest, so a read never stays
while an edit after it is hidden.

**3. A message names its line's text.** Errors and warnings say "Line 12, column
5: …", of a source the model has never seen as a whole after an edit. Each such
message gets the line under it (trimmed, at most 120 characters around the
column), for all three writes:

```
- Line 12, column 5: an event handler isn't allowed: use a component
    12 | <div class="card" onclick="open()">
```

**What the model reads:** `edit_composition`'s "Call get_composition first"
becomes: read it once; an edit's result shows the lines it changed, so go on
from what you have; read again when an `old_string` isn't found (the user may
have changed it). `get_composition`'s description and the skill's point 4
likewise.

**Tests,** each seen red first:

- unit: the ranges through several edits (one before, one after, one inside an
  earlier range, `replace_all`, a deletion); the parts (context, merging, the
  long change, the cap); the line's text in a message;
- E2E, tools: `changed` of the two-edits call; a refused compile names its
  line's text;
- E2E, with the mock provider: the agent reads, edits and answers; in the
  transcript, the model still sees the read's source after the edit (today:
  `stale`). That is the effect, checked without a model;
- whether a model then goes on without reading again is behaviour: checked with
  single requests (below).

**Checked with the model** (2026-12-18, `claude-sonnet-5-5`, "How we check",
point 3). The context is a recorded one: the system prompt and tools of a
session with the composition skill, the guide, the read of a composition of 98
lines and one edit of it, then a new request. 39,000 input tokens a request.

| What the model had                                   | The new request                 | Its next step                                                                                 |
| ---------------------------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------- |
| The read, and the edit's `changed` and `version`     | a change far from the edit      | 5 of 5: `edit_composition`, with an `old_string` from the read that applies                   |
| As before this change: the read stale, a bare result | the same                        | 3 of 3: `get_composition` again                                                               |
| The read, and the edit's `changed` and `version`     | write it anew in another layout | 5 of 5: `update_composition` with the edit's version; all five sources have the edit's change |

13 requests, $0.44 at the config's prices. What it doesn't say: one model, one
composition, one edit before the request, one step after it. The second row is
rebuilt from the recording (the old texts, the read replaced by the stale
marker), not recorded with the old code. Seen on the way: the model's answers
start with a thinking block although the request asks for none (idea 5).

**Limits:** the stale marker still hides every other read after a mutation (page
content: F36, phase 2), and nothing announces the user's changes yet.

**Decided on 2026-12-18,** after reading what others do (below):

1. The result is the changed parts, with 10 lines around them, not 3, and the
   whole source when the parts would cover most of it.
2. `get_composition` loses `volatile` now, after 1c.
3. 1c first, then 1a.
4. The model's behaviour is checked with single requests to the API (the real
   request, a few per variant, the next tool call read), not with agents given a
   transcript.

**What others do** (read on 2026-12-18; the quotes are theirs):

- _The result of an edit._ SWE-agent (arXiv 2405.15793): "the file viewer
  automatically displays the updated content" after an edit; its principle
  "Environment feedback should be informative but concise"; a viewer of 100
  lines solved 18.0%, of the full file 12.7%, of 30 lines 14.3% (SWE-bench Lite,
  GPT-4 Turbo): both everything and too little cost. Anthropic ("Writing
  effective tools for agents"): "return only high signal information". Neither
  Anthropic's text editor tool nor OpenAI's apply_patch guide says what a
  successful edit returns; neither returns the file. No source compares the
  changed lines with the whole content after an edit.
- _Hiding a read._ Manus ("Context Engineering for AI Agents"): "Make your
  context append-only. Avoid modifying previous actions or observations"; what
  is dropped must be "restorable". Anthropic's context editing clears "the
  oldest tool results in chronological order", past a threshold, and
  "invalidates cached prompt prefixes" each time. Against keeping everything:
  SWE-agent solved 18.0% with the observations before the last five collapsed,
  15.0% with the full history (2024, no prompt cache). Whoever hides results
  does it by age or size, oldest first, in rare steps; nobody hides a recent
  read because a write followed it. Hence also the ceiling (idea 4), for quality
  and not only for cost.
- _The version._ HTTP's `If-Match` "can be used to prevent the lost update
  problem" (MDN), refused with 412. Claude Code refuses to write a file it
  hasn't read, and announces a change by someone else instead of hiding the
  read.
- _Checking behaviour._ LangSmith's docs call it a single-step evaluation:
  "Evaluate any agent step in isolation (e.g., whether it selects the
  appropriate tool)", "relatively fast to run (because they only involve a
  single LLM call)", but it doesn't "capture the full agent". LangChain: "about
  half of our test cases looked like single step evals". Anthropic: run
  evaluations "programmatically with direct LLM API calls"; "Lots of redundant
  tool calls" is the sign to look for.
- _A message with its line._ SWE-agent shows "a snippet of the file contents
  before/after the error was introduced" (18.0% with that guardrail, 15.0%
  without).
- Not verified: Cline's source (404; a copy of its prompt says it returns the
  whole file because a formatter changes it after the edit, which nothing does
  here). Parts of two long pages came as summaries: context editing's defaults,
  SWE-agent's appendix.

#### 1c: the design (2026-12-18, with 1a's decisions)

- **The version is the source's:** its scope (`scopeOf`, the value of
  `data-bkc`), which the stored output already holds. `get_composition` returns
  it as `version`; so does every write, for the source it stored: the model goes
  from write to write without reading.
- **`update_composition` takes `version`** and refuses when it isn't the stored
  one: the source changed since (an undo, another conversation), read again.
  Without one it refuses too. The check needs only the stored output, not the
  source. Two ways out stay: without an output this editor can read, nothing is
  checked; and when the stored source doesn't belong to the output,
  `get_composition`'s error names the output's version, to write anew with.
- **`edit_composition` takes none:** it applies to the current source.
- **What it doesn't catch:** a text or a placed paragraph's value the user
  changed since the read. The source is all an editor can't change; the notes
  about the user's changes (phase 2) are for the rest.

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

Built (row P4): `contextCeiling`, 150,000 tokens by default, compared with what
the last request took. Over it, and over twice the conversation's first request,
one request asks the model for a summary, and the log starts again from it: with
the plan, the editor's state and what was loaded. The API's compaction and
context editing aren't used. The whole conversation is stored (the limit of 7
turns went with P2a).

### 5. Thinking blocks sent back

Built (row P6): a response's reasoning is kept as the provider sent it, and sent
back in its place. With another head after a restore, or when the API refuses a
block, the reasoning so far is left out from then on.
`prefix_mismatch_behavior: "error"` (the beta
`thinking-binding-controls-2026-08-01`) is sent where the mock is enabled: the
dev server and the E2E build. Showing the thinking to the user isn't built.

### 6. No invalid inputs: strict tool use

Added on 2026-12-18. A call whose input doesn't fit its schema is refused whole
(`Session.validateClientToolInput` parses it with the tool's Zod schema and
answers `Invalid input: …`), and the model sends all of it again. A wrong type
in one property of `create_composition` costs the whole source a second time.

- **`strict: true` on a tool:** the API then holds the model's input to the
  schema, so the mistake can't be made (Anthropic's docs, "Strict tool use"; on
  every current model). Today the Anthropic provider sets nothing and the OpenAI
  provider `strict: false`.
- **Zod stays** as the check behind it, and for the providers without it.

**Checked on 2026-12-18:** the schemas of a recorded request (14 tools, the
composition skill loaded; `tmp/agent-probe/transcript.json`) against the docs'
"JSON Schema limitations" and "Schema complexity limits" ("Structured outputs",
which strict tool use shares).

- **Not on every tool.** A request takes 20 strict tools, with 24 optional
  parameters and 16 parameters with a union type among all of them. The 14 tools
  have 25 optional parameters, and the sandbox has 57 client tools that load as
  they're needed. The docs: "Mark only critical tools as strict."
- **The tools it's for don't fit.** `create_composition`, `update_composition`,
  `edit_composition` and `add_paragraphs` take objects whose keys aren't known
  ahead: `texts` (by text key), `paragraphs` (by the paragraph's key), a
  paragraph's `contentFields` (by field), `options`. Strict mode wants every key
  listed (`additionalProperties` "must be set to `false`"; anything else is a
  400), and the docs' way out is an array of `{ key, value }` items.
  `add_paragraphs` also nests paragraphs in paragraphs, and recursive schemas
  aren't supported.
- **Small things:** `maxItems` (`load_skills`) and a `minItems` above 1
  (`create_plan`) would have to go from the sent schema, and every object needs
  the `additionalProperties: false` that `stripSchemaOverhead` removes today.
- **What it costs when it fits:** the first request with a schema waits for its
  grammar (kept 24 hours after its last use). A response cut off at its token
  limit can still be incomplete.
- **No recorded case.** No saved transcript (`tmp/*.json`, 82 tool calls) has a
  call refused for its shape. That says little: five requests, each as the model
  saw it after the pruning. The mistake the code knows, an array or object sent
  as a string, is already repaired before the check (`coerceStringifiedParams`).

**Decided on 2026-12-18:** not built.

- Made strict, the composition tools would take their texts, paragraphs and
  options as lists of `{ key, value }`: a new format for calls that work, apart
  from `add_paragraphs`' (which can't be strict), for a mistake that isn't
  recorded once. The three would use 17 of the 24 optional parameters.
- The tools that fit as they are have small inputs: a second try costs little.
- **Instead:** the request log (P1) counts the calls refused for their shape,
  and idea 7 keeps such a call like one the tool refused. Strict mode again when
  the count says it's worth a format.

Only for the shape. What a tool finds wrong when it runs (an unknown text key, a
field the paragraph type doesn't have, a source that doesn't compile) is idea 7.

### 7. A refused write is kept

Added on 2026-12-18. A write the tool refuses stores nothing: the skill says
"fix them all and send it again", and the model writes the whole source, its
texts and its paragraphs' values again for one wrong value. Any tool has this;
compositions are where it hurts, and a large `new_string` of `edit_composition`
has it too. Several edits in one call (idea 3) don't help: there is nothing to
edit yet.

Built (row P7), not as first proposed here (a store of drafts, an option of each
tool): with an unchanged history the refused call stays in the conversation in
full. So `retry_tool_call` names it by a handle from its error and sends only
what changes, for every tool. Checked with the model first: 5 of 5 used it, with
changes of 41 to 174 characters instead of 3,500 to 4,100.

Not chosen: saving the valid part. A source that doesn't compile can't be
signed, and the one mutation is all or nothing on purpose.

## How we check

Decided on 2026-12-18: no scripted conversations against the model as a
baseline. They cost real requests, the model's answers differ from run to run,
and the script itself takes trial and error. That the problem exists is known
("Before", and the compositions trial); what needs checking is that a fix works.
From the cheapest:

1. **Counted from the code:** unit tests and the E2E tests with the mock
   provider. Most of phase 1.
2. **The replay,** for what phase 2 costs: the history only grows and the
   model's view is a pure function of it (`projectForLlm`), so a recorded
   conversation gives, request by request, what today's pruning sent and what an
   unchanged history would send. Anthropic's token counting endpoint is free;
   the cache's reads and writes follow from how much of a request's beginning is
   unchanged. It says what the same conversation costs, not how the model then
   behaves, and its cache numbers are worked out, not measured. Replaced on
   2026-12-18 by the prefix guard and the request log of `unchanged-history.md`
   (P1): they check every request against the one before, and the usage shows
   what the cache really read.
3. **One request, not a conversation,** for a question about behaviour: a
   recorded history up to one decision, sent once in each form, and only the
   next tool call is read (after an edit: does it read the composition again?).
   A few cents; only when a decision depends on it. Done once, for 1a: an E2E
   spec with a mock script ran the tools for real and saved the transcript
   (`get_transcript`: system prompt, tools, messages as the model sees them); a
   script in the container (it has the key) built the request from it, counted
   its tokens first (free), then sent it a few times, one after the other, so
   that all but the first read the cache. Both are in `tmp/agent-probe/`, not in
   the repository.
4. **Whole conversations only when they happen anyway:** the user's own work
   with the agent, the client's second trial run. With their transcript saved.

**Recording** needs a small addition, P1's request log: the transcript the
editor can ask for (`get_transcript`) has every message's full content, but not
the usage of each request (`createUsageTurn`, `server/helpers/models.ts`; the
client keeps them with the conversation). `tmp/transcript-compositions.json`
(2026-11-26) is one request as the model saw it, pruned: no use for the replay.

The replay also counts the calls refused for their shape (results that start
with `Invalid input:`, which the transcript has), for idea 6.

## Small fixes on the way

Done 2026-12-18, in `sandbox/frontend/nuxt.config.ts`, the consumer skill
(`skills/blokkli-setup-agent`) and the docs' examples. The prices are those of
Anthropic's pricing page on that day.

- **The small model** is `claude-haiku-5-5` instead of `claude-haiku-4-5` ($1/$5
  per million tokens, 200K). It costs $0.10/$0.50 for a prompt up to 100,000
  tokens and five times that above, with 1M, and counts the same text as about
  30% more tokens. It isn't only the routing model
  (`server/helpers/routing.ts`): field edit streams (rewrites and translations,
  `server/stream.ts`) run on the first model of the list, which it is.
- **Sonnet 5.5's cache reads** cost $0.10 per million tokens; the config said
  0.2, so the usage display showed them at double.
- **A stream's usage was priced as the default model's:** Sonnet's prices for
  Haiku's tokens. The stream's model now prices it (`getStreamModel`,
  `server/helpers/models.ts`), and a request can no longer name its model (no
  client did).

**Checked with the model** (one request each, through the routes of the running
frontend, 0.15 cents together; `tmp/agent-probe/small-model.mjs`):

| Request                                  | Result                                                                             | Time                         | Tokens                              |
| ---------------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------- | ----------------------------------- |
| Routing ("add a chart, then translate")  | the forced tool call is accepted; 4 skills and 9 tools that fit                    | 1.1 s                        | 6,404 written to the cache, 185 out |
| A rewrite of a title and a text (markup) | both fields in the stream's format, the text a quarter shorter, with its link kept | first text 3.2 s, done 3.6 s | 1,864 written to the cache, 788 out |

By its length, the rewrite's text is about a sixth of its 788 output tokens. The
rest is most likely thinking, which Haiku 5.5 does by default (the provider
drops those blocks, so it wasn't seen): the wait before the first text.

Left as they are:

- **Routing without a routing model** falls to the default model. Sonnet 5.5 and
  Opus 5.5 refuse a forced tool call, so routing then loads nothing, with only a
  warning in the server's log. The docs and the consumer skill say so.
- **Routing writes a cache that only the same prompt would read:** the
  breakpoint is on its one message, which ends with the user's prompt. That is
  25% on about 6,400 tokens, $0.16 per 1,000 conversations at Haiku 5.5's
  prices.

Check the beta names and the models' support in the API's docs before using
them: they change.

## Left alone

Found while the rows above were built (2026-12-18) and not changed: none of it
was asked for. Since 2026-12-21 the list is worked through like the table above:
one entry at a time, proposed with a recommendation, decided by the user, then
built (its tests seen failing first, `bun run verify` and the agent's E2E specs
passing), committed at once and moved to a "Done from this list" section below.
What stands before those sections is open and not decided. Paths under
`src/modules/agent/runtime/` unless they say otherwise.

**Next:** not picked. Of what can cost a user something, only the limit of a
turn is left, on purpose. Open are the two under "There, and unused or out of
date".

### Can cost a user something

The four on saving, restoring and a new conversation, with a fifth (a connection
that closes), are built: [lifecycle.md](lifecycle.md), and "Done from this list:
the conversation's lifecycle" below.

- **Nothing limits a turn whose calls succeed.** The server ends a turn that
  gets nowhere (below), but a model that makes successful calls without end goes
  on until the user stops it. Not seen. Left without a limit on 2026-12-21: the
  most responses in a turn of the model test were 11, a large page build can
  take many times that, and a number picked without a measurement either fires
  in the middle of a task or bounds nothing.

### There, and unused or out of date

- **No built-in tool sets `requiresApproval`,** so every change of the agent
  applies at once. The flag is read (`app/providers/toolsProvider.ts`), for a
  project's own tools.
- **The `interaction` section of the system prompt** is `per-page` and reads
  nothing of the page since `c16b64ec6`. As `static` it would stand between
  `workflow` and `important-rules` instead of after `plan-mode`: the order the
  language rule and the line on UUIDs were checked in would change, for about
  350 tokens more in the part that every page shares. Left 2026-12-21.

### Done from this list (2026-12-21)

The mechanical ones, in one pass. `bun run verify` and the agent's E2E specs (30
files, 108 tests) passed after it.

- **`accept` and `reject`** are gone: the client messages, their handlers and
  `Session.acceptChanges` and `rejectChanges`. No client sent them.
- **An error's `retryable`** is gone, from the server's message, the stored item
  and the panel: the retry was offered for every error, and still is.
- **`checkingReadability`** has one source text ("Checking readability", with
  the ellipsis from `more: true`).
- **The comment on `lazy`** (`app/types/index.ts`) says what P3 built. Two
  comments and the `agent-e2e-testing` skill said that the mock counts assistant
  messages: corrected too.
- **The mock playground's config** names the sandbox's models and prices.
- **A tool's `mockParams` and `mockParamsVariants`** are gone, from the type and
  from the four tools that set them. Nothing read them: the debug gallery that
  rendered a tool's component with them went with `041c2404f`. Found when they
  were to be documented.
- **`openAgentPanel`** no longer waits. The button is part of the panel from
  when the agent is ready, hidden without a conversation: the helper waits for
  it to be attached and clicks it when it's visible. The agent's specs took 105
  seconds before and 98 after (407 and 377 seconds of test time: ten waits).
- **The specs of `retry_tool_call`** were checked against the code: 32 changes
  to `index.ts`, `offer.ts` and `changes.ts`, one at a time (a refusal dropped,
  a limit moved, a guard removed). The specs noticed 27. Five tests were added
  for the other five, each seen failing with its change: a number that isn't
  digits alone ("0x0"), a name that every object inherits (for `set` and for
  `edits`), a path through a list's text, and failed edits in the order of the
  call.
- **The limits are in the docs** (`docs/modules/agent/`): 20 changes made and 20
  undone in a report of the user's changes, a stored state of up to 64 MB, 5
  redirects for `web_fetch`, the ping every 30 s and the reconnect after 3 s, 10
  times; and what `_details` and `_skipLlmResponse` in a component's result do.

### Done: what the review of these commits found (2026-12-22)

The `code-review` skill went over the seven commits from "the response's text in
the panel" to "a name that isn't a string literal". Two findings, one of them
real, and one more found while it was reproduced:

- **A stop while a change was being saved.** The change was made, the model was
  told that the user stopped before answering, and since `own()` nothing told it
  otherwise. The call now waits for the save and returns what came of it, as the
  tools without an approval always did.
- **A save whose request fails** (no connection, a 500) threw in the component
  of the approval: the editor's fatal error page came up and the call never
  ended. `applyMutation` now returns it as a failure. The model is told that it
  isn't known whether the change was saved, and not to repeat it. Older than
  these commits.
- Not changed: conversations stored with the history's old signature lose
  "Retry" and "Edit" for the messages they have. Those of a release can't be
  restored anyway (another format).

### Done from this list: a name that isn't a string literal (2026-12-22)

A comment in `build/AgentCollector.ts` called such a tool or skill invisible to
the model. Tried in the editor with one of each: both are listed, loaded and
used like any other. Only the generated types don't have the name, so a prompt
can't name it typed.

- **The comments, the build's warning and the `blokkli-setup-agent` skill** say
  so now.
- **The lists `toolNames` and `skillNames`** are gone from the generated client
  code: nothing read them.

Found on the way:

- **The dev server didn't notice a changed tool file.** The server's copy of a
  tool is imported with a query (`?blokkliAgentTool`), so nothing watched the
  file: the model got the old description, parameters and modes until a restart
  or a change of another server file. `AgentToolStripPlugin` watches it now.
- **A tool without `modes`** made every conversation hang at "Thinking…", used
  or not. TypeScript reports it, but neither the dev server nor a build did. It
  now stops the build like a missing `description`, with the file's name. A tool
  that spreads another object into its definition isn't checked for what it
  lacks.

### Done from this list: line endings (2026-12-22)

The entry was that `applyEdits` (`shared/textEdits.ts`) turns `\r\n` into `\n`
in the text it edits. That stays, since nobody sees it: a composition's compiler
does the same before anything is stored (`compiler/parse.ts`), and
`retry_tool_call` changes a text that the model wrote itself.

Next to it was a real one. A text that is stored with `\r\n`, as forms save it,
didn't take the model's patches (`operations` of `update_text_fields`, and those
of a rewrite) as it should:

- **A `search` that ends with a line break** matched only by the fallback that
  ignores whitespace, which leaves the break: a removed line left a blank one.
- **A CSS selector of an element with line breaks in it** (a list, a table)
  changed nothing, and nobody was told: the HTML parser gives `\n`, which isn't
  in the text.

`applyOperations` (`app/tools/helpers.ts`) now applies a patch to the text with
`\n` and gives the result the text's own line endings. A text that has both
kinds is patched as before. How many texts of real projects have `\r\n` isn't
known: the sandbox has none.

### Done from this list: a change during a tool call counted as the call's own (2026-12-22)

Everything that changed between the start and the end of a call that isn't a
query was taken for the call's own, so the model wasn't told of it. Tried in the
editor:

- **While a rewrite was written,** before its approval appears, the user could
  edit, and the model wasn't told. When it was the same text, the approval
  compared with the user's new version, so nothing was overwritten unseen.
- **While the approval was open,** the mouse was locked, but Ctrl+Z undid a
  change, and the model wasn't told.
- Read in the code, not tried: the same gap while a translation is fetched and
  while a composition is compiled.

Decided: tell the model what the user changed (not lock the editor while such a
tool runs, or for the whole turn).

- **The agent saves through `applyMutation` of the tool context.** The tracker's
  `own()` leaves out what is saved there, and only that. It isn't in the
  editor's `applyMutationSilently`, as first planned: the editor's translation
  dialogs save with it too, and theirs are the user's changes.
- **A call's report is taken when the call ends.** What the user changes while a
  question waits for its answer now comes with the answer; before, it came with
  the next call or message.
- **Undo and redo do nothing while an approval is open:** the buttons, the keys
  and the mouse's buttons.
- **A project's own tool with a component** that saves another way has its
  change reported as the user's. The docs say how to save (`custom-tools.md`).

Each new test was seen failing: five unit and two E2E tests before the change,
the one for translations with the split taken out.

### Done from this list: the page's language made the history look rewritten (2026-12-22)

The place in the editor's history is an index and a signature of the entry there
(`app/helpers/historySignature.ts`). The signature had the mutation's label,
which Drupal translates: "Add Title" on the English page is "Add Titel" on the
German one. After a switch of the page's language, a click in the toolbar,

- every message sent after the page's first change lost "Retry" and "Edit";
- the model was told that the page was changed in a way the conversation doesn't
  show, though nothing was. A change that the user did make wasn't named.

The entry said "interface language". It's the language of the request to Drupal:
the page's, in the sandbox. `forceDefaultLanguage` doesn't change that (read in
the code, not tried): only the editor's own texts follow it.

- **The signature has the affected paragraph's UUID in place of the label.** It
  also tells two entries of one kind and second apart.
- **Conversations stored before** have the old signatures: once more the note,
  and no "Retry" on their messages.

Tests, seen failing first: `app/helpers/pageChanges.spec.ts` (two),
`features/agent/page-changes.test.ts` (the toolbar's switch to German).

### Done from this list: "Cancelled" was an assistant message (2026-12-22)

After a stop the panel added "Cancelled" as a message of the assistant: stored
in the interface's language of that moment, and followed by "How was this
response?", whose rating was then stored for that line.

- **It's a notice now** (`stopped`), "You stopped the response.", translated
  when it's shown.
- **It looks like a tool's row** at the response's end. Decided in the
  styleguide, against the yellow box (a warning about what the user did on
  purpose) and the rule (which marks that the messages above it can't be
  retried).
- **No feedback form after a stop,** as after the other notices. So a response
  that was stopped because it was bad can't be rated.
- **Stored conversations keep their "Cancelled"** message.

Test, seen failing first: `features/agent/stop.test.ts` ("is a line of the
panel, not a reply").

### Done from this list: a plan showed its steps' labels only (2026-12-22)

In the model test's case 4 the user approved a plan without seeing that a step
would rename a section: the title was in the step's description, which the
server kept for itself as the model's note.

- **The plan shows the descriptions.** All of them while it waits for its
  approval; while it runs, each opens on a click, all closed at first. Decided
  in the styleguide, which has the plan now ("Plan").
- **A description is written for the user:** `create_plan` and the system
  prompt's `workflow` section asked for "detailed instructions for yourself".
  They now ask for what changes and where, in the user's language, with new
  titles word for word and without UUIDs or tool names.
- **A long plan scrolls in itself** (from 60% of the window's height, 40% while
  it runs): the panel's footer sticks to the bottom, so the top of a taller plan
  couldn't be reached.
- **The Swiss spelling** ("ss" for "ß") in the plan's texts too.

Checked with the model (Claude Sonnet 5.5, 18 requests, about 22 cents): a plan
in English and one asked for in German on an English page. Both plans as asked,
the German one in German with the page's titles in English, no UUID and no tool.
The English plan was run: its three changes as described, "Opening hours" for
the renamed section as the plan had quoted it, no call that failed, every
verdict unchanged. So the model doesn't need notes of its own.

Tests, seen failing first: `Session/index.spec.ts` (what the client gets, and
the spelling), `features/agent/plan.test.ts` (in view, closed, opened).

### Done from this list: a text that vanished from the panel (2026-12-22)

The list said, from the code, that a text can vanish from the panel. Staged with
the mock, it did, and so did the opposite:

| Case                                                               | Panel | Log             |
| ------------------------------------------------------------------ | ----- | --------------- |
| A plan's step with three text-only responses, no tokens reported   | Three | One, Two, Three |
| The request fails while the model writes a call, and is sent again | twice | once            |

Both came from the panel inferring whether a response was complete: from
`usage`, which a provider may not send, and from `tool_start`, after which the
request can still fail. The second can happen with every provider.

- **The server says when it throws a response away** (`response_discarded`),
  before it sends the same request again: after a failure in transit, and when
  the provider refused the reasoning. The panel removes the texts of that
  response, also one from before a call.
- **`thinking` keeps the text** that it discarded before, and `usage` only
  counts tokens.
- Decided against a message at each response's end (the first proposal): one
  more message per response, it leaves the text that shows twice, and where it
  is missing a text is lost instead of shown twice.

Tests, seen failing first: `Session/index.spec.ts` (the messages' order, a
response that fails for good, refused reasoning),
`features/agent/response-text.test.ts` (both cases above). Its third test, a
request that fails after a text, passed before; it fails when the panel ignores
the message.

### Done from this list: a call for a tool that can't be called (2026-12-21)

The list said that a made-up tool name reaches the editor, "which answers with
its own error". It didn't answer: the editor threw `Unknown tool` before the
code that sends a result, and the server waits for a result without a timeout.
The agent then worked until the user stopped it (seen in an E2E probe). A tool
of the editor that the page hadn't named was sent to the editor too, which has
every tool and would have run it.

- **The server refuses the call** (`Session.uncallable`):
  `There is no tool "x".`, or `The tool "x" isn't available on this page.` for
  one of the editor's tools that the page didn't name. A tool that is gone keeps
  its own sentence.
- **The editor answers every call:** one it can't begin (no such tool, a label
  that throws) gets the error as its result.

Tests, each seen failing first: two in `Session/index.spec.ts` and
`features/agent/unknown-tool.test.ts` (the second of its tests renames a call on
its way to the editor, and failed with the server's check alone).

### Done from this list: a rewrite that is cut off (2026-12-21)

The field edit stream didn't read why its response ended. At the output limit it
closed the field it was writing as if it were finished: the approval offered
half a text as a proposal, the fields the response never got to were missing as
if they needed no change, and the model was told that the rewrite produced these
texts.

Decided: say so, rather than asking again for the rest by itself (requests the
model didn't decide on) or failing the whole rewrite (the finished fields
wasted).

- **The stream leaves the field open** and says `cutOff` in its `done`.
- **The editor offers the complete fields only.** The approval says how many it
  leaves out, and the page shows those as they were.
- **The model is told** which fields have no new text, and answers: it can ask
  again for them. A field that was asked for alone isn't asked for again.
- **A rewrite without a complete field fails.**

The stream's events moved into `server/helpers/fieldStream.ts`, which has a
spec; the route had none. Tests: that spec (two seen failing first),
`delegate_text_rewrite/unfinishedNotes.spec.ts`,
`features/agent/rewrite-unfinished.test.ts` (both tests seen failing without the
editor's part).

### Done from this list: a readability retry that lost a field's rewrite (2026-12-21)

A rewrite for readability asks again for the fields that are still hard to read,
and set them back to `pending` for it. A field that the retry's response left
out ("omit unchanged fields") stayed there: the approval didn't offer its first
rewrite either, and nobody was told. A retry that was cut off or failed reported
such a field as not rewritten, though the attempt before was complete. Seen in
`features/agent/rewrite-retry.test.ts`, all three.

Decided: the field keeps the text of the attempt before.

- **A field's state keeps its attempt** while a retry asks for a better one, and
  falls back to it when the retry has no new text for it: left out, cut off or
  failed. The approval offers it, and nothing says "not rewritten".
- **No retry asks for such a field again** (`settled`). Without that, a field
  that the model leaves out would be asked for in every retry: ten requests in
  place of two, seen with the rule taken out.

A mock script takes several `stream` entries: the requests of one rewrite get
them in their order. Tests: `app/helpers/mockScript.spec.ts`, and the spec above
(three cases, each seen failing first).

### Done from this list: a rewrite that ended with a line break (2026-12-21)

A field that was rewritten in full and followed by another one kept the line
break that separates the two in the stream: the editor took the field's value
from the last piece that was streamed, and only the parser trimmed it, for
itself. Seen in `features/agent/rewrite-unfinished.test.ts`: "Rewritten title"
was sent to Drupal with a line break at its end, and read back with it. The same
for a response that ends with a line break after its last field.

Decided: the server says what a field's text is, rather than the editor trimming
it too (the rule in two places).

- **The parser ends a fully written field with its whole text** (`field_end`'s
  `value`), without that line break. A patched field ends without one: its
  operations were trimmed already.
- **The stream passes it on, and the editor keeps it** in place of the last
  delta.

Tests, seen failing first: `FieldStreamParser/index.spec.ts` (two new, one
changed), `server/helpers/fieldStream.spec.ts`, and the exact value that
`features/agent/rewrite-unfinished.test.ts` expects in the mutation.

### Done from this list: a rewrite whose request fails (2026-12-21)

After an `error` event of the provider, the stream still closed the field that
was being written and sent `done`, and the editor took the request for a
success: the approval opened with that field's half text as a proposal, in place
of the error. A stream that threw sent nothing, and the editor showed an error
without any of the fields that were complete. A stream that just ended (a proxy
that closes it) counted as complete.

Decided: like a cut-off.

- **The stream leaves the field open** and ends with `error` in place of `done`,
  whether the provider reports the error or its stream throws.
- **For the editor, a response without its end has failed:** an `error` event, a
  stream that ends without `done`, a connection that breaks. The complete fields
  are offered, the approval says how many aren't and that the request failed,
  and the model is told which, with the error's message.
- **No further request after one that failed** (the readability retries).
- **A rewrite whose complete fields have no change** reports that, with the
  fields that have no new text, in place of "no complete text". Found by the
  spec (a title that an earlier test had stored); it held for a cut-off too.

A mock script's `stream` and `agent` entries take `error`. Tests:
`server/helpers/fieldStream.spec.ts` and `providers/mock.spec.ts` (three seen
failing first), `unfinishedNotes.spec.ts`,
`features/agent/rewrite-unfinished.test.ts` (four cases seen failing against the
editor's code before the change, one more before its fix).

### Done from this list: what the user sees of a turn's end (2026-12-21)

A turn that the server ended, and a reply that the output limit cut off, left
the user with an assistant that just stopped. Anthropic's docs, on a truncated
response: "append a notice so the reader knows the output is incomplete."

- **`done` says how the turn ended** (`ended`), and the panel adds a line after
  the reply. Not an error row: its retry would run the same turn again. Not a
  toast: after a reload the conversation would show an assistant that stopped
  for no reason.
- **The line is a notice**, an item of the panel's own, as the lines of a
  summarised conversation and of a lost connection now are (they were rows of a
  server tool, inside the assistant's bubble, and easy to miss).
- **Two looks,** picked from three candidates in the styleguide: the summary's
  marker is a rule across the conversation with its text centred below (as chat
  apps show system messages), what interrupted the user's task is a yellow box
  in the shape of the error row.
- **The styleguide has the conversation** ("Conversation", mock items for every
  kind of item), so that a look can be tried without staging a conversation.

Tests: `Session/index.spec.ts` (three seen failing first, one that pins a
cut-off text the agent went on after), `providers/mock.spec.ts` (a script's
`cutOff`), `features/agent/turn-end.test.ts` (the three lines and their storage;
all four tests seen failing without the editor's part).

### Done from this list: a turn that gets nowhere (2026-12-21)

Seen in unit probes, twelve responses each: cut off inside a tool call, a call
with a malformed input, and the same call again (from the third on it got "stop
repeating"). Twelve requests each time: only the user's stop ended such a turn.
Anthropic's docs: "limit how many retries your loop allows."

Measured before the numbers were picked, in the 18 transcripts of the model test
(37 turns, 161 responses, Claude Sonnet 5.5): 4 responses per turn in the middle
and 11 at most; one response in a row at most whose calls all failed; none cut
off, the longest 5,561 output tokens.

- **Two responses in a row that are cut off inside a call end the turn.** The
  first gets its note and another try, as before.
- **Five responses in a row without a call that succeeded end the turn.** Only a
  result that isn't an error counts as progress.
- **The model is told** with a note, as after a stop.

Tests in `Session/index.spec.ts` ("a turn that gets nowhere"): five seen failing
first, two that pin what goes on (a response between two cut-off ones, a count
that starts again after a success).

### Done from this list: the output limit (2026-12-21)

A response could have 16,384 output tokens, the model's thinking included, since
`4eefe3605`; no reason for the number is recorded. A composition's source may be
128 KB (roughly 35,000 to 45,000 tokens, estimated from its size), so a large
one couldn't be written in one call. Anthropic's docs: a cut-off tool call needs
"a higher `max_tokens` value", a higher value "has no rate limit downside", and
every current Claude model allows 64,000 or 128,000.

- **64,000 for Claude models from 4.5 on** (`outputTokens` in the provider's
  capabilities, read from the model's name), **16,384 for any other model**: a
  limit above a model's own fails the request, and nothing is known about those.
- **`maxOutputTokens` on a model** in the module's config sets it, higher or
  lower.
- The conversation's requests, its summary and the field edit streams use it
  (`outputLimit` in `server/helpers/models.ts`).
- Not 128,000: nothing the agent writes needs it, and the limit is what one
  response that runs away costs (64,000 tokens: $0.64 on Sonnet 5.5, $1.28 on
  Opus 5.5).

Tests, seen failing first: the provider's table, the helper, and in
`Session/index.spec.ts` the loop's requests, the note's number and the summary's
request. The stream route's use of the helper has no test of its own.

### Done from this list: the conversation's lifecycle (2026-12-21)

The plan and how it was built: [lifecycle.md](lifecycle.md). In short:

- **A session on the server is one conversation.** A new conversation and a
  restored one each get a session of their own; the one that ends sends nothing
  more. "New conversation" works while a response runs.
- **The panel shows a stored conversation when the server has it.** A refusal
  leaves both sides where they were and tells the user. Only a conversation that
  can never be read again is deleted.
- **A failed save** tells the user.
- **After a closed connection** the conversation comes back as it was last
  stored, with a line that says so and the lost message in the input; one that
  can't be brought back is replaced by a new conversation, with a message.

Open from it:

- **`STATE_VERSION` at the release.** The stored state's format still changes
  without a new version. From the release on, every change raises it, and a spec
  pins the schema to the version: neither is there yet. Until then a state of
  the same version that doesn't fit the schema is deleted, also when a newer
  build wrote it and the server was rolled back.
- **What the plan left out** (its "Not in this plan"): a turn that a closed
  connection cut off isn't recovered; a conversation that can't be continued
  isn't shown read-only; two tabs on one conversation (the last save wins); an
  `unauthorized` error per attempt while a reconnect can't authenticate; a
  conversation deleted in the conversations admin while a panel shows it; a
  stored message that fails its schema gets a new id and would count as lost.
- **A message lies over the panel's buttons** for the six seconds it's shown
  (the editor's toasts are at the window's bottom). Seen in an E2E spec, which
  dismisses it first.

### Not checked

- **The lifecycle's parts that only a unit spec covers,** since the mock
  provider streams a response at once and keeps no state: a new conversation
  while a text is written, while a summary is written and while a tool of a
  prompt runs; a stop and then a new conversation while a tool still runs; a
  late result of an earlier response's call. Also the idle prune after five
  minutes (for the editor it's a closed connection, which the E2E specs cover).
- **The reasons `newer`, `busy` and `unreadable` in the E2E specs** are the
  server's `signature` refusal with its reason changed on the way to the page:
  the browser can't sign a state. That the server gives each reason is in the
  unit specs.
- **Without any test:** the routing's usage after a new conversation (the mock's
  routing reports none). Nothing of the lifecycle was tried by hand in a
  browser.
- **Stated from Anthropic's docs, not seen here:** that Sonnet 5.5 and Opus 5.5
  refuse a forced tool call, which is why routing needs a `routing: true` model
  ("Small fixes on the way").
- **Stated from nuxt-security's docs, not from its code:** the 2 MB default for
  a request's body, behind the 413 of a long conversation's save (P2a).
- **Whole conversations with the real model:** by decision ("How we check",
  point 4). The cases to run by hand, and their results, are in `model-test.md`.
  In use, the guard's verdicts in the transcript and the cache's share in the
  usage panel show whether the history stays unchanged.
- **Thinking (P6):** OpenAI's path (no key here), a response with an empty text
  block before a thinking block, and `redacted_thinking` blocks.
- **`retry_tool_call` as built (P7)** was sent to the model once, with a refusal
  asked for on purpose (`model-test.md`, case 6b): the model named the handle
  and sent the one text. Check 2 tested its wording (5 of 5). Not seen: `edits`
  inside a string, and a refusal the model didn't expect.
- **What `retry_tool_call` doesn't do:** a property name with a "." has no path
  (its parent is replaced as a whole), and no handle is given for a server
  tool's refusal, for a call the user stopped or for one the mode refuses.

The last three are in `unchanged-history.md` too, in the "As built" lists of
their phases.
