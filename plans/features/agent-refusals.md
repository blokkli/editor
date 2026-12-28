# A response that the provider's safeguards refuse

**State: decided and built on 2026-12-28.** From the follow-ups ("A response
that the provider's safety classifiers refuse is taken for a finished reply").
Jan: "yes, build it as recommended". What was built and checked, and the limits:
"Decided and built", at the end. Not checked with the model: a refusal can't be
asked for.

## The problem

Anthropic's safety classifiers can decline a request. The response is a
successful one (HTTP 200) with `stop_reason: "refusal"`, without an answer or
with a part of one. The sandbox's models both do it: Claude Sonnet 5.6 (the
conversations) and Claude Haiku 5.5 (the routing and the rewrites).

Four places ask the model: the loop, the summary, a rewrite's stream and the
routing. None reads that stop reason, so each takes a refused response for a
finished one. Never seen in a conversation.

## Sources

Anthropic's docs, read 2026-12-28 ("Refusals and fallback", "Streaming
refusals", "Refusal responses", "Refusal categories", "Server-side fallback",
"Refusals and fallback troubleshooting").

- "A refusal ends the response before any output or partway through it. The HTTP
  status is still 200, so error handlers and automatic retries don’t catch it."
- "Check `stop_reason` before you read the content. On a refusal, discard any
  partial output and show the explanation or a message of your own."
- "`category` and `explanation` can be `null`, so have a message of your own
  ready."
- "The same model usually declines the same request again."
- "The declined turn affects the rest of the conversation. While it stays in the
  history, later requests to the same model keep getting refusals."
- "On a refusal, replace the partial text with a message and remove the declined
  turn from the history."
- "Don’t run a tool call from a refused response. A refusal can come after a
  complete `tool_use` block, and it then replaces `stop_reason: "tool_use"`."
  And: "Wait for the stop reason before you run a tool that changes anything."
- The summary: "When they decline it, `stop_reason` is `refusal` and there’s no
  summary, so keep the original messages."
- "**Count refusals separately:** Error rates don’t include them. Log each
  refusal".
- "**Cover every request path:** Retry handlers, background workers, subagents,
  and model calls inside your tools each need their own fallback."
- The categories: Claude Sonnet 5.6 has "All six" (`cyber`, `cryptanalysis`,
  `bio`, `frontier_llm`, `reasoning_extraction`, `general_harms`), Claude Haiku
  5.5 "All but `cryptanalysis`". "Benign work in security, life sciences,
  machine learning, and math can fall under one of the refusal categories."
- `reasoning_extraction` comes from a prompt that asks for the model's reasoning
  in its output, such as "A `reasoning`, `thinking`, or `trace` field in JSON
  output or in a tool input".

## Measured

Unit runs of the loop and of the stream's helper, with the events of a refused
response as the docs show them (scratch cases in the two specs, not kept).

- **A reply refused partway through** is recorded as the model's reply. The
  panel gets it as a finished one ("Here is how you"), without a notice.
- **A request refused before any output:** the turn ends with nothing, and
  nothing tells the user. The message stays in the log, and the next message is
  sent after it.
- **Refused after a complete call of a tool that writes:** the call ran, as
  every call does when its block is complete. The loop then went on with the
  next request.
- **Refused while a plan's step is open:** the loop sent the model back to the
  step twice. Three refused requests for one refusal, and two of the server's
  prompts in the log.
- **A summary refused partway through** replaced the whole conversation: the log
  was cut, and begins with "The user asked for two thi".
- **A rewrite refused partway through a field:** the field ends with the
  response, and its text ("A new ti") is offered as the complete rewrite.
- **A rewrite refused before any output** is a response without edits: the
  tool's result says "The rewriting produced no changes to any fields."
- **The routing** logs "Routing got no answer" with the stop reason, and nothing
  is loaded. That is right as it is.

## What the code had

- The Anthropic provider passes the stop reason on with a cast to the four it
  knows. It doesn't read `stop_details`.
- The transcript's request log has each request's stop reason.
- `response_discarded` tells the panel to remove a response's text.
- `Session.removeFrom(entryId)` removes a message of the user and everything
  after it from the log, for a retry and an edit. It sets the plan back to what
  the remaining entries recorded.
- The panel's notices (`type: 'notice'`), among them a summarised conversation,
  a lost connection, a stop and a reply that was cut off.
- No tool's input has a field for the model's reasoning.
- The loop runs a call when its block is complete, while the response still
  streams. In the stored runs of the model test, 219 of 271 responses with calls
  made one call, and 11 had a write followed by another call.

## Proposed

1. **The provider reports it:** a response's end can be `refusal`, with the
   category.
2. **The loop discards a refused response.** Nothing of it is recorded, the
   panel removes its text, the turn ends, and a notice says that the provider
   declined the request. No request follows: not for a plan's open step either.
3. **The declined turn leaves the log,** as the docs ask: the user's message and
   what followed it. The panel keeps showing it, with the notice. An edit of the
   message or a new one then starts from a conversation that the model can
   answer.
4. **A refused summary has failed:** the log stays as it was.
5. **A refused rewrite has failed:** the field it was writing isn't offered, and
   the result tells the model that the provider declined, so that it doesn't ask
   again for the same.
6. **Every refusal is logged** with its model, its category and which of the
   four requests it was. The transcript's request has the category.
7. **The mock can refuse** (an `agent` entry and a `stream` entry), for the
   specs: the loop's, the stream's, the provider's with the stream events of the
   docs, and two E2E cases (a conversation, a rewrite).

## Open points

1. **The declined turn: removed from the log, or kept with a note for the
   model.** Recommended: removed. Kept, every later message of that conversation
   is likely refused too, and the user has to know to edit the message or to
   start a new conversation. What removing costs: changes that the turn made
   before the refusal stay on the page and in the panel, and the model no longer
   knows of them. A retry and an edit have that today.
2. **Calls of a refused response.** The docs say to wait for the stop reason
   before a tool that changes anything runs. Recommended: leave it. A call that
   ran stays applied and is shown in the panel. Holding every call until the
   response has ended would make a response's changes appear together at its
   end, and changes the loop's core for a case that needs a classifier to stop a
   response after a complete call. To take up with the fallback, which needs it.
3. **A fallback model.** `fallbacks: "default"` (beta) retries a declined
   request on Claude Sonnet 5.5 inside the same request. Anthropic's docs
   recommend it. Recommended here: not now, and decide when the log shows
   refusals.
   - It never retries `general_harms` and `reasoning_extraction`, and Claude
     Haiku 5.5 has none: the handling above is needed either way.
   - What it takes: a `fallback` block that stays in its place in the log, calls
     written before it that must not run (point 2), the model's reasoning lost
     at the switch, the conversation on the other model for about an hour, and
     the tokens of each attempt (`usage.iterations`).
4. **The notice's words.** One text for every category: the API's explanation is
   English and can be missing. Proposed: "The model's provider declined this
   request, so there is no reply. Rephrase your message, or go on with another
   one."

## Not covered

- **OpenAI's refusals** have another shape. Not looked at: no key here.
- **A check with the model:** a refusal can't be asked for. The specs use the
  mock and the docs' stream events.

## Decided and built (2026-12-28)

The four open points as recommended: the declined turn is removed from the log,
a call that ran stays as it is, no fallback model for now, and the one notice
text.

- **The provider reports it.** A response's end (`message_end`) can be
  `refusal`, with `refusalCategory`: the category of `stop_details`, or null.
  Anthropic's provider reads both from the final message; the SDK keeps
  `stop_details` from the stream's `message_delta`.
- **The loop** (`Session.declineTurn`): nothing of the response is recorded,
  `response_discarded` removes its text from the panel, the turn leaves the log
  from the user's message on (`removeFrom`, as a retry does: the notes before
  the message stay, among them the language), the client gets the plan as it was
  before the message, and `done` says `ended: 'refused'`. The loop ends there,
  also with a plan's step open.
- **The panel** adds the notice `refused` ("The model's provider declined this
  request, so there is no reply. Rephrase your message, or go on with another
  one."; de, fr, it, gsw_CH), a box with the icon `block`. The message stays,
  without the id of an entry that the server no longer has: a retry or an edit
  of it replaces nothing there, and takes the page back to where it was, as any
  edit does.
- **More than was decided: the model is told what the declined turn changed.**
  The plan's first open point named the cost of removing the turn: its changes
  stay on the page, and the model no longer knows of them. The editor now starts
  its report of the page's changes again at the declined message, so the next
  message comes with them, as changes "that this conversation doesn't show".
  That is the tracker's `resume`, which a replaced message on a page that can't
  go back uses.
- **The summary** throws when its response was declined: the log stays, and the
  error is shown as for any summary that failed.
- **A rewrite's stream** ends with `error` (`refused: true`, and the tokens it
  took) in place of `done`, and doesn't close the field that was being written.
  The editor says "Fields not rewritten: 2 of 3. The model's provider declined
  the request." (`agent-rewrite-refused`), and the result tells the model: "The
  provider of the rewrite's model declined its request: its safeguards stopped
  it. … The same request would be declined again, so don't call
  delegate_text_rewrite again for them: write their new text with another tool,
  or tell the user."
- **The log:**
  `[blokkli agent] The provider declined a request (turn, model claude-sonnet-5-6, category cyber).`,
  from all four requests (`helpers/refusal.ts`). The transcript's request has
  `stopReason: 'refusal'` and `refusalCategory`, and its row shows the category.
- **The mock:** `refused: true` on an `agent` entry and on a `stream` entry.
- **Docs:** `docs/modules/agent/architecture.md` ("A Request That the Provider
  Declines", the `ended` table, the rewrite and the summary), the `agent` and
  `agent-e2e-testing` skills.

### Checked

- `bun run verify`: all twelve gates. The agent's E2E specs (51 files, 248
  cases) pass.
- Specs first, seen failing, then passing. Unit (eleven cases): the loop (a
  reply declined partway through, the next message after a declined one, a
  plan's open step, a declined response whose call ran, a declined summary), the
  stream's helper (partway through a field, before any output), Anthropic's
  provider with the docs' stream events (with and without `stop_details`), the
  mock, and the result's note for the model. E2E (five cases):
  `features/agent/refusal.test.ts` (the notice in place of the reply, the turn
  gone from the transcript, the declined message rephrased, a declined response
  whose call ran) and a declined rewrite in `rewrite-unfinished.test.ts`.
- The case of the call that ran fails without the tracker's restart at the
  declined message (tried once).

### Limits

- **A call of a declined response has run** when the refusal arrives, against
  the docs' "Wait for the stop reason before you run a tool that changes
  anything" (decided: open point 2). The user sees its row and its change, and
  the model learns of the change with the next message, not of the call.
- **The mock plays the same declined entry again** for every later message,
  since the declined response isn't one of the conversation's. That a
  conversation goes on after a declined request is the unit spec's.
- **A declined summary reads as any error:** "An unexpected error occurred.",
  with "Retry". The reason is in the server's log and the browser's console. A
  conversation over its ceiling whose summary is declined every time can't go
  on, as with a summary that fails every time: a new conversation is the way
  out, and nothing tells the user so.
- **A summary in the middle of the declined turn** was written with the turn's
  earlier responses in the history, so it tells of them. The turn is then gone
  from the log except for that.
- **The routing's loads of a declined first message** go with the turn, and the
  next message isn't a conversation's first: nothing is loaded for it. The model
  loads what it needs itself. The language that the routing found stays.
- **The rewrite's readability retries:** a retry that is declined keeps each
  field's text of the attempt before, as a retry that failed does. The model
  isn't told that a retry was declined.
- **Not known how often it happens**, or for what. The log line is there to find
  out, and to decide the fallback with (open point 3).
