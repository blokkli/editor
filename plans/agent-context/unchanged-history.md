# The agent's context: an unchanged history

Rows 2 to 5 of `README.md` (the tracker) as one design, decided with the user on
2026-12-18. Order of this file: why, what was decided, the design, the phases,
the files, how it's checked, what the validation found, then the research the
design rests on. All phases are built: the tracker's rows say what each one
built, and a section's "As built" list where the code differs from the plan or
goes further. "Context" and "Today's code" describe the code before it.

## Context

The agent (`src/modules/agent/`) builds the model's view of the conversation
anew for every request. Three things differ between two requests of one turn:

- **The messages.** `ConversationHistory.projectForLlm()` shrinks old tool
  results to summaries, empties old tool inputs (`{ "_pruned": true }`) and
  replaces the result of a `volatile` read by `{ "stale": true }` after any
  write.
- **The system prompt.** Three sections change: the list of tools not loaded yet
  (about 11,000 characters), the loaded skills, the plan's progress.
- **The tools.** `load_tools` and skills add tools to the request's list.

Two symptoms, one cause: the model can't rely on what it sees of its own past.

- **Behaviour** (the compositions trial, F36): after a write, the model's reads
  were `stale` in the same turn. In 6 of 9 conversations it read everything
  again; in 3 it deleted blocks because it believed it had never read the
  content.
- **Cost:** Anthropic's cache "follows the hierarchy: `tools` → `system` →
  `messages`. Changes at each level invalidate that level and all subsequent
  levels." Each of the three changes above resets it.

Decided so far (`plans/agent-context/README.md`, rows 0 to 1d): edits show what
they changed, `get_composition` is read once, `update_composition` checks the
version it was written from, strict tool use is dropped.

What this plan is for: rows 2 to 5 of that tracker (the history, the ceiling, a
refused write that is kept, thinking blocks), as one design instead of four
patches. The user's brief (2026-12-18): plan it properly, from researched best
practice; everything may change; a proper implementation, with a refactor where
it needs one, over patches.

## Decided with the user (2026-12-18)

- **Scope:** all four open rows in one design: the unchanged history (2), the
  ceiling (3), a refused write that is kept (4), thinking blocks sent back (5).
- **Providers:** Claude 5.5 models first. The OpenAI provider and older Claude
  models get a simpler form that works, not an equal one. A beta only where a
  fallback exists.
- **Refactor:** along this design's seams. New units for the history, for
  building a request and for what a provider can do. Tool dispatch, the plan's
  flow and the WebSocket protocol change only where the design touches them.
- **Stored:** the whole conversation, as sent, through today's adapter method
  and Drupal field. A restore continues where the conversation stopped.
- **A refused write:** one general retry tool for every tool, checked with the
  real model before it's built. If the model doesn't use it well: drafts for
  compositions, planned then.
- **Paid checks:** single requests to the real model without asking each time,
  up to $3 in all, each reported with its cost. No whole conversations.

## The design

### The rule

A conversation has a **head** (the system prompt and the tools) and a **log**
(the messages). The head is built once. The log only grows. A request sends both
as they are.

Everything else in this design is where the things go that are rewritten today.

| Today                                                             | In this design                                                                                                                           |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Old results shrunk by age (8 turns) and size (50,000 tokens)      | Not shrunk. A result is capped once, when it's recorded. A conversation over the ceiling is cut once (below).                            |
| A `volatile` read becomes `stale` after any write                 | Gone. The model knows its own writes (row 1a), the user's changes come as a note, and a write built on a read checks that read (row 1c). |
| Old tool inputs emptied (`_pruned`)                               | Gone.                                                                                                                                    |
| The assistant's text is stored with "ß" replaced by "ss"          | Stored as received. Only the copy streamed to the user is replaced.                                                                      |
| The system prompt lists the tools not loaded yet                  | A fixed list of every tool that can be loaded.                                                                                           |
| The system prompt marks the loaded skills                         | A fixed list. What is loaded is read from the log.                                                                                       |
| The system prompt has the plan's progress                         | The results of `create_plan` and `complete_plan_step` say what's next. The UI shows the list.                                            |
| The system prompt has title, status, language, mode               | The editor-context note of the user's message.                                                                                           |
| `load_tools` and skills add tools to the request                  | Every tool is declared from the first request, the loadable ones deferred. A load's result refers to them.                               |
| The tools are filtered by edit mode and the plan's step           | Always declared. A call that isn't allowed now is refused with the reason (the mode's check exists).                                     |
| `create_plan`'s result is replaced after the approval             | Recorded once, when the user has answered.                                                                                               |
| A user message is removed after a stream error a retry didn't fix | It stays. A retry replaces it, so it's never there twice.                                                                                |
| A cancelled round is thrown away                                  | What completed is recorded, and a note says that the user stopped the response.                                                          |
| Stored: 7 turns, results as summaries                             | Stored: the log.                                                                                                                         |
| Thinking blocks dropped                                           | Kept and sent back.                                                                                                                      |

### The units

Paths under `src/modules/agent/runtime/`.

1. **`ConversationLog`** (`server/classes/ConversationLog/`) replaces
   `ConversationHistory` and the classes of `ConversationMessage`.
   - An entry is a user message (`prompt`), a response of the model (`response`)
     or the results of a response's calls (`results`). It has an id, says
     whether the harness wrote it, and holds its blocks exactly as sent or
     received: the assistant's with their thinking blocks, a tool call's input
     as the model wrote it.
   - It can `append`, `truncateFrom(entryId)` (retry or edit of a user message:
     the entry and the end go, which the docs allow) and `cut(summary)` (the
     ceiling: the log starts again from the summary). Nothing else replaces,
     removes or merges an entry. An id is never used twice.
   - `messages(capabilities)` is a pure function of the entries: two user
     entries in a row as one message, the notes placed by the rules below,
     thinking blocks before `thinkingFrom` left out (in the code:
     `reasoningFrom`, see "Thinking").
   - Read from the log, not kept beside it: the loaded skills and tools, the
     refused calls, the last request's size.
2. **Blocks as received.** The provider hands each block over when it's complete
   (`content_block_stop`, the `block` stream event); `StreamAccumulator` is
   gone. `transformText` ("ß" to "ss") applies to the copy streamed to the
   client only. A tool call whose input isn't a JSON object is still recorded
   with `{}` and an error result, as today, and logged: it can't be sent back as
   written.
3. **The head** (`server/helpers/requestHead.ts`, `buildHead()`): the system
   prompt's blocks, the tool definitions sorted by name, and a hash of both with
   the model's name. Built at a conversation's first request and after a
   restore, then kept.
4. **A round** (`server/classes/Round/`): one response of the model with its
   tool calls and their results. It's appended to the log in one step: at the
   end, on a cancel, and when `create_plan` is among the calls. Today three
   places in `runAgentLoop` do this, each differently.
5. **The prefix guard** (`server/helpers/prefixGuard.ts`): compares every
   request with the one before. The head must be equal and the messages must
   begin with the earlier ones, unless the log says why not (a truncation, a
   cut, a restore). It throws where `enableMock` is on (the dev server and the
   E2E build, so also on GitHub) and logs elsewhere. Its verdict per request is
   part of the transcript (`get_transcript`).
6. **What a provider can do** (`server/providers/types.ts`):
   `capabilities(model)` returns `deferredTools`, `systemMessages` and
   `thinking`. New in the provider-neutral types: a tool definition's
   `deferred`, a `tool_reference` inside a tool result, a `note` block, a
   message with the role `system`, and a `reasoning` block that carries the
   provider's own block as received.
7. **`Session`** keeps the loop, the tool dispatch and the plan's flow. It loses
   the per-request building, `volatileLookup`, `activatedLazyTools` and the
   three commit paths.

### Notes, and other text the harness writes

Two kinds, because the API treats them differently.

- **A note** is a fact the harness observed: the editor context, the selection,
  the user's changes, "the user stopped your last response", "your last response
  was cut off". A `note` block in a user entry, stored with it, never changed,
  worded as a fact and not as a command.
- **A prompt of the harness** stands where the user's words would: "continue
  with the plan", "continue" after a cut, the summary after a cut. Always text
  of a user message. The summary holds text from tool results, which the docs
  keep out of system messages.

Where a note is sent:

- **On a model that takes system messages** (the 5.5 models): the notes of a
  user message in one `role: "system"` message right after it. The API takes one
  only after a user message and before an assistant message or the end, so
  `messages()` puts the notes of merged user entries after the merged message.
- **Elsewhere:** a text block of its own in the user message, after the tool
  results and before the user's words.
- Never inside a tool result, never in the block with the user's words.
- **A note with text from the page** (the title) is marked `data` and always
  sent as text of the user message, on every model. The docs: "Do not place text
  from outside the conversation, such as raw tool output, retrieved documents,
  or web content, directly in a system message". Added while building P3: a
  page's title is such text, and whoever may rename a page would otherwise write
  into a message of the system.
- **A user message that has only notes** (after a cut-off response) keeps them
  as text: a message can't be empty.
- **Checked (check 3):** Sonnet 5.5 "can treat a system message placed right
  after a tool result as untrusted text and ignore it". It didn't: in 12 of 12
  requests it acted on the note, as a system message and as a text block, after
  a prompt and after tool results. So the docs' place stands.

`pageStateNotes` (`server/helpers/pageStateNote.ts`) has a full form (mode,
language, status, and the title as a `data` note) for a conversation's first
message, after a restore and after a cut, and a form with what changed.

**Where the notes are recorded** (as built in P3):

- **The editor's state:** an entry of its own before the user's message, like
  the note on the page's changes. It stays when the message is retried or
  edited: the model was told once.
- **The selection:** a note in the user's message, before their words. A retry
  sends its own.

### The user's changes

- **The client reports them** with `start` and with every `tool_result`:
  `pageChanges`, what changed on the page since its last report other than
  through the agent's own calls: what was done (`made`) and what was undone
  (`undone`), per change the history's label, its plugin and its paragraph where
  the history knows one (`MutationItem.plugin.label`, `.pluginId`,
  `.affectedItemUuid`). 20 of each at most, the rest counted. A change of one
  paragraph is named once.
- **The tracker** (`app/helpers/pageChanges.ts`) keeps the place of the last
  report: an index and a signature of the editor's history
  (`app/helpers/historySignature.ts`). Entries after it are changes; a history
  that is behind it has undone some. If the entry of the last report is gone
  (undone and replaced, or everything published or discarded), the report says
  only that (`rewritten`).
- **The agent's own entries:** the report is read before a tool call and goes
  with its result. After a call that isn't a query, the tracker moves to where
  the history is then, so the call's own entries are never reported. That covers
  the tools that apply their mutation in a component of their own, and a call
  that makes several entries. A query changes nothing: what changes while one
  runs (a question waits for its answer) is the user's.
- **The server writes the note** (`server/helpers/pageChangesNote.ts`, the
  wording that check 3 tested): which paragraphs changed, or that a paragraph
  isn't known, and that what was read of them before is outdated. Nothing in an
  earlier result changes. With a `start`, the note is an entry of its own before
  the user's message, so it stays when that message is replaced. The reports of
  a response's tool results become one note after the results.
- **The place is stored** with the conversation (`pageCursor` in `clientState`).
  After a restore, and after a message was replaced without the page going back
  to it, what changed since isn't known to be the user's (`by: 'unknown'`): "The
  page has changes that this conversation doesn't show". That also covers a
  reload in the middle of a turn, whose own writes are on the page but not in
  the log.
- **A user message's place** in the history is the place of the report that came
  with it, so a retry that takes the page back reports nothing.
- **A guard at the write** stays the tool's own business: `update_composition`
  has one (row 1c). Guards for other tools aren't in this plan.
- **Known limits:** a change the user makes while a tool call of the agent
  writes counts as the call's own. The signature has the history's label, which
  is translated: after a change of the interface language, a stored place isn't
  found, and the report says `rewritten`.

### The tools

- **Declared once:** every tool the client reported, sorted by name, the `lazy`
  ones with `defer_loading: true`. Not deferred: the server tools and the four
  tools that aren't lazy today. A tool limited to some edit modes says so at the
  end of its description.
- **Loading:** the result of `load_tools` and of `load_skills` holds
  `tool_reference` blocks and nothing else: the API refuses text beside them
  (check 1). The skill's text follows in a block of its own in the same user
  message, as today's skill block does. The API expands the references; no beta,
  and no tool search tool in the request. A skill that is loaded already answers
  "already loaded".
- **A deferred tool that was never loaded can still be called:** the model knows
  its name from the system prompt and guesses the input (check 1). Such a call
  runs when its input is valid. When it isn't, the refusal says to load the tool
  first.
- **Their own schemas are fixed too:** `load_skills`' list of names and
  `load_tools`' description name everything, whatever the mode.
- **Loaded for the model** (the routing's picks, `autoLoadTools`,
  `autoLoadSkills`): an exchange after the user's message, the harness's own
  `load_skills` or `load_tools` call with its result. The docs allow it ("append
  the tool call and its result yourself"). Its ids, and those of the pre-seeded
  and auto-executed calls, are unique in the conversation.
- **Mode and plan:** no tool leaves the list. `create_plan` while a plan runs
  and `complete_plan_step` without an open step are refused with the reason.
- **Without deferral** (the OpenAI provider): every tool is declared in full,
  `load_tools` isn't declared, `load_skills` returns the text.
- `defineBlokkliAgentTool` loses `volatile` and `prunedSummary` (52 tool files,
  and `build/AgentToolStripPlugin.ts`). `lazy` and `modes` keep their meaning.

### The system prompt and the skills

- **Rendered once** per conversation. Skills are resolved once too (today: with
  every `start`).
- **Their definitions can't read what changes.** The context of
  `defineBlokkliAgentSystemPrompt` loses `activePlan`, `loadedSkills` and
  `lazyTools` (it gets all tools and all skills). The page context there, and in
  `defineBlokkliAgentSkill`'s `getContents`, loses title, status, language and
  edit mode. `modes` goes from system prompts. `cacheGroup` is `static` or
  `per-page`. So the types enforce the rule, for projects' own definitions too.
- **Sections that change:** `page-context` (the changing values leave), a fixed
  section on what each edit mode allows, `fragments` (in every mode),
  `available-skills`, `available-tools`, `plan-mode` (how plans work, no
  progress).
- **Cache markers:** the end of the static sections, the end of the system
  prompt, the last message. The marker on the last tool goes (a deferred tool
  can't carry one, and the system prompt's covers the tools).
- **A fixed order of what it's written from** (found by the E2E specs in P3):
  the backend lists the paragraph types in another order for another session of
  the same page, so two conversations on one page had different system prompts.
  The head sorts them by id, and the client's tools by name.

### Thinking (row 5)

- Sonnet 5.5 thinks today (leaving `thinking` out means adaptive), and the
  provider drops its blocks. New: the Anthropic provider keeps the `thinking`
  and `redacted_thinking` blocks as received and sends them back in place.
- **The loop asks for it** where `capabilities(model).thinking` says so. Routing
  and the field edit stream use the same provider and stay as they are: older
  models refuse `adaptive`.
- The blocks stay valid while the head and the earlier messages are unchanged,
  which is this design.
- **When the head changed** (a restore after a deploy, another model, a changed
  tool list): `thinkingFrom` moves to the end of the log, so every earlier
  thinking block is left out from then on. The docs allow leaving out "the
  oldest blocks, the newest, or all of them". The value is stored.
- **A failed check is made visible where we test.** In production it "might get
  a 400 error or no error". So the dev server and the paid check send
  `prefix_mismatch_behavior: "error"` (a beta header), as the docs advise for
  testing. Production sends neither; a 400 there moves `thinkingFrom`, retries
  once and logs an error.
- Showing the thinking to the user isn't in this plan.

As built (phase 6):

- **One block type for every provider:**
  `{ type: 'reasoning', provider, block }`, where `block` is the provider's own
  block as received and `provider` its name. A provider sends back only its own,
  in place. OpenAI's reasoning items are kept the same way (before, they were
  rebuilt from an id, a summary and the encrypted content). That path wasn't
  checked against OpenAI's API: there is no key for it here.
- **`reasoningFrom`** is the plan's `thinkingFrom`, on the log: the number of
  the first entry whose reasoning is sent. `log.forgetReasoning()` moves it
  behind the last entry; the entries keep their blocks, `log.sentBlocks(entry)`
  is what a request and the transcript show. By the entries' numbers and not
  their place, so it holds across a retry and a cut. Stored with the state.
- **The capability `thinking`** means: the model thinks adaptively when asked,
  and binds what it thinks to the request (Opus, Sonnet and Haiku from 5.5,
  Fable and Mythos from 5.1). The loop and the request for a summary send the
  same `thinking` option, since another setting misses the cache.
- **`strict`** (`prefix_mismatch_behavior: "error"`, the beta
  `thinking-binding-controls-2026-08-01`) is on where `enableMock` is: the same
  switch as the prefix guard's. The beta goes out as an `anthropic-beta` header
  on the SDK's ordinary stream; the API takes it (check 7).
- **Reasoning that nothing follows** (the response was stopped or cut off after
  it) isn't recorded (`Round`): the newest thinking may be left out, and a
  response of nothing else has nothing to send back. A thinking block without a
  signature is never handed over.
- **A refusal** is a `RefusedReasoningError`, which the Anthropic provider makes
  of three errors of the API: the block "is bound to a different conversation",
  its signature is invalid, or it "cannot be modified". For all three, the
  request is valid without the thinking. The session forgets the reasoning so
  far (all of it: the docs say to remove every thinking block from a history
  that holds system messages), tells the guard (`stripped`, a baseline of its
  own: the request is compared without the reasoning) and logs an error. Where
  `enableMock` is off, the request goes out once more; where it's on, the error
  is shown, and the retry of the message works. The request for a summary does
  the same.
- **The transcript panel** shows a reasoning block as "Reasoning (provider)",
  with its summary where the provider returned one.
- **Open:** a response with an empty text block before a thinking block. The API
  refuses an empty text block in a request (`minLength: 1`), so it's left out,
  and the docs don't say whether that fails the check of the thinking after it.
  None of 16 responses in check 7 had one. If it happens: a refusal as above.

### The ceiling (row 3)

- **One number:** `contextCeiling`, a module option, 150,000 tokens by default
  (the API's own default; a lower trigger "loses more"). Compared with what the
  last request really took (`input + cache read + cache write` of its usage),
  not with an estimate.
- **The cut,** before a request whose predecessor was over it, never inside a
  tool round: before the user's next message is recorded, or between two
  requests of a turn.
  1. One request with the same head and messages and a last user message that
     asks for a summary to continue from. It reads the cache. `tool_choice`
     stays as it is (a change would miss the messages' cache); the text says not
     to call tools. The guard compares it, but it isn't the request before the
     next: its question is never recorded.
  2. `log.cut(summary)`. The log now starts with a user message: the summary,
     the plan and its progress (written by the harness from the plan's state),
     in the middle of a turn the user's last message as they wrote it, the
     editor context in full, and after it the load exchange for the skills and
     tools that were loaded. Then the prompt, or "continue" (with a running
     plan: its continuation, which names the step).
- **Only a conversation that has grown.** It is cut when its last request took
  more than the ceiling and more than twice its first request (the first after a
  cut). One that begins near or over the ceiling (a long system prompt, a pasted
  document, a ceiling set too low) would otherwise ask for a summary with every
  request and gain nothing. Both sizes are read from the log (`contextTokens` on
  a response's entry), so they hold after a restore.
- **When the summary goes wrong:** tool calls in it are ignored. One that stops
  at the output limit is used as it is. A failed or cancelled one leaves the log
  uncut and shows the error; the next request tries again. The user's message is
  recorded all the same, so that its retry can name it. Its usage counts into
  the turn's.
- **What was before the cut isn't stored.** The user still sees it (the client
  keeps its own list of the conversation, with a line where the summary is), and
  retry or edit isn't offered for a message from before the cut: the server has
  no entry to replace, and the page can't go back behind what the summary tells.
  The retry of an error sends such a message once more, as a new one.
- **The mock's turn** goes on across a cut: the log counts the responses from
  before it (`turnsBefore`, stored).
- The system prompt says once that long conversations are summarised.
- **A result's cap:** `MAX_RESULT_CHARS` (100,000, about the 25,000 tokens
  Claude Code uses), applied when the result is recorded, with a marker that
  says how much is missing and to read the part that's needed with a narrower
  call. A backstop: `get_page_text` already stops at 50,000 characters.
- The API's own compaction (two betas) isn't used: our cut has to exist as the
  fallback anyway, and two paths for a rare event aren't worth it.

### A refused write (row 4)

- **`retry_tool_call`**, a server tool that is always declared:
  `{ call, set?, edits? }`. `call` names a refused call. `set` replaces
  properties of its input by path. `edits` replaces text inside a string
  property: each has the property's `path`, `old_string`, `new_string` and
  `replace_all`, by `edit_composition`'s rules.
- **The refusal names the handle.** A call refused for its shape
  (`Invalid input:`) or by the tool (`{ error }`), with an input over 2,000
  characters, gets one more line: how to fix it without sending it again, and
  its handle (`r1`, `r2`, …).
- **The server** takes the refused input from the log, applies the changes and
  runs the original tool as if the model had called it: validation, approval,
  the mode's check. The result is the retry's result; the UI shows the original
  tool. The input a retry resulted in is kept beside its entry (not sent), for a
  retry of a retry. A call from before a cut can't be retried.
- **Reuse:** `applyEdits` and `describeFailures` move from
  `src/modules/composition/runtime/agent/edits.ts` to `shared/textEdits.ts` of
  the agent module, the hints of `describeFailures` as a parameter (today they
  name `get_composition`). The composition tools import them from there.
- **Check 2 passed** (5 of 5 on the model's own drafts), so this is built. What
  it doesn't do, and needn't: when the model finds the whole draft wrong, it
  writes it anew.

As built (phase 7):

- **The tool** is `server/server-tools/retry_tool_call/`: `index.ts` (the
  definition, in the words of check 2), `changes.ts` (`changedInput`: `set`,
  then `edits`, on a copy, all or nothing) and `offer.ts` (the 2,000 characters
  and the error's line).
- **It answers with a call, not a result.** A server tool's handler may return
  `{ call }` instead of `{ result }` (`ServerToolAnswer`); the loop then makes
  that call with every check that a call of the model gets. So the retry has no
  path of its own through the mode's check, the shape's check, the approval and
  the editor.
- **What is kept of a refusal** is on its result's block:
  `refused: { handle, call? }`, never sent (the providers build what they send
  from the block's other fields). `call` is only there when a retry made the
  call: the conversation then has the retry's changes, not the input.
  `log.refusedCall(handle)` reads either.
- **Handles are counted, not stored:** the next one is the number of refusals in
  the log and in the response so far, plus one. A retried user message removes
  its refusals, and their handles with them: the conversation as the model sees
  it never had them, and a pasted transcript replays with the same handles.
  `refusedBefore` (stored) counts those from before a summary, so that a handle
  the summary may mention can't name a later call.
- **A path** is property names joined by ".", an item of a list by its number
  (one past the end adds an item). `set` adds the objects on the way. A name
  with a "." has no path: its parent is replaced as a whole. `__proto__`,
  `prototype` and `constructor` are refused as names.
- **`edits`** of one property apply together, through `applyEdits`; an error
  numbers them as the call has them. `describeFailures` takes the tool's hints:
  the composition's name `get_composition` (`EDIT_HINTS` in its `edits.ts`,
  which keeps `changedParts`), the retry's the refused call.
- **A retry without changes** runs the call as it was. The plan said nothing of
  it; it's for a refusal that wasn't about the input (a tool that isn't loaded
  yet, a failure of the backend). The loop's check for three identical calls in
  a row covers a model that repeats it.
- **No handle:** for a call that the user stopped, for a call the mode refuses
  (no change of the input helps), for a server tool's own refusals, and for a
  call of a tool that the page no longer has.
- **`isRecord`** is one function now (`shared/isRecord.ts`); the tool result and
  the providers' `toolUse.ts` had a copy each.
- **Not checked with the model again.** The built definition differs from the
  checked one in what a schema says without meaning it: `set` has no
  `additionalProperties: {}` (the server strips it from every tool).

### Cancel, failures, and the bugs on the way

- **Cancel:** every `tool_call` the client got still gets its `tool_result`: a
  tool that runs ends and returns its result, a tool that waits for the user
  returns that the user stopped, a call that crossed the stop isn't run and says
  so. (First planned: the `cancel` carries the outcomes. A tool that still runs
  has none yet, so the calls report as they always do.) The server ends the
  request to the model, records the round with the text shown so far, and sends
  `done` then; the client is busy until it comes. A call the editor never
  answers is given up after 30 seconds. An unfinished tool call and an unsigned
  thinking block were never received, so they aren't recorded.
- **Notes** (`server/helpers/notes.ts`): a `note` block in an entry of its own
  (a harness prompt), appended where the fact was observed: the user stopped the
  response, the response was cut off, the response failed. It's sent with the
  message that follows it. Until phase 3 it's sent as text in brackets.
- **A response cut off at the output limit:** the complete blocks are recorded,
  the unfinished call isn't, and the note names it. The model goes on after a
  cut-off call, and not after cut-off text.
- **A request that fails for good:** the user's message stays. What the response
  did before it failed is recorded with a note. The error's retry retries the
  user's last message.
- **Retry and edit** name the message by the id the server recorded it under:
  the server sends `prompt_recorded` after a `start`, the client stores the id
  on its item, and a `start` with `replaces` removes that message and what
  followed it. Client and server no longer count (bug 3), and a message is never
  there twice (bug 1). A message that never reached the server (stopped while
  the routing picked its tools) has no id: its retry replaces nothing.
- **`create_plan` beside other calls:** its result is one of the round's (bug
  2). A plan that waits for its answer when the user stops gets "stopped" as its
  result.
- **Unique ids** for the harness's own calls (bug 4). **The docs** (bug 5).
- **For phase 3:** a user message that has only notes (after a cut-off call)
  can't have them in a system message after it; they stay its text.
- **For phase 2d:** a retry restores the page's history only when its point can
  still be reached. Otherwise the removed turn's changes are on the page without
  a record: they count as changes to report.

### Storing and restoring

- **One signed string.** The server serialises the state
  (`{ version, entries, lastId, turnsBefore, reasoningFrom, headHash }`),
  compresses it (deflate, base64: a state is JSON inside the JSON of a WebSocket
  message and of the save's request, and every quote of a tool result would be
  escaped at each level), signs the whole string
  (`server/helpers/storedState.ts`; the HMAC covered two fields before) and
  sends the string with its signature. The client stores both unparsed, in the
  adapter's `serverState` and `hash`, and returns them on restore.
  `activatedLazyTools` goes (phase 3: until then it's in the state). The plan is
  stored (today it's lost).
- **The plan is in the log, not beside it** (as built, phase 5): an entry has
  the plan as it was after it (`LogEntry.plan`), where a response's calls
  changed it, and the entry of a summary has the plan that ran. `log.plan` reads
  the last one. A field beside the entries would restore the plan, but not give
  it back when a retry or an edit removes the messages that began it or
  completed its steps: until now the plan stayed what the removed messages had
  made it, and a model that began the plan again was refused. The session keeps
  a working copy for the plan's tools and reads it from the log after a restore
  and a truncation; the client gets a `plan_update` then.
- **Saved** when it is today (`sendConversationState`, at a turn's end), through
  `agentConversations.upsert`.
- **Restored:** the log as stored, checked with Zod; the head built anew, with
  the conversation's next message. The same hash: nothing else happens. Another
  hash: the request log says so (the baseline `rebuilt`), and the reasoning so
  far is forgotten (`reasoningFrom` moves).
- **A tool that is gone:** a tool the log names (in a call or in a reference)
  that the page no longer has is declared as a stub (deferred, "no longer
  available"), so that its references still resolve: the API answers a reference
  to an undeclared tool with a 400 ("Tool reference … not found in available
  tools"). A call to it is refused. As built: the stubs are computed from the
  log whenever the head is built, whatever the hash, and are part of it, so a
  conversation that is restored twice on the same page has the same head the
  second time. Only where the provider defers tools: elsewhere no result refers
  to a tool, and a stub would be declared in full.
- **Conversations stored before this:** refused like an invalid state today, and
  the client starts a new one. No migration (a POC).
  `app/helpers/parseConversationData.ts` (the admin's view) reads the new state.

### The mock provider and the transcript

- **The mock's turn** is the number of responses the model has given in the
  conversation: the log's `turnCount`, its response entries that the harness
  didn't write (a cut adds those it removed, and stores that number). Before,
  the mock counted the assistant messages of the request, which a
  harness-written exchange or a cut would shift.
- **New in a script:** `usage` on an agent entry (so that the ceiling can be
  reached), a `summary` entry (the cut's reply), a `ceiling` entry (the ceiling
  for this conversation, only with `enableMock`). The mock claims the 5.5
  models' capabilities, so that the E2E specs run the main path; unit specs
  cover the fallback forms.
- **The transcript** shows what was sent: `seen` only, `full` and "Original
  (before pruning)" go. A harness-written entry is marked, in the copied
  conversation JSON too, and the mock skips marked agent entries: a pasted
  conversation still replays.

### What it costs

- **Warm** (the next request within 5 minutes): the conversation is read at 0.05
  times the input price on Sonnet 5.5. 100,000 tokens: 1 cent.
- **Cold** (after a pause): it's written again at 1.25 times. 100,000 tokens: 25
  cents. Today's pruning keeps this small and pays for it with every request's
  reset. The request log (phase 1) shows real sizes and pauses; whether the
  one-hour cache pays off is decided from them, not now.

## The phases

Each phase is one commit or a few, with its tests seen red first, and
`bun run verify` and the agent's E2E specs green at its end. The repo plan's
tracker gets a row per phase.

| #   | Phase                 | What                                                                                                                                                                                                                                                                                                                      |
| --- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | Checks with the model | Checks 1 to 4 below. Done 2026-12-18, 68 cents: "What the checks showed".                                                                                                                                                                                                                                                 |
| 1   | The guard             | The prefix guard and the request log, reporting only. The mock's turn counter and `usage`. A loop test without a browser: `Session` with the mock provider and a scripted peer (`#blokkli-build/agent-server` mocked). Its test asserts that the guard reports today's three rewrites.                                    |
| 2a  | Nothing is rewritten  | `projectForLlm` returns the messages as they are. `volatile`, `prunedSummary`, the stale and compressed forms and the emptied inputs go, in the tools, the strip plugin and the docs. The result's cap. The whole conversation is stored. The guard's test now asserts: no rewrite of the messages.                       |
| 2b  | The log               | `ConversationLog` and `Round` replace `ConversationHistory` and `ConversationMessage`. Blocks as received. The state as one signed string. Bugs 2 and 4.                                                                                                                                                                  |
| 2c  | Cancel and failures   | The cancel's outcomes in the protocol, the cut-off response, entry ids for retry and edit, bugs 1 and 3.                                                                                                                                                                                                                  |
| 2d  | The user's changes    | `pageChanges` on the client, the note, the cursor in `clientState`.                                                                                                                                                                                                                                                       |
| 3   | The head              | `buildHead`; the new context types and sections, skills resolved once; every tool declared, deferral, `load_tools` and `load_skills` with references, the load exchange; plan tools always declared; capabilities and the notes' places; the editor context's full form. The guard's test now asserts: no rewrite at all. |
| 4   | The cut               | `contextCeiling`, the summary request, `log.cut`, the mock's `summary` and `ceiling` entries.                                                                                                                                                                                                                             |
| 5   | Restoring             | The plan and the head's hash in the state, stubs for tools that are gone.                                                                                                                                                                                                                                                 |
| 6   | Thinking              | The blocks kept and sent back, `reasoningFrom` (planned as `thinkingFrom`), the check made visible in dev.                                                                                                                                                                                                                |
| 7   | The retry tool        | `retry_tool_call`, the handles of refused calls, the shared text edits. Check 2 passed.                                                                                                                                                                                                                                   |
| 8   | Docs                  | `docs/modules/agent/` (`architecture.md`, `custom-tools.md`, `custom-prompts.md`, `adapter.md`), the consumer skill, the `agent` and `agent-e2e-testing` skills, what `README.md` said under "Today" (now "Before").                                                                                                      |

Between 2a and 4 a conversation only ends at the model's context window. That is
fine on this branch and not for a release.

## Critical files

Under `src/modules/agent/runtime/` unless a path says otherwise.

- **New:** `server/classes/ConversationLog/`, `server/classes/Round/`,
  `server/helpers/requestHead.ts`, `server/helpers/prefixGuard.ts`,
  `server/helpers/pageChangesNote.ts`, `server/helpers/cut.ts`,
  `server/server-tools/retry_tool_call/`, `app/helpers/pageChanges.ts`,
  `shared/textEdits.ts`.
- **Removed:** `server/classes/ConversationHistory/`,
  `server/classes/ConversationMessage/`, the compressed and stale forms in
  `shared/toolResult.ts`.
- **Changed, server:** `server/classes/Session/index.ts` (the loop's building
  and commit paths, cancel, restore, transcript),
  `server/classes/StreamAccumulator/`, `server/agent.ts`,
  `server/helpers/{agentPrompt,pageStateNote,messages,security,text}.ts`,
  `server/system-prompts/types.ts`, `server/skills/` (the definition's type and
  the resolving), `server/default-system-prompts/*` (`page-context`,
  `available-tools`, `available-skills`, `plan-mode`, `fragments`),
  `server/server-tools/*`, `server/providers/{types,anthropic,openai,mock}.ts`.
- **Changed, shared and client:** `shared/types.ts` (`start`, `tool_result`,
  `cancel`, the `server_tool_result` tools, the stored state, the transcript),
  `app/types/index.ts` (the tool's definition),
  `app/providers/{agentProvider,toolsProvider,conversationProvider}.ts`,
  `app/helpers/parseConversationData.ts`,
  `app/features/agent/Transcript/index.vue`,
  `app/components/Conversation/Item/Error/index.vue`, the 52 tool files with
  `prunedSummary` (18 of them with `volatile`, four of those in the charts and
  composition modules), `build/AgentToolStripPlugin.ts` and its spec, the
  module's options (`contextCeiling`).
- **Outside the module (as built):** the composition's `edit_composition` and
  its `edits.ts` import `applyEdits` and `describeFailures` from
  `#blokkli/agent/shared/textEdits`; the unit project has that alias now.
- **Outside the module:** `src/modules/composition/runtime/agent/edits.ts` and
  its tools (the import); `test/e2e-drupal/features/agent/*` and
  `support/agent.ts`; the docs and skills of phase 8.

## Reused

- The client's page state with every `start`, and `stateBaselineUnknown`.
- `computeHistorySignature`, `isHistorySnapshotReachable`
  (`app/helpers/historySignature.ts`).
- `validateClientToolInput` and `coerceStringifiedParams`: a retry runs through
  them like any call.
- `applyEdits`, `describeFailures` (the composition module's `edits.ts`, moved).
- The mode's check at execution, the loop detection, `getAgentTranscript`, the
  mock scripts' grammar.

## How it's checked

**Checks with the real model, before building (phase 0).** Single requests to
Sonnet 5.5 through the sandbox's key, built from the saved requests in `tmp/`
(`clipped.json`, `test-composition-1-2.json` and `transcript-compositions.json`
hold composition writes of 3,000 to 5,500 characters). Each reported with its
cost.

1. **`tool_reference` from our own tool.** Two requests, both with a deferred
   tool and without a tool search tool: a `load_tools` result with text and a
   reference after the model's own call, and the same as a harness-written
   exchange. Passes when the model calls the deferred tool with a valid input.
   If the API refuses text beside a reference, the text goes into a block after
   the result. If it refuses references from our tool altogether:
   `tool_addition` (a beta), with the full declaration as its fallback.
2. **The retry tool.** Five requests with a refused `create_composition` (a
   compile error in the source, a wrong property, a missing text). Passes when
   at least four answer with `retry_tool_call` and a change that applies.
3. **Where a note is read.** Twelve requests: the user's change as a system
   message or as a text block, after a prompt or after tool results, three of
   each (the docs call the ignoring occasional). Passes where the model reads
   the changed paragraph again before it writes.
4. **Sizes, free** (token counting): all tools in full, the same with
   `defer_loading`, the system prompt.

### What the checks showed (2026-12-18)

Scripts and results in `tmp/agent-probe/` (`phase0.mjs`), not in the repository.
36 requests to Sonnet 5.5 (and one the API refused), 68 cents in all. Check 5
came after phase 3: 6 more requests, 74 cents in all. Check 6 came after phase
4: 2 more requests, 82 cents in all. Check 7 came after phase 6: 16 more
requests (one of them refused, as it should be), 92 cents in all.

1. **`tool_reference` from our own tool: works** (10 requests, 9 cents).
   - After the model's own `load_tools` call and in a harness-written exchange,
     the model then called `search_text` with its real parameters. No beta, no
     tool search tool.
   - Text beside the references in one result: a 400 ("Tool definitions/code
     execution functions cannot be mixed with other content"). A text block
     after the result in the same message is taken, and the model followed it.
   - With a result that held no reference, the model called the deferred tool
     anyway, with a guessed input.
   - The first runs didn't declare `load_tools` (a slip of the script). The
     model called it anyway, as the system prompt names it, with a guessed
     input, and the API took the call and its result. With it declared: the same
     outcome, with the right input.
2. **The retry tool: used** (10 requests, 31 cents).
   - On the model's own rewrites of the chronicle (five drafts of 3,500 to 4,100
     characters, each compiling, each given one kind of defect: `url()` in the
     CSS, a `<button>`, a missing text, a wrong type, an `onclick` with an
     `@import`): 5 of 5 answered with `retry_tool_call`, 41 to 174 characters,
     and every change applied. The three sources that result compile.
   - A first run on a saved conversation of November gave 1 of 5, and says
     nothing about the tool: that source was written for an older guide, and the
     parent it needed had been pruned. The model wrote the draft anew or read
     the parent again. This is what today's pruning does to a retry.
3. **A note is read in every place** (16 requests, 28 cents). Without a note the
   model wrote at once (4 of 4). With "the user changed paragraph … What you
   read of this paragraph before is outdated" it read the composition again
   first: 3 of 3 each as a system message and as a text block, after a prompt
   and after tool results.
4. **Sizes** (token counting, free): the system prompt 9,535 tokens (its list of
   loadable tools is 14,800 characters of it), all 58 tools in full 24,741
   tokens, with the lazy ones deferred 3,054. So deferral keeps 21,700 tokens
   out of every request, and the fallback without it sends them all.
5. **The head as built, after phase 3** (6 requests, 6 cents;
   `tmp/agent-probe/p3.ts`). A first request recorded from the sandbox (61
   tools, 53 deferred; the routing's skill and tool loaded by the server's
   calls; a selection), sent by the Anthropic provider's own code:
   - The API takes it: the notes as a system message after the user's message,
     the references in the results of the server's calls, no cache marker on a
     tool. The model called the loaded `search_text` with a valid input.
   - The second request read all of the first from the cache (17,171 tokens
     read, 243 written). So did the first request of a second run of the script:
     the head is the same bytes in another process.
   - After a note on the user's change behind the tool results, the model read
     again before it answered.
6. **The request for a summary, after phase 4** (2 requests, 8 cents;
   `tmp/agent-probe/p4.ts`). The same recorded conversation, two exchanges
   longer, with the request for a summary at its end: once after a reply of the
   model (the request in a message of its own), once after the results of a tool
   call (in the same user message, behind the result). All 61 tools declared,
   `tool_choice` unchanged.
   - Both answers are text and call no tool (`end_turn`, 936 and 1,347 tokens).
   - Both keep what the cut needs: the user's requests in their words and what
     became of them, the paragraphs' UUIDs and fields, that nothing was changed
     yet, the user's standing rule ("never use exclamation marks"), what is
     loaded, and the next steps.
   - The second request read the first one's beginning from the cache (14,764
     tokens read, 3,128 written): the request for a summary reads the cache of
     the conversation it summarises.
7. **Thinking sent back, after phase 6** (16 requests, 10 cents;
   `tmp/agent-probe/p6.ts`, `p6b.ts`). The recorded conversation again, sent by
   the provider's own code and recorded with `Round` and `ConversationLog`, with
   `thinking: { strict: true }` on every request. This is the check that the
   plan had "at the end".
   - The API takes the setting and its beta as a header. The second request read
     all of the first from the cache (17,171 tokens), and every later one the
     conversation so far.
   - The model thinks when it needs to: not for the first search, then before a
     `load_tools` call (one block, empty text, a signature of about 1,080
     characters).
   - That block sent back while its tool call was open (2 requests) and with the
     two messages of the user after it (2 requests): accepted, the cache read as
     before.
   - The same conversation with one word changed in the user's first message: a
     400, "The block is bound to a different conversation. … Content before this
     block differs from when it was created.", which the provider hands over as
     a `RefusedReasoningError`. So the setting is in effect, and a 200 does
     prove that the blocks passed.
   - After `log.forgetReasoning()`: accepted. Also in the middle of a turn, with
     the open call's own thinking left out (the docs only advise against it).
   - Not covered: a response with an empty text block (none came), and
     `redacted_thinking`.

**Tests, each seen red first.**

- **Unit:** the log (append only; `messages()` pure; truncation; cut;
  `thinkingFrom`; two user entries in a row with their notes behind the merged
  message; a note-less prompt of the harness as user text), stored content
  equals received content (a reply with "ß"), each provider's conversion of a
  longer log begins with its conversion of the shorter one, the head (the same
  input gives the same bytes; a prompt or skill can't read what changes: a type
  test), the guard, both notes, the result's cap, the retry's changes, the
  state's schema and signature.
- **The loop without a browser** (`Session`, the mock provider, a scripted
  peer): read, write, read again, load a skill, a plan with two steps. The
  guard's verdicts are asserted per phase (above). Cancel in the middle of a
  round: the log has the finished call's result. `create_plan` beside another
  call: both results. A failed request retried: the prompt is there once.
- **E2E** (`test/e2e-drupal/features/agent/`, the mock provider): the user
  changes a paragraph between two prompts, and the next request has the note; a
  reload restores the conversation and the next request begins with the earlier
  messages; a conversation over a small ceiling is cut once; a scripted reply of
  2 MB is saved, and restored after a reload (the whole path through the
  WebSocket, nginx and Drupal; the first two allow 100 MB). Changed with the
  design: `routing-autoload` and `mode-guard` (a tool is always declared: assert
  the load exchange, and the refusal), `ownership-flow` and `selection-context`
  (the note is a block of its own), `mode-context`, `composition-read`,
  `conversation-restore`, `stream-usage`.

**At the end, with the real model** (three requests, a few cents, with
`prefix_mismatch_behavior: "error"`): the second request of a conversation
reports `cache_read_input_tokens > 0`; a response's thinking blocks are accepted
when sent back, also after a response with an empty text block. Done with phase
6 (check 7), but for the empty text block.

**Then by use:** the guard's verdicts and the cache's share in the usage panel,
from the user's own conversations with the agent.

## Validation

A Plan agent checked the first version of this design against the code and
Anthropic's docs (2026-12-18): 24 findings, all taken in above. The ones that
changed the design:

- The mock provider counts assistant messages, so harness-written entries and a
  cut would have shifted every script.
- The assistant's text is stored after "ß" became "ss": not as received.
- A system message may only stand between a user message and an assistant
  message; a summary may not be one.
- A restored log can name a tool that is gone.
- The stored state's signature covers two fields, and the client rebuilds the
  state from those.
- A cancel has no way to report a tool's outcome.
- A 200 doesn't prove that thinking blocks passed their check.

Not covered by it: Drupal's side of the save (PHP's limits; the 2 MB E2E covers
it), the OpenAI provider against OpenAI's docs, the token sizes (check 4).

## Not in this plan

- The API's compaction and context editing (betas), message threads.
- The one-hour cache: decided from the request log.
- Showing thinking, or the model's notes between tool calls
  (`display: "updates"`).
- Write guards for tools other than the composition's.
- The routing preprocess itself: it keeps picking, and only how its picks reach
  the model changes. That it does nothing without a `routing: true` model on
  Sonnet 5.5 stays as it is.
- Two tabs on one conversation: the last save wins, as today.

## Research

Each from primary sources, with quotes (2026-12-18).

### Anthropic's API docs

Pages: "Change tools or instructions without failing the prefix check",
"Mid-conversation system messages and tool changes", "Preserved thinking",
"Context editing", "Compaction", "Tool search tool", "Define tools", "Context
windows", "Prompt caching", "Token counting".

- **The rule:** "To update tools, instructions, or other context, leave
  everything you sent as it was, and add the update at the end, where it stays."
- **The assistant's turns:** "Send back the whole `content` array of each
  response, in order, including thinking blocks whose text is empty." "So does
  changing text before a thinking block in its own message" (what fails a
  check).
- **Instructions:** "Keep `system` the same on every request. Put your own
  instructions in a `role: "system"` message at the end, and send one only when
  something has changed."
- **Context the harness adds** (date, files): "Put an updated value in its own
  text block of the user message you're about to send, after any tool results".
  "Store any context that your code adds to a message with that message."
- **State the application observes** ("files changed on disk, the user toggled
  an auto-approve setting, available tools changed"): an appended system
  message. "Phrase the system content as context rather than as a command that
  overrides the user. State the fact".
- **Where a system message may stand:** it "must immediately follow a `user`
  turn … It must then end `messages` or be immediately followed by an
  `assistant` turn." "A system message with text or tool blocks gets a 400 error
  right after Claude's turn or right before a user message."
- **Content that changed:** "tell Claude to read it with a tool, and don't
  include its text. Or, after the next user message, append the tool call and
  its result yourself". "Leave both in place, and append a new pair, with a new
  `id`, for each new version."
- **Sonnet 5.5 and Haiku 5.5** "can treat a system message placed right after a
  tool result as untrusted text and ignore it". The user's own words go in "a
  `text` block after the last `tool_result` in the same `user` message"; harness
  notices in a separate system message after it, never both in one block. And
  not after every tool result.
- **Reminders:** a turn-scoped system message (`clear_at: "next_user_message"`,
  a beta). "On Claude Sonnet 5.5, don't send one after every tool result."
- **Not for data:** "Do not place text from outside the conversation, such as
  raw tool output, retrieved documents, or web content, directly in a system
  message".
- **Tools:** "Keep `tools` the same on every request." "Declare them all on the
  first request, with `defer_loading: true` on those you offer later. Then name
  the tool in a `tool_addition` or `tool_removal` block of a system message"
  (beta `inline-tools-2026-09-15`). "Keep at least one non-deferred tool". A
  deferred tool "stays out of Claude's context and the prefix check until a
  message or tool search result refers to it". Without a beta: "You can
  implement your own tool search logic … by returning `tool_reference` blocks
  from a custom tool." "Every tool referenced must have a corresponding tool
  definition in the top-level `tools` parameter".
- **When to defer:** "You have 10 or more tools available." "Your tool
  definitions consume more than 10k tokens." "Claude's ability to pick the right
  tool degrades once you exceed 30–50 available tools." "Keep your 3–5 most
  frequently used tools non-deferred".
- **Old results:** "Shorten or downscale a tool result or image before you first
  send it. If your code clears, shortens, or re-encodes something it already
  sent, the thinking after it becomes invalid."
- **Resume:** "Store what you sent and what you received, and send exactly
  that." "Keep sending each running conversation the `system` and `tools` of its
  last successful request".
- **Cutting down:** "let the API write the summary with on-demand compaction"
  (beta `compact-2026-09-04`; "Use on-demand compaction wherever it is
  available"). For the harness's own cut: "Each new cut makes the kept turns'
  thinking invalid again, so cut rarely, in large steps." Context editing
  (`clear_tool_uses_20250919`, a beta; trigger 100,000 tokens, keeps 3 tool
  uses, `exclude_tools` by name) "Invalidates cached prompt prefixes when
  content is cleared" and "never invalidates thinking blocks".
- **Thinking:** on Sonnet 5.5, Haiku 5.5, Opus 5.5. "A prefix check fails if
  `system`, `tools`, or an earlier message changed after Claude produced a
  block." A failed check "might get a 400 error or no error"; with
  `prefix_mismatch_behavior: "drop_block"` (beta
  `thinking-binding-controls-2026-08-01`) the blocks are dropped and the request
  succeeds. "Test with `prefix_mismatch_behavior` set to "error", which gives
  the error on every model with preserved thinking." Blocks may be left out:
  "the oldest blocks, the newest, or all of them, but none in between."
- **The cache:** "the cache follows the hierarchy: `tools` → `system` →
  `messages`. Changes at each level invalidate that level and all subsequent
  levels." Four markers a request; a write costs 1.25 times the input price, a
  read 0.05 times on Sonnet 5.5; each read starts the five minutes again; a
  request looks back 20 blocks from its marker. A change of `tool_choice` misses
  the messages' cache.
- **Sonnet 5.5's context:** a million tokens at the standard price, no step. It
  isn't told its remaining budget.
- **Counting tokens** is free, an estimate, and knows nothing of the cache.

### What other harnesses do

Read from their own docs, posts and source (URLs with the quotes in the research
report; not verified: Vercel AI SDK, LangGraph, Claude Code's exact thresholds).

- **Append-only, everywhere.** Manus: "Make your context append-only. Avoid
  modifying previous actions or observations." Codex: "the old prompt is an
  exact prefix of the new prompt. This is intentional". OpenAI's caching guide:
  "Append new messages rather than rewriting earlier turns." Claude Code: "New
  content is appended at the end, which means most of each request is identical
  to the one before it". None rewrites the history before each request.
- **Why:** the cache. Manus: "the KV-cache hit rate is the single most important
  metric for a production-stage AI agent". Claude Code's team: "we run alerts on
  our prompt cache hit rate and declare SEVs if they're too low".
- **System prompt and tools are built once.** Claude Code "records the system
  prompt on a session's first request and reuses that record until the session
  is compacted", and "keeps the tool list from the conversation's first request
  for the whole conversation". Modes aren't tool swaps: "we keep all tools in
  the request at all times and use EnterPlanMode and ExitPlanMode as tools
  themselves". Manus: "avoid dynamically adding or removing tools
  mid-iteration".
- **Many tools:** all declared in a stable order, then deferred (Claude Code:
  "lightweight stubs (just the tool name, with defer_loading: true)"), masked
  (Manus) or listed by name (Cursor). Anthropic: "Keep your three to five
  most-used tools always loaded, defer the rest".
- **What changes goes to the end.** Claude Code: "we add a system-reminder tag
  in the next user message or tool result with the updated information"; changed
  instructions "written as a factual statement such as "The workspace is now
  read-only"". Codex: "appending a new message to input to reflect the change
  rather than modifying an earlier message". Manus recites its todo list "into
  the end of the context".
- **A change from outside is never written into an old result.** Claude Code:
  "the cached prefix stays intact, because your edit doesn't change the copy
  already in the conversation"; the model gets "A note that a file Claude edited
  earlier has since changed on disk", and a guard when it writes ("the result
  notes that the file carries other changes so Claude re-reads it"). Cline: "we
  use this class merely to inform Cline that the change has occurred". OpenCode
  refused the write: "has been modified since it was last read".
- **Failed calls stay.** Manus: "leave the wrong turns in the context"; "Erasing
  failure removes evidence." Anthropic: error responses that "clearly
  communicate specific and actionable improvements".
- **Results are cut once, when recorded.** Codex: "Tool output truncation
  applies only to live history". Claude Code restricts "tool responses to 25,000
  tokens by default".
- **The cut, when it must come,** is rare and in one step: a summary plus a
  recent tail (OpenCode about 15,000 tokens, Codex 20,000 of user messages,
  Claude Code the five last files), made by a request that repeats the prefix so
  that it reads the cache ("it costs about the same as any other tool call",
  Cline). All call it lossy; Amp removed it for a new thread.
- **Where they differ:** clearing old tool results. Anthropic's API offers it in
  batches and Claude Code uses it; OpenCode had it (40,000 tokens protected) and
  seems to have dropped it; Cline replaced older duplicate reads only at the
  limit.

### Anthropic's guides for harness authors

The guides bundled with Claude Code's `claude-api` skill: `harness-audit.md`,
`prompt-caching.md`, `preserved-thinking-migration.md` with `causes.md`,
`cost-optimization.md`, `agent-design.md`, `message-threads.md`.

- **The one rule:** "keep `system` and `tools` fixed for the session and treat
  `messages` as append-only".
- **What we do today is named:** shrinking results and stale markers are
  `tool_results_rewritten`, emptied inputs `tool_use_rewritten`. Such pruning is
  in the highest tier: "No workaround exists: stop doing it." Its allowed form:
  "Bound outputs before the first send"; "a client-side prune only at a declared
  boundary, as a pure function of the growing history".
- **The system prompt:** "Render once, store the bytes with the conversation,
  replay"; "send later changes as an appended message describing the delta".
  Conditional sections are a silent invalidator: "Every flag combination is a
  distinct prefix".
- **The tools:** "build the full `tools` array before the first request, with
  `defer_loading: true` on tools that may not be ready; store the array as sent
  and replay it." "never append a regular tool; never remove one from the
  array". "Serialize tools deterministically (sort by name)." A tool set that
  differs per conversation caches nothing across conversations.
- **Storing:** "Persist the `messages` array exactly as sent and the assistant
  content exactly as received"; "Persist and replay the wire JSON; never rebuild
  messages from domain objects"; "Echo `tool_use.input` exactly as received;
  normalize a copy for execution only".
- **Reminders:** inside a tool result or on every result, "the model may treat
  it as injected content and narrate it back; one per result multiplies the
  cost". A plan or todo list: "keep a task list only where the UI shows it".
- **Results:** "Visible truncation markers"; "errors that say what went wrong
  and what to do next, with `is_error: true`".
- **A state the model can't check:** keep "a staleness check the model cannot
  perform (the file changed since it was read)"; "A dedicated `edit` tool can
  reject writes if the file changed since Claude last read it." Marking an
  earlier read as stale: nowhere.
- **The cut:** the server's compaction, or the harness's own: "summarize it into
  one message and start the next request with that summary and the new user
  turn, replaying nothing older". "Never compact in the middle of a tool round".
  A trigger below the API's default (150,000 tokens) loses more: "each summary
  can drop something the task needs later". Clearing old results "is a
  context-window tool, not a savings lever."
- **The cache's lifetime:** for gaps of 5 to 60 minutes the one-hour cache is
  "the only window where the 2× write pays off".
- **Checking:** "an integration-test assertion that a second identical request
  shows `cache_read_input_tokens > 0`".
- **Limits:** "The model cannot plan around a limit it cannot see."

### Today's code

Paths under `src/modules/agent/runtime/`. `S` is
`server/classes/Session/index.ts`, `H` is
`server/classes/ConversationHistory/index.ts`.

**What a request is built from** (`S` 859-924, inside `runAgentLoop` 577-1251):

- **Tools:** the server tools that are available (`load_skills`, `load_tools`,
  `create_plan` while there is no plan, `complete_plan_step` while a step is
  open), the tools that aren't lazy (`add_paragraphs`, `ask_question`,
  `auto_translate_paragraphs`, `get_referenced_entities`), the lazy tools loaded
  so far (53 are lazy). All filtered by the edit mode. So the list changes with
  a load, with the plan and with the mode.
- **System prompt** (`server/helpers/agentPrompt.ts`): rebuilt for each request.
  Sections that vary: `page-context` (title, published, language, mode),
  `fragments` (editing only), `available-skills` (marks the loaded ones),
  `available-tools` (the tools not loaded yet), `plan-mode` (the plan's
  progress). Skills are resolved with every `start` against the whole page
  context (`S` 644); `load_skills`' schema lists their names, `load_tools`'
  description the lazy tools of the mode.
- **Messages:** `H.projectForLlm()`: the rules of age (8 user turns), size
  (50,000 tokens of results) and `volatile` (18 read tools; stale after any
  result with `success: true`).
- **The assistant's content** is rebuilt from deltas
  (`server/classes/StreamAccumulator/index.ts`): text after `transformText` ("ß"
  to "ss", `server/helpers/text.ts`), empty text blocks dropped, a tool input
  that doesn't parse as `{}`.

**What changes the history other than appending** (`H`):

- `truncateAtUserTurn` (retry and edit of a user message), `replaceAll`
  (restore), `clear` (new conversation, socket close): the end or all of it.
- `replaceLastResult`: `create_plan` swaps its `awaiting_approval` placeholder
  for the user's answer, before the next request.
- `popLast`: drops the user's message after a stream error that one retry didn't
  fix (`S` 1153-1167). After an API error the message stays.
- `mergeOrAppendUserText`: `[Continue with the plan.]`, and the accept and
  reject notes, which no client sends.

**What is lost:**

- **On cancel:** the loop breaks before it commits (`S` 827, 935, 1171), so the
  assistant's content of that round and the results of tools that already ran
  aren't in the history. The server rejects every pending call (`S` 357-371),
  and the client cancels its tools and sends no results
  (`app/providers/agentProvider.ts` 674-680). The page changed, and the model
  has no record of it.
- **On restore** (`H.projectForPersistence`): the last 7 user turns, every
  result shrunk to its summary, older inputs emptied, the skill texts beside
  older results dropped. The loaded skills and the plan aren't stored. The state
  is saved at a turn's end only (`S` 1249), and its HMAC covers `messages` and
  `activatedLazyTools` (`server/helpers/security.ts` 17-25), from which the
  client rebuilds what it stores (`app/providers/conversationProvider.ts`
  259-272).
- **Anthropic's thinking:** the provider sends no `thinking` parameter and maps
  only text and tool calls. OpenAI's reasoning items are kept and sent back.

**Bugs on the way** (each stands in the way of an unchanged history):

1. After a cancel or an API error the history ends on a user message and the
   next one is appended after it; a restore refuses two in a row and the client
   deletes the conversation (`server/helpers/messages.ts` 45-51). The error's
   retry button sends the prompt again without a rollback
   (`app/providers/agentProvider.ts` 643-672).
2. `create_plan` in a response with other tool calls: the calls before it are
   written without results, those after it run unrecorded (`S` 1298-1312,
   1177-1181).
3. The rollback index: the client counts its user items, the server its user
   messages. They differ after a restore and after `[Continue with the plan.]`.
4. The ids of pre-seeded and auto-executed calls (`preseed_0`, `auto_tu_0`)
   repeat across turns.
5. The docs describe a `[STALE]` form and a truncation of attachments that don't
   exist (`docs/modules/agent/architecture.md` 102-106).

**What the client knows and doesn't send:** `app.state.mutations` (each entry's
label, plugin and at most one paragraph) and `currentMutationIndex`. Most of the
agent's mutations return their index (`historyIndex`, `buildMutationResult`);
`update_text_fields`, `delegate_text_rewrite` and `auto_translate_paragraphs`
set it in their own components. A `tool_result` carries no page state.

**The mock provider** (`server/providers/mock.ts` 87): its turn is the number of
assistant messages in the request. It reports no usage for agent turns.

**Public surface that changes:** `volatile`, `prunedSummary`, `lazy` on
`defineBlokkliAgentTool` (`app/types/index.ts` 300-338); `cacheGroup`, `modes`
and the context `lazyTools`, `activePlan`, `loadedSkills` of system prompts; the
context of a skill's `getContents`; their docs (`custom-tools.md`,
`custom-prompts.md`, `architecture.md`, `adapter.md`) and the consumer skill.

**Tests that pin today's behaviour:**
`server/classes/ConversationHistory/index.spec.ts`,
`server/classes/ConversationMessage/index.spec.ts`, `shared/toolResult.spec.ts`,
`build/AgentToolStripPlugin` 's spec; E2E `mode-context`, `mode-guard`,
`ownership-flow`, `selection-context`, `routing-autoload`, `composition-read`,
`conversation-restore`, `stream-usage`. `Session` has no spec.

### Facts checked by hand

- **A tool can be surfaced without a beta and without changing `tools`.** The
  tool search tool's page, "Custom tool search implementation": a tool of our
  own returns `tool_reference` blocks in its `tool_result`
  (`{ "type": "tool_reference", "tool_name": "…" }`), and "the API expands the
  returned `tool_reference` blocks". The referenced tools are declared in
  `tools` with `defer_loading: true`. Stable, on every current Claude model.
  `load_tools` and `load_skills` are such tools. "the API excludes deferred
  tools from the system-prompt prefix"; a deferred tool can't carry a cache
  marker. The docs don't say whether text may stand beside a reference in one
  result (it may not), nor whether deferral needs a tool search tool (it
  doesn't): check 1.
- **Sizes are no limit for the stored state.** Drupal's field is `string_long`
  (`data_server`,
  `paragraphs_blokkli_agent/src/Entity/BlokkliAgentConversation.php`); the
  WebSocket takes messages up to 100 MB (`ws`'s default `maxPayload`), nginx
  bodies up to 100 MB (`.ddev/nginx_full/nginx-site.conf`). A conversation at
  the ceiling is about 600 KB.
