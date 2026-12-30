# Architecture

This page covers the agent's internal architecture: the WebSocket protocol,
session lifecycle, plan system, message management, and a reference of all
built-in tools and skills.

## WebSocket Protocol

The agent uses a single WebSocket connection per session. Messages are JSON
objects with a `type` field.

### Connection Flow

```
Client                          Server
  │                               │
  │──── open the WebSocket ──────►│  With an HMAC token, or it's refused
  │                               │
  │──── init ────────────────────►│  Send tool names + page context
  │                               │
  │──── start ───────────────────►│  Send user message
  │◄─── text_delta ──────────────│  Streaming LLM response
  │◄─── text_delta ──────────────│
  │◄─── tool_call ───────────────│  LLM requests tool execution
  │                               │
  │──── tool_result ─────────────►│  Client sends tool result
  │◄─── text_delta ──────────────│  LLM continues
  │◄─── usage ───────────────────│  Token usage of each request
  │◄─── done ────────────────────│  Turn complete
  │◄─── conversation_state ──────│  State snapshot for persistence
```

### Client Messages

| Type                           | Description                                                        |
| ------------------------------ | ------------------------------------------------------------------ |
| `init`                         | Send the names of the editor's tools and the page context          |
| `start`                        | Send a user message to start a turn                                |
| `tool_result`                  | Return the result of a tool call                                   |
| `cancel`                       | Stop the current turn                                              |
| `plan_approve` / `plan_reject` | Approve or reject a proposed plan; a rejection can have a `reason` |
| `new_conversation`             | Begin a new conversation, also while a response runs               |
| `image`                        | An image of the message that follows it (see "Images")             |
| `restore_conversation`         | Continue a stored conversation                                     |
| `get_transcript`               | Request the raw conversation transcript                            |
| `ping`                         | Keep-alive ping, every 30 seconds                                  |

`start` and `tool_result` carry `pageChanges` when the page changed without the
agent (see "Changes of the Page"). `start` also names the message's images, and
`tool_result` those that a tool returned beside its result (see "Images").

A message can have 16 MB at most. The server refuses a larger one before it has
it in memory, and closes the connection. Nitro has one such limit for all
WebSockets of an app, so it applies to a project's own too. To set another one,
add a [Nitro plugin](https://nitro.build/guide/plugins) that sets
`nitroApp.h3App.options.websocket.serverOptions.maxPayload`.

### Server Messages

| Type                          | Description                                  |
| ----------------------------- | -------------------------------------------- |
| `thinking`                    | A request to the model begins                |
| `text_delta`                  | Streaming text chunk                         |
| `response_discarded`          | A response isn't kept: its text goes         |
| `tool_start`                  | The LLM started a tool call (input streams)  |
| `tool_call`                   | Request tool execution from the client       |
| `prompt_recorded`             | The id the user's message is recorded under  |
| `summarising`                 | The server asks the model for a summary      |
| `conversation_summarised`     | The conversation starts again from a summary |
| `server_tool_result`          | Result of a server-side tool (skills, plans) |
| `done`                        | Turn complete, and how if not by itself      |
| `error`                       | Error with classified type                   |
| `plan_update`                 | The plan that runs, or `null` for none       |
| `usage`                       | A request's tokens: at its start and its end |
| `conversation_state`          | State snapshot for persistence               |
| `conversation_started`        | The answer to `new_conversation`             |
| `conversation_restored`       | The stored conversation is the session's     |
| `conversation_restore_failed` | It isn't restored, with the reason           |
| `transcript`                  | Raw conversation transcript                  |

## Session Lifecycle

1. **Connect** — client gets an HMAC token from the adapter and opens the
   WebSocket to `/api/blokkli/agent` with it. A browser can't set a header for
   that, so the token is in the protocols (`Sec-WebSocket-Protocol`), beside the
   agent's own. The server answers 401 to a request without a valid token: no
   connection opens then, and the panel says that it was refused.
2. **Initialize** — client sends the names of its tools and the page context.
   The list covers everything the client can structurally run (adapter methods
   present, availability checks pass) — it is not filtered by edit mode. The
   server has the definitions itself: every tool file is also built for it,
   reduced to what the model is told (name, description, parameters, modes).
3. **Converse** — client sends messages, server streams responses. Each user
   message carries the live page state (edit mode, content language, published
   state, title). The server tells the model with a note: all of it with the
   first message, what changed of it afterwards. A call that the current edit
   mode doesn't allow is refused. Taking ownership or moving to a translation
   mid-conversation therefore takes effect on the next message.
4. **Idle timeout** — after 5 minutes without a message (the client pings every
   30 seconds), the server ends the session and closes the connection
5. **Disconnect** — client or server closes the connection. When it closes while
   the panel is open, the client connects again after 3 seconds. After 10
   attempts in a row that didn't connect, it stops and the panel shows a
   connection error.

### One Conversation per Session

A session on the server holds one conversation. The panel shows a conversation
only when the server has it: until then the agent takes no message.

- **A new conversation is a new session.** `new_conversation` ends the session
  that the connection had, with what ran in it: the response is cut off, its
  tool calls are answered, and nothing more of it is sent. What the agent
  already changed on the page stays. The server answers with
  `conversation_started`; the client drops what arrives before that, since the
  server sent it for the conversation that ended. A tool call that ends in the
  editor afterwards adds nothing to the panel and sends no result.
- **So is a restored one.** `restore_conversation` gives the connection a
  session with the stored conversation, or the server refuses it with a reason
  (see [Conversation Persistence](#conversation-persistence)) and the connection
  keeps the session it had. The panel shows the stored conversation when
  `conversation_restored` arrives. After a refusal it stays as it was, and a
  message tells the user.
- **The ids of the tool calls** have a part that is the session's
  (`tc_<session>_<n>`): a result that arrives late never answers another call.
- **After a reconnect** the server's session is new and empty. The client asks
  for the conversation that the panel shows, by its id, and waits for a save
  that is still under way first. A panel without a conversation stays empty.
  - The conversation comes back as it was last stored. If the panel showed
    messages of the user beyond that, a line at the conversation's end says so,
    and one of them is back in the input: the one the agent worked on, else the
    first. A turn that the closed connection cut off isn't recovered.
  - It can't be brought back (never stored, the load fails, the server refuses
    it): the panel starts a new conversation and a message tells the user. The
    message the agent worked on is back in the input.
  - A message that a prompt of the editor sent isn't put back: its text is the
    prompt's label.

## Plan System

For complex tasks, the LLM can create a multi-step plan:

1. The LLM calls `create_plan` with a title and steps, each with a label and a
   description of what it will do
2. The client shows the plan for user approval, with every description in view
3. On approval, the tool's result names the first step, and says how a plan runs
4. After each step, the LLM calls `complete_plan_step`, whose result names the
   next step; after the last one, the plan is done. A completion that comes in
   one response with a call that failed is refused: the step isn't ticked before
   the model has seen the error

While a plan waits, its card is the only way to go on: "Accept plan", or
"Reject" with a field above it for what should change. The input's buttons (a
new conversation, the menu, stop) aren't shown meanwhile.

- **A rejection with a reason:** the tool's result has the user's words
  (`reason`) and says to make a new plan from them, in the same turn, also when
  little is left to do: after "Reject", nothing changes on the page without an
  "Accept plan".
- **A rejection without one:** the result says so, and the turn ends with it. No
  request follows: the model would have nothing to go on from, and a question
  with options would be a guess. The user says what they want with their next
  message.
- Either way, the calls that came in the same response after the plan aren't
  made: each gets an error that says so. The panel takes the plan back and adds
  a notice ("You rejected the plan."), with the reason.

The system prompt only says when to make a plan. How one runs comes with the
approval, and again with a running plan after a summary: few conversations have
a plan, and every conversation begins with the system prompt. How far a plan is
isn't in the system prompt either (which never changes): the model reads it from
these results, and the editor shows the list to the user. Both tools are always
declared. `create_plan` refuses a second plan while one runs,
`complete_plan_step` refuses when none does. When the model answers with text
while a step is open, the server sends it back with a message that names the
step.

The plan belongs to the conversation: the server records it with the results of
each response that changed it. So a restored conversation goes on with its plan,
a retry or an edit of a message gives the plan back as it was before that
message, and a summary keeps it. The server sends a `plan_update` in the first
two cases, since the editor may show another plan.

Plans give users visibility into what the agent intends to do and let them
approve or reject the overall approach before any changes are made. So a step's
description is written for the user: in their language, with every new title
word for word, without UUIDs or the names of tools. While the plan runs, the
panel shows the labels, and a description opens on a click.

## The Conversation's History

The server sends the model every message of the conversation as it was recorded.
Nothing is shortened, emptied or marked as outdated for a later request, so each
request begins with the one before it. The provider's cache reads that unchanged
beginning, and the model can rely on what it sees of its own earlier calls and
their results.

- The conversation is a log that only grows. An entry is a user message, a
  response of the model or the results of a response's tool calls, kept as it
  was sent or received. The text of a response is stored as the model wrote it;
  only the copy streamed to the editor gets the Swiss spelling ("ss" for "ß").
- A response and the results of its calls are recorded in one step, when every
  call has its result. A call the server makes itself (a pre-seeded result, a
  tool run for a prompt) is recorded like one of the model's, with an id that's
  used once in the conversation.
- A tool result is capped once, when it's recorded: at 100,000 characters, with
  a note that says how much is missing. Tools should bound their own results
  well below that.
- A guard compares every request with the one before it and reports what
  changed. The transcript shows its verdict per request. Where the agent's mock
  is enabled (the dev server, E2E builds), a request that doesn't begin with the
  one before it is an error; elsewhere it's logged.

### The System Prompt and the Tools

A request begins with the tools and the system prompt, so they're built once,
with a conversation's first message (and again after a restore), and sent as
they are from then on:

- **The system prompt** is rendered once. Its sections and the skills are
  written from what stays as it is while the editor is open; their types have
  nothing else (see [Custom Prompts](./custom-prompts)).
- **Every tool is declared**, sorted by name, whatever the edit mode, the plan
  or what is loaded. A tool limited to some modes says so in its description,
  and a call in another mode is refused with that reason.
- **Only a declared tool is called.** A call names its tool freely, so the model
  can write a name it made up, or that of a tool this page doesn't have (its
  adapter lacks a method, or the tool says that it isn't available). Such a call
  never reaches the editor: its result is an error that says so. The editor
  answers every call it gets, since the server waits for the answer without a
  limit.
- **Lazy tools are deferred** (`defer_loading`): the model gets a tool's
  parameters when a tool result names it. `load_tools` returns the names of the
  tools it loaded, `load_skills` those of the tools its skills need, with the
  skills' text after the result. A skill is loaded once: its text stays in the
  conversation. A lazy tool the model calls without loading it still runs when
  its input is valid; when it isn't, the refusal says to load it first.
- **What a prompt or the routing loads** is loaded the way the model would: the
  server writes calls of `load_skills` and `load_tools` after the user's
  message, with their results. The routing also names the language of the
  message (see [Notes](#notes)). It gets the user's words and the types of the
  selected paragraphs (how many of each, or that nothing is selected), without
  their UUIDs or texts. It's never offered `get_selected_paragraphs`: the
  selection comes with the message, and the model would call a tool that was
  loaded for it. Nor `find_paragraphs`: it picked that for any paragraph a
  message names by a word, and the model, which finds such a paragraph with
  another read, never called it. Nor `mark_translations_up_to_date`, which the
  model takes only once the user asks for it and then loads itself. What it
  picks from is in its system prompt, the same for every message: the skills'
  descriptions with the tools each loads, and the lazy tools' summaries. It's
  also told what the model starts with (the tools that are always loaded, the
  page's fields, the selection), so that it picks nothing for that.
- **A provider that can't defer tools** (OpenAI, older Claude models) gets every
  tool in full; `load_tools` isn't declared, and `load_skills` returns the text
  only. Each provider says what it can do with a model (`capabilities(model)`):
  also whether a request may name an effort, which the routing request does
  where it can. No request forces a tool call: Claude Sonnet and Opus refuse
  that from 5.5 on, and a model that is forced doesn't think first. The routing
  asks for its call in words.
- **A tool that is gone** (see
  [Conversation Persistence](#conversation-persistence)) stays declared for a
  restored conversation that names it.

### Notes

What the editor observes reaches the model as a note: a block of its own in the
conversation, recorded once, worded as a fact and not as a command.

- **The editor's state** (edit mode, content language, published, the page's
  title): in full with a conversation's first message and after a restore, what
  changed of it with a later message. An entry of its own before the user's
  message, so it stays when that message is retried or edited.
- **The user's language**, the one the agent talks to them in: by name, with the
  editor's state of a conversation's first message. It's the language the
  routing finds that message written in, or else the one of the editor's
  interface. A message that replaces the first one in another language (a retry,
  an edit) brings a note that it changed. The system prompt names no language:
  left to infer it, the model follows the page's texts, which fill its context,
  and a named language it keeps to.
- **The selection**: with every message the user sends while paragraphs are
  selected, in that message.
- **The user's changes of the page** (below), and that a response was stopped,
  cut off or failed.

On a model that takes system messages among the messages (Claude Opus from 4.8,
Sonnet and Haiku from 5.5, every Fable and Mythos), the notes of a user message
are sent as one message of the system right after it. Elsewhere, and for a
message that has nothing but notes, a note is text of the user message, in
square brackets. A note that holds text from the page (the title) is always sent
as text of the user message: text from outside the conversation doesn't get a
system message's authority.

### A Response That Ends Early

What a response did is recorded even when it doesn't end by itself, with a note
for the model where it ended:

- **The user stops it** (`cancel`). The request to the model ends. The client
  still returns a result for every `tool_call` it got: a tool that runs changes
  the page whether or not anyone waits for it, and a tool that waits for the
  user (an approval, a question) returns that the user stopped. The server
  records the text that was shown, the calls and their results, then sends
  `done`. Until then the editor shows the agent as busy.
- **The output limit cuts it off.** A tool call whose input wasn't complete is
  left out (it can't be sent back as it was written), and the note names it, so
  that the model writes a shorter one. A reply that ends there ends the turn:
  the user reads a text that isn't complete.
- **The request fails.** A failure in transit is sent once more, unless a tool
  has run. The response so far is then no part of the conversation:
  `response_discarded` tells the panel to remove its text, and the next response
  takes its place. If it fails for good, the user's message stays in the
  conversation, with what the response had written.
- **The server ends the turn**, since its responses get nowhere (see the limits
  below). The last response is recorded as it is, and the note says why the turn
  ended.
- **A tool's result ends the turn:** a plan that the user rejected without a
  reason (see "Plan System"). The response is recorded with its results, and no
  request follows. The result says what happened, so there is no note, and
  `done` has no `ended`: the panel's notice comes with the plan's update.

The user is told as well, when the turn ended otherwise than with a reply that
the model finished: `done` carries `ended`, and the panel adds a notice after
the reply.

| `ended`         | The turn ended                                         |
| --------------- | ------------------------------------------------------ |
| `reply_cut_off` | with a reply that reached the output limit             |
| `calls_cut_off` | by the server: responses cut off inside a tool call    |
| `calls_failed`  | by the server: responses without a call that succeeded |
| `refused`       | without a reply: the provider declined the request     |

A notice is an item of the panel's own, neither the user's nor the assistant's,
and it's stored with the conversation. The panel has four more: where a
conversation was summarised, that a lost connection brought it back to its last
saved state, that the user stopped the response, and that they rejected a plan
(with their reason). The last two are quiet rows at the response's end: the user
did that. The panel asks for feedback on replies only, so not after a notice.

### A Request That the Provider Declines

A provider's safeguards can decline a request. With Anthropic's API that is a
response that succeeded and ends with the stop reason `refusal`, before any
output or partway through it. Nothing of such a response is used, wherever the
agent asks the model:

- **In a conversation,** the response isn't recorded, and `response_discarded`
  tells the panel to remove what it showed of it. The turn ends without a reply
  (`done` with `ended: 'refused'`), also while a step of a plan is open, and a
  notice says that the provider declined the request.
- **The turn leaves the server's conversation,** from the user's message on:
  while a declined turn is in the history, the provider declines what follows it
  too. The panel still shows the message. The user rephrases it (its edit is
  then a new message, which replaces nothing on the server) or goes on with
  another one. A plan that the turn began is gone with it.
- **What the turn did stays done.** A tool call runs when its input is complete,
  while the response still streams, so a call of a response that is then
  declined has run. Its change stays on the page and its row in the panel, and
  so do those of the turn's earlier responses. The conversation has no record of
  them, so the editor reports what changed since the declined message with the
  next one, as changes "that this conversation doesn't show" (see
  [Changes of the Page](#changes-of-the-page)). An edit of the declined message
  takes the page back to where it was when the message was sent, as any edit
  does.
- **A summary** that is declined has failed: the conversation stays as it was
  (see [The Context Ceiling](#the-context-ceiling)).
- **A rewrite** that is declined ends as one whose request failed (see below),
  and the model is told not to ask again.
- **The routing request** then loads nothing, as whenever it has no answer.

A declined request is no error, and it isn't sent again: the same model usually
declines the same request again. No other model is asked in its place either
(Anthropic's server-side fallback isn't used). The server logs each one, with
the policy area that the provider named, if any:

```
[blokkli agent] The provider declined a request (turn, model claude-sonnet-5-6, category cyber).
```

`turn`, `summary`, `rewrite` or `routing` says which request it was. The
transcript of a conversation has the area on the request too.

Only Anthropic's provider reports a declined request. OpenAI's API returns a
refusal as content of a response, which the agent shows as the reply it is.

### A Rewrite That Ends Early

`delegate_text_rewrite` gets its texts from a request of its own (the `stream`
route, server-sent events), with the same output limit. A response that reaches
the limit ends in the middle of a field, and so does one whose request fails:

- The stream leaves that field open (no `field_end`). At the limit its `done`
  says `cutOff`; after a failure it ends with `error` in place of `done`. For
  the editor, a stream that ends without either has failed too, as has one whose
  connection breaks.
- The editor offers the fields that are complete. The one the response was
  writing has half a text, and a field it didn't write may be one it never got
  to: neither is offered, and the page shows both as they were.
- The approval says how many fields it doesn't offer and why, and the tool's
  result names them to the model, which then answers: it can ask again for
  those. After a cut-off it's told to ask for fewer fields per call; a field
  that was asked for alone doesn't fit in one response, and the model is told
  not to make the same call again.
- When no field is complete, the call fails. When the complete ones have no
  change, the call reports that, and the fields without a new text.
- A request that the provider's safeguards decline (see
  [A Request That the Provider Declines](#a-request-that-the-provider-declines))
  ends like one that failed, with `refused` on its `error`: the field that was
  being written isn't offered, and a request declined before any output has
  failed rather than changed nothing. The approval says that the provider
  declined, and the model is told not to make the same call again, but to write
  the texts with another tool or to tell the user.

A request that fails before its response begins (the server refuses it) offers
nothing: the tool shows the error.

### A Rewrite Whose Response Can't Be Used

The rewrite's model is told to leave out the fields that need no change. So a
complete response without an edit of a field means that the field stays as it
is, and a rewrite that changes nothing reports "no changes". That holds for a
response that is made of edits. Two kinds aren't, and the editor tells them
apart from "no changes":

- **Text that is no edit of a field of the request:** a response without a
  marker (the model answers in words, or writes the new text without the
  format), a field's text without its mode, a search without a replacement, an
  edit of a field that wasn't asked for (a response that counts its fields from
  one). The stream's `done` says so (`unusedText`). The fields that got no edit
  are then not offered, and the model is told which: one of them may be the
  field that the text was for. What a response says before its first field is
  ignored, as before.
- **A search that isn't in the field's text:** an edit that finds nothing
  changes nothing. A field of which no edit found its text is not offered, and
  the model is told. A field of which some did is offered with those, and the
  model is told how many didn't.

The approval says how many fields it doesn't offer for these reasons. When no
field has a new text, the call fails with what the model can do: ask again, or
write the text with another tool. The dev server logs a response with text that
is no edit, since nothing else keeps what the model wrote.

A rewrite for readability (`fix_readability`) checks the texts it got and asks
again for the fields that are still hard to read, up to ten times. A field that
such a retry has no new text for keeps the text of the attempt before, which is
complete: the retry's response left the field out, was cut off, its request
failed, or none of its edits found the field's text. The approval offers that
text, and no retry asks for the field again.

### Limits of a Turn

- A response is at most as long as its model's output limit, the model's
  thinking included: 64,000 tokens on Claude models from 4.5 on, 16,384 on any
  other, or what the project set ([`maxOutputTokens`](./configuration#models)).
  The summary of a conversation and a rewrite's request have the same limit,
  each for its model.
- Two responses in a row that reach the output limit inside a tool call end the
  turn. The first one's note tells the model to write a shorter call, and it
  gets another try.
- Five responses in a row without a call that succeeded end the turn: calls with
  a malformed input, calls that are refused, one call again and again, tools
  that keep failing. Only a result that isn't an error counts as progress; a
  text between two failed calls doesn't.
- Nothing limits how many responses a turn has while its calls succeed: the
  user's stop does.
- A third call in a row of the same tool with the same input isn't made: its
  result tells the model to stop repeating it.
- A call refused for the shape of its input isn't shown in the panel. After two
  in a row, the next one goes to the editor as it is, so that the failure shows.
- When the model answers with text while a plan's step is open, the server sends
  it back to the step, twice at most.
- After a stop, the server waits up to 30 seconds for the editor's results.

### A Refused Call

A call can be refused for the shape of its input (`Invalid input: …`, before it
reaches the editor) or by its tool (an `{ error }` result). The model then makes
it again, and for a long input (a composition's source) that means writing
thousands of characters anew to change one property.

So the error of a refused call whose input is over 2,000 characters ends with
one more line, which names a handle (`r1`, `r2`, …):

```
To fix this without sending the whole call again: retry_tool_call with call "r1" and only what changes.
```

`retry_tool_call` is a server-side tool. It takes the handle and what changes:

- `set`: new values of properties, by their path (property names joined by ".",
  an item of a list by its number). A property that isn't there is added.
- `edits`: replacements of text inside a string property (`path`, `old_string`,
  `new_string`, `replace_all`), by the rules of `edit_composition`'s edits.

The server takes the refused call's input from the conversation, applies the
changes, and makes the call as if the model had made it: the edit mode's check,
the check of its shape, the approval if the tool asks for one, and the tool
itself. The editor gets a `tool_call` of the tool, so the panel shows the tool,
and the call's result is the retry's result. The conversation keeps the retry as
the model wrote it.

- Changes that don't apply run nothing: the error names each of them, and the
  handle stays good.
- A retry that is refused too gets a handle of its own. The input it made is
  kept with its result (and never sent), so that the next retry changes that.
- Without `set` and `edits`, the call runs again as it was: for a refusal that
  wasn't about the input.
- A call that a tool refuses since the user may not do what it asks
  (`{ error, denied: true }`) gets no handle: no change of the call can make it
  succeed, and the model would try. The editor sends `denied` with the call's
  error, and the server records the error as it is.
- A handle is good as long as the conversation has the call: not after a summary
  (see [The Context Ceiling](#the-context-ceiling)), and not for a call that a
  retry of the user's message removed. Handles are numbered through the whole
  conversation, so none names two calls.
- A call that the user stopped gets none.

### Changes of the Page

The editor isn't locked while the agent works (only while suggested texts wait
for approval and while a change is saved), and the user edits the page between
two messages. The model's earlier reads stay in the conversation as they were,
so the editor tells the server what changed without the agent, and the model
gets it as a note:

- With every `start` and every `tool_result`, the client sends `pageChanges`:
  what was done and what was undone since its last report, read from the
  editor's history. Per change the history's label and the paragraph, where the
  history knows one. A `tool_result` has what changed until the call ended, so
  also what the user did while a text was written or a question waited for its
  answer. What the agent saves itself (`ctx.applyMutation`, see
  [Custom Tools](/modules/agent/custom-tools#interactive-component-tools)) isn't
  reported. A report names 20 changes that were made and 20 that were undone at
  most. The note says how many more there were ("and 7 more changes"), and then
  that what was read of the page may be outdated.
- The server records a note: "The user changed the page since your last
  response: "Edit" on paragraph …. What you read of this paragraph before is
  outdated." With a message, the note stands before it; with tool results, after
  them.
- The place of the last report is stored with the conversation. When a
  conversation is restored, what changed since is reported as changes "that this
  conversation doesn't show": they may be the user's, another session's, or a
  turn's that was interrupted.
- When the history no longer has the entry of the last report (changes were
  undone and others made, or all of them published or discarded), the note says
  only that.

A tool that writes on top of an earlier read should still check that read itself
(`update_composition` checks the version it was written from): the note tells
the model, it doesn't stop a write.

### Retry and Edit

The server answers a `start` with `prompt_recorded`: the id of the user's
message in the conversation, which the client stores with its copy of the
message. A retry or an edit sends a `start` with `replaces: <id>`. The server
removes that message and everything after it, then records the new one, so a
message is never in the conversation twice. The editor restores the page's
history to where it was when the message was sent, if it can still be reached.
The retry of an error retries the user's last message in the same way. A plan
that the removed messages began or worked on is what it was before them.

A message from before a summary (see
[The Context Ceiling](#the-context-ceiling)) offers neither: the server has no
entry of it, and the page can't go back behind what the summary tells. The retry
of an error sends such a message once more, as a new one, and takes nothing
back.

### Images

The user can paste images into the input or drop them onto the panel, ten per
message at most. The agent looks at them; it can't put them on the page.

- **In the browser,** an image is scaled to 2,576 pixels on its longer side, the
  most that current models look at, and encoded as JPEG, whatever it was: a
  screenshot of a large screen has about 0.4 MB then, and no image more than 2.4
  MB. That also removes a photo's metadata, such as where it was taken. What the
  browser can't read (HEIC in most of them) isn't attached, and a message says
  so.
- **The conversation holds a reference,** never the image: a block with its
  SHA-256 as the id, its width and its height. What is stored stays small.
- **The bytes** go to the server ahead of the message (`image`, then `start`),
  and from there to the model's provider with every request of the conversation.
  The server keeps them in memory while the connection is open. It accepts only
  bytes that fit their id.
- **They are kept in the user's browser,** in a database (IndexedDB) of the
  site, so that a stored conversation still has them after a reload: until the
  user deletes the conversation there, and for 30 days at most. The backend
  never gets them. They're only kept when the adapter implements
  [`agentConversations`](/modules/agent/adapter#agentconversations).
- **An image can be lost:** in another browser or on another device, after the
  browser's data was cleared, or when the browser removes it (Safari does after
  seven days without a visit). The panel says so in its place, and the model
  reads that an image was there. An image that was lost once stays lost in its
  message: the history isn't rewritten when it turns up again. A retry of the
  message then shows it to the model again.
- **A summary replaces images too:** the model describes what it still needs of
  them (see [The Context Ceiling](#the-context-ceiling)). Only those of the
  message that the model is working on stay. With more than 90 images, or more
  than 32 MB of them (as they are sent, base64-encoded), a conversation is
  summarised whatever its size: providers limit the images of a request, and the
  server has them in memory. If the summary fails, what is over the limit is
  lost.

A site on `http` (other than `localhost`) takes no images: the browser only
computes the id on a secure origin. Neither does the panel when the default
model has [`images: false`](/modules/agent/configuration#models).

**A tool's result can have images too,** four at most: the screenshots of
`take_screenshot` (below). The user sees them in the tool's row, small, and a
click shows one large. They are images of the conversation like the user's: the
conversation names them, the bytes go to the server ahead of the result (`image`
messages, then `tool_result`) and are kept in the browser, and all of the above
holds for them. The model gets them with the result, before its text, each after
a line that numbers it ("Picture 1:"), which is how the text refers to them. A
result that is an error has none.

One thing differs: such an image arrives in the middle of a turn. When the
conversation has no room for it (the 90 images or the 32 MB), it is lost, and
the conversation is summarised before the next request so that the next one has
room. If that summary fails, the turn goes on without it.

### Screenshots of the Page

`take_screenshot` lets the agent look at the page: at a layout it changed, at a
table on a phone, at the section that a user describes by where it is. The
[composition](/modules/composition/) skill has the agent look at a composition
it wrote.

- **What it shows** is the page as a visitor sees it, with the changes of the
  editing session, published or not: the editor's preview, in a window of the
  size of a phone (390 × 844 px), a tablet (768 × 1024 px) or a desktop (1280 ×
  900 px). With a paragraph, the window is scrolled to it.
- **A picture per device.** Several screens of a device are one picture, side by
  side, each one window further down the page: up to six of a phone, three of a
  tablet, two of a desktop. A picture is then no wider than 2,576 pixels, and
  `skip` continues further down.
- **The result's text** says which paragraphs each screen shows and where, how
  tall the page is, and what the tool measured: content that is wider than the
  window, and what it couldn't draw. A paragraph that the page hides or makes
  fully transparent (an image under the one that a slider shows) isn't listed,
  unless it was asked for. A device that has no picture of what was asked for (a
  paragraph that the page only shows on a desktop, a page that is shorter there)
  is named with the reason, beside the pictures of the others.
- **In the editor's tab.** The browser draws the preview, in a frame that nobody
  sees, into a canvas (the browser's "HTML in canvas" API). Nothing leaves the
  browser but the pictures, which go to the model's provider with the
  conversation.

What it needs, and where it ends:

- **A Chromium browser from version 157.** Every user has the tool, since a
  site's tools are the same for everybody (see
  [The System Prompt and the Tools](#the-system-prompt-and-the-tools)). In
  another browser the call is refused, and the agent tells the user.
- **The tab in the foreground:** a browser paints nothing in a background tab.
- **Images of another origin need CORS.** The browser leaves out what the page
  may not read: an image from another host without the `crossorigin` attribute
  and the host's `Access-Control-Allow-Origin` header, and every embedded frame
  of another origin (a video, a map). Their place is blank in the picture, and
  the result says how many there were. Visitors see them as before. If your
  images come from an image service on another host, give your `<img>` elements
  `crossorigin="anonymous"` and have the service send the header.
- **It can't click.** A closed accordion, another tab or a dialog isn't in the
  picture; animations are shown at their end. A header that stays at the top of
  the window covers what scrolls under it, as for a visitor.
- **A call takes 20 seconds at most.** A page that needs longer gives the
  pictures that were ready, or an error.
- **The newest models see a picture as it is.** Claude models from 4.7 on look
  at up to 2,576 pixels along an image's longer side. Earlier Claude models
  scale a picture of several screens down first (to 1,568 pixels), and other
  providers have limits of their own: small text is then hard to read. The
  pictures were only tried with Claude's newest models.

With [`images: false`](/modules/agent/configuration#models) the agent has no
such tool.

### The Context Ceiling

Since nothing is shortened along the way, a conversation only grows. When a
request took more of the model's context than the module's
[`contextCeiling`](/modules/agent/configuration#contextceiling) (150,000 tokens
by default), the conversation starts again from a summary of itself:

1. The server sends the conversation once more, with the same system prompt and
   tools and one more message at its end, which asks the model for a summary to
   go on from. The request reads the cache like any other. The editor shows that
   the conversation is being summarised (`summarising`); none of the summary's
   text is shown.
2. The conversation's messages are replaced by one: the summary, a running plan
   and how far it is, and the editor's state. The skills and tools that were
   loaded are loaded again after it.
3. The client is told (`conversation_summarised`) and marks the place. The user
   keeps reading the earlier messages, but can't retry or edit them: the server
   has only the summary.

What the request took is what the provider counted (its input, read from the
cache or not), not an estimate.

- **Where:** before the user's next message is recorded, or between two requests
  of a turn, when the model is in the middle of its work. Then the user's last
  message stays as they sent it, after the summary: its text, its images and
  what was selected. It's still a message of the user and not a part of the
  summary, so it also stays when the same turn is summarised again. The model is
  told to go on. A response and the results of its calls are never separated.
- **A summary that fails** (or is stopped) leaves the conversation as it was.
  The error is shown, and the next request asks again. A summary that the
  provider declines has failed too: what it wrote is a part of a summary at
  most.
- **A conversation that begins near the ceiling** (a long system prompt, a
  pasted document) isn't summarised with every request: only once it has also
  doubled since its first request, or its first after the last summary.
- **Each summary loses what it leaves out.** The model is told so, and to read
  again what it needs from the page. A lower ceiling means more summaries.

### The Model's Thinking

The Claude models from 5.5 on (and Fable and Mythos from 5.1 on) think before
and between what they write, and bind what they thought to the request: a
thinking block is valid only after the system prompt, the tools and the messages
it was produced after. The server asks such a model to think as much as it needs
to (adaptive thinking), in the loop and in the request for a summary. Routing
and the field edit streams don't ask. How much that is depends on the model's
effort, which a project can set ([`effort`](./configuration#models)): every
request of a conversation is sent with the same one, since another level can
miss the provider's cache.

- **Kept and sent back.** A response's thinking blocks are recorded with it, as
  the provider returned them, and sent back in their place with every later
  request: the model keeps the reasoning behind its earlier calls. Their text is
  empty (the block's signature holds the thinking), and none of it is shown to
  the user. OpenAI's reasoning items are kept in the same way. A request to
  another provider than the one a block came from leaves it out.
- **Thinking that nothing follows** (a response that was stopped or cut off
  right after it) isn't recorded.
- **Left out when the beginning changed.** When a restored conversation gets
  another system prompt or other tools than it was stored with (see
  [Conversation Persistence](#conversation-persistence)), the thinking of its
  responses so far is no longer valid. It's left out of every request from then
  on, and what the model thinks from there is sent back as ever. The
  conversation keeps the blocks; the transcript shows what is sent.
- **When the provider refuses it** (a 400 that says a thinking block "is bound
  to a different conversation", or that it isn't what the API returned): a
  request changed something that an earlier one had sent, which is an error of
  the server to fix. The thinking so far is left out and the request sent once
  more; the error is logged, and the transcript marks the request as `stripped`.
  Where the agent's mock is enabled, every request asks the API for this error
  (`prefix_mismatch_behavior: "error"`; without it, some models let such a block
  pass), and the error is shown instead: the retry of the message then goes out
  without the thinking.

## Prompt Caching

A provider's cache reads the beginning of a request that is the same as an
earlier request's: the tools, then the system prompt, then the messages. Since
none of them changes within a conversation, every request reads all of the one
before it from the cache.

System prompt sections are ordered so that conversations share a beginning too,
by their [scope](./custom-prompts#scopes): what more conversations share stands
before what fewer share.

1. **The tools.** The same for every conversation of a site: the editor names
   them by what the site has, not by the page or by what the user may do, and no
   definition is written from the page.
2. **The `site` sections** — written from nothing of the page (the rules, how a
   page is built, the list of tools to load)
3. **The `skills` section** — the list of the page's skills, shared by the pages
   with the same skills
4. **The `pageType` sections** — written from the page's type, not from which
   page it is (the paragraph types, fragments and search tabs), shared by the
   pages of a type
5. **The `page` sections** — written from the page itself (its UUID, its fields,
   its source language)

Cache breakpoints are where each of the first three scopes ends, and on the last
message: four, which is as many as a request may have. For Anthropic, these are
explicit `cache_control` markers. For OpenAI, the stable prefix enables
automatic prefix caching.

A provider writes its cache only at a breakpoint. So the page's own sections,
which no other page could read, stand after the system prompt's last one: they
are cached with the messages, and each conversation writes them with its first
request.

So another conversation on the same page, or on another page of its type, reads
everything up to the page's own part from the cache, one on another type of page
with the same skills everything up to the type's part, and one on any page of
the site, by any user, the tools and the site's sections. What ends that: a tool
whose `isAvailable` depends on the page or the user, and a section that has
something its scope doesn't give it another way than its context (a `site`
section something of the page, a `pageType` section the page's UUID).

The system prompt's breakpoints are kept for an hour, the one on the last
message for five minutes. An editor often opens the next conversation more than
five minutes after the last one, and an hour keeps what conversations share
until then; the messages are only read by their own conversation, while it is
worked on. A read renews an entry. What is written for an hour costs more than
what is written for five minutes: the cost the UI shows counts each at its price
(`pricing.cacheWrite1h` and `pricing.cacheWrite`).

## Conversation Persistence

When the adapter implements `agentConversations`, conversations can be saved and
restored:

- After each turn, the server sends a `conversation_state` snapshot: its state
  as one string (`state`, compressed) and an HMAC of the whole string (`hash`)
- The client stores both as they are and sends them back to restore the
  conversation. Only the server reads the string, and only when the hash fits:
  the model never sees a history that the client changed
- The client saves what its panel shows alongside (`clientState`). No hash
  covers it: it's what the user's editor saved, and a conversations admin that
  shows it shows the user's version. The editor renders it as text and sanitised
  markdown; don't derive anything from it
- Nothing of what is stored has the conversation's images, only their ids: the
  bytes stay in the user's browser, which sends them ahead of a restore (see
  [Images](#images)). The conversations admin shows that an image was there
- The whole conversation is stored, as it was sent to the model: a restored
  conversation goes on where it stopped, with the plan that ran. The server
  sends `conversation_restored` and a `plan_update`
- The system prompt and the tools aren't stored: they're built anew with the
  restored conversation's next message. The state has their hash, so the server
  knows whether they're still the same. If they aren't (a deploy, another model,
  other permissions), the provider's cache has nothing of the conversation, the
  transcript marks the request as `rebuilt`, and what the model thought so far
  is left out from then on (see [The Model's Thinking](#the-model-s-thinking))
- A tool that the conversation names (a call, or a result that loaded it) and
  that the page no longer has is still declared, deferred and as "no longer
  available": the API refuses a result that refers to an undeclared tool. The
  system prompt doesn't list it, `load_tools` doesn't know it, and a call to it
  is refused
- The server refuses a restore with a reason
  (`conversation_restore_failed.reason`). The client deletes the stored
  conversation (`agentConversations.delete`) only when nothing could ever
  restore it:

  | Reason       | When                                                           | The stored conversation |
  | ------------ | -------------------------------------------------------------- | ----------------------- |
  | `busy`       | The agent works on the conversation that is open               | kept                    |
  | `signature`  | The hash doesn't fit: another secret, another environment      | kept                    |
  | `newer`      | A newer version of the module stored it (a deploy rolled back) | kept                    |
  | `unreadable` | An earlier version stored it, or it's broken                   | deleted                 |

  Nothing of the string is read before its hash fits

- When a save fails (`upsert` throws or returns `false`), a message tells the
  user. Nothing is retried: the next turn's end saves the whole conversation
  again
- The server reads a state of up to 64 MB (uncompressed). It's a limit for what
  the server unpacks, far above any conversation: one at the default context
  ceiling has about 600 KB

## Built-in Tools

Most tools are lazy: the system prompt lists them, and the LLM loads them with
`load_tools` before it uses them (or a skill or prompt loads them).

### Query Tools

| Tool                          | Description                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------ |
| `find_paragraphs`             | Find paragraphs matching filters (bundle, structure, content, options)               |
| `search_text`                 | Search the paragraphs' texts: a match per field, with its whole text where short     |
| `get_selected_paragraphs`     | Get the paragraphs the user selected                                                 |
| `get_paragraphs_in_viewport`  | Get the paragraphs visible in the viewport                                           |
| `get_child_paragraphs`        | Get all child fields and paragraphs of the page or a paragraph                       |
| `get_paragraph_context`       | Context of one paragraph: parent chain, siblings, children, content fields, options  |
| `get_content_fields`          | Get the content fields (text, media, links) of paragraphs                            |
| `get_paragraph_options`       | Get the available options and their current values                                   |
| `get_bundle_info`             | Which paragraph types can be added to a field                                        |
| `get_page_structure`          | The page as a tree of paragraphs, fields and content previews                        |
| `get_all_page_content`        | Every paragraph with its own text and what it shows, nested as on the page           |
| `get_source_language_texts`   | In a translation: the source language's texts, each beside its translation           |
| `get_referenced_entities`     | The entities (media, nodes, terms) that paragraphs reference                         |
| `get_all_fragments`           | Get all available fragments                                                          |
| `get_mutation_history`        | Get undo/redo history information                                                    |
| `get_page_issues`             | What the page's analyzers flag: every check of the "Analyze" panel                   |
| `get_readability_issues`      | The texts that are hard to read, by field: the start of a fix                        |
| `take_screenshot`             | Pictures of the page as visitors see it, on a phone, a tablet or a desktop           |
| `check_readability_for_texts` | Readability scores for given texts                                                   |
| `search_content`              | Search content items in a content search tab                                         |
| `search_media`                | Search the media library                                                             |
| `select_media`                | Let the user pick from media items                                                   |
| `search_templates`            | Search available templates                                                           |
| `search_reusable_paragraphs`  | Search reusable paragraphs from the library                                          |
| `ask_question`                | Ask the user a question with options to pick from, each with an optional description |
| `web_fetch`                   | Fetch and extract content from web pages (`allowedFetchOrigins`)                     |

### Mutation Tools

| Tool                            | Description                                                    |
| ------------------------------- | -------------------------------------------------------------- |
| `add_paragraphs`                | Add one or more new paragraphs (supports nested children)      |
| `add_media_paragraph`           | Add a paragraph using a media item                             |
| `add_content_search_paragraphs` | Add a paragraph using a content search result                  |
| `add_reusable_paragraph`        | Add a reusable paragraph                                       |
| `add_fragment`                  | Add a fragment                                                 |
| `add_template`                  | Add a template                                                 |
| `delete_paragraphs`             | Delete one or more paragraphs                                  |
| `duplicate_paragraphs`          | Duplicate paragraphs with all children                         |
| `move_paragraphs`               | Move paragraphs to a different parent field                    |
| `swap_paragraphs`               | Swap positions of two paragraphs                               |
| `rearrange_paragraphs`          | Reorder paragraphs within a field                              |
| `update_text_fields`            | Update text in several fields at once                          |
| `delegate_text_rewrite`         | Rewrite, translate or generate texts, streamed (see `/stream`) |
| `auto_translate_paragraphs`     | Translate paragraphs with the backend's translation service    |
| `mark_translations_up_to_date`  | Clear the mark of an outdated translation, when the user asks  |
| `set_paragraph_options`         | Set options on paragraphs                                      |
| `replace_media_field`           | Replace media on an existing paragraph                         |
| `replace_content_search_item`   | Replace a content reference                                    |
| `detach_reusable_paragraph`     | Detach library paragraphs to create editable copies            |
| `go_to_history_index`           | Navigate to a specific point in undo/redo history              |

### Server-side Tools

These tools are handled entirely on the server:

| Tool                 | Description                                          |
| -------------------- | ---------------------------------------------------- |
| `load_skills`        | Load up to three skills, with the tools they need    |
| `load_tools`         | Load lazy tools                                      |
| `create_plan`        | Create a multi-step plan for user approval           |
| `complete_plan_step` | Mark the current plan step as done, get the next one |
| `retry_tool_call`    | Make a refused call again with changes               |

A conversation has each of them from its first request or not at all. Only
`load_tools` can be missing: with a provider that defers no tools, or on a site
without a lazy tool. `create_plan` takes at least two steps, and
`complete_plan_step` refuses a step that no tool has worked on.

Neither `load_skills` nor `load_tools` names in its definition what there is to
load: the system prompt lists the page's skills and the tools to load, and both
take any name. So every page of a site has the same tools, also where the pages'
skills differ, and they share the tools in the provider's cache. A name that
isn't a skill or a tool is answered in the result (`not_found`, or an error when
nothing was loaded, which names the page's skills).

## Built-in Skills

| Skill                              | Description                                                                                                            |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `rewrite-and-translate`            | When to write a text and when to delegate it, that a rewrite keeps to what the text says, and how the user approves it |
| `assess-and-fix-readability`       | How to find the texts that are hard to read, and fix them                                                              |
| `from-library-reusable-paragraphs` | What can be changed of a paragraph from the library, and how                                                           |
| `adding-new-paragraphs`            | How to nest new paragraphs, fill their fields and place them                                                           |

A skill loads the tools that its usual task takes, and names the others in its
text: a tool's definition is read with every later request of the conversation,
called or not.

## The Composition Module's Tools

With the [composition module](/modules/composition/), the agent has the skill
`composition` (bespoke sections no paragraph type offers) and six more tools.
Every user has them. Without the permission to write compositions (the adapter's
`write_compositions`), the guide and the three tools that write refuse the call
and say so, and the two that read answer. The skill also loads `take_screenshot`
and has the agent look at a composition once it's written, on the desktop and on
the phone (see [Screenshots of the Page](#screenshots-of-the-page)):

| Tool                    | Description                                                                                                                |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `get_composition_guide` | The guide: what a composition may hold, the paragraphs it places, the CSS rules, the design tokens, the site's conventions |
| `get_composition`       | A composition's source, its version and its texts                                                                          |
| `get_composition_html`  | The rendered HTML of the paragraphs a composition places                                                                   |
| `create_composition`    | Add a composition (editing mode only)                                                                                      |
| `edit_composition`      | Replace parts of a composition's source, in one call (editing mode only)                                                   |
| `update_composition`    | Replace a composition's whole source, from its current version (editing mode only)                                         |

## The Charts Module's Tools

With the [charts module](/modules/charts/agent), the agent has the skill
`charts` and seven more tools:

| Tool                        | Description                                                        |
| --------------------------- | ------------------------------------------------------------------ |
| `get_chart_data`            | A chart's type, categories, series, colours, footnotes and options |
| `get_chart_type_options`    | The options a chart type takes                                     |
| `create_chart`              | Add a chart (editing mode only)                                    |
| `update_chart`              | Change properties of a chart (editing mode only)                   |
| `get_advanced_chart_config` | The ECharts option object of an advanced chart                     |
| `create_advanced_chart`     | Add a chart from an ECharts option object (editing mode only)      |
| `update_advanced_chart`     | Replace an advanced chart's option object (editing mode only)      |

A module adds its tools, skills, prompts and system prompt sections from a
`blokkli/` folder of its own, which it registers with blökkli (`blokkliDirs`).

## Error Types

| Error Type       | Cause                           |
| ---------------- | ------------------------------- |
| `authentication` | Invalid API key (401)           |
| `rate_limit`     | Too many requests (429)         |
| `overloaded`     | Service overloaded (529/503)    |
| `not_found`      | Invalid model or endpoint (404) |
| `bad_request`    | Malformed request (400)         |
| `connection`     | Network/connection failure      |
| `unauthorized`   | No token, or a refused one      |
| `unknown`        | Unclassified error              |
