# A rejected plan's reason

**State: decided, built and checked with the model on 2026-12-28 (run
`plan-reject`, three conversations). After the first check: a rejection with a
reason always leads to a new plan (Jan), built and checked the same day. Nothing
open.** From the model test's open decisions ("A rejected plan's reason: the
question after it is a guess"). Jan picked it as the next entry, and asked for
mockups before anything is built: "this is primarily a UI/UX issue".

## The problem

A plan waits for the user's answer with one green button, "Accept plan". The X
in the card's header rejects it, and the rejection carries nothing: the model is
told "The user rejected the plan. Ask what they would like to change." It then
asks with options that it has to guess. In the model test (case 20, both runs)
none of the four options had the user's reason, and the question was dismissed
for a message: one request and one dialog for nothing.

## What the code has

- **The panel:** `Panel/Plan` is a `ToolCard` with the steps and "Accept plan".
  The card's X (`@cancel`) sends `plan_reject`. The panel's textarea is hidden
  while a plan waits (the turn is running), and the row below it stays: more,
  new conversation, stop.
- **Three answers** (`PlanAnswer`): `approved`, `rejected` and `stopped`.
  `create_plan`'s handler waits for one and returns it as the call's result.
  - `rejected`: the result says to ask, and the turn goes on with a request.
  - `stopped` (the stop button): the result says that the user stopped before
    they answered, the turn ends, and the model is asked nothing.
- **The loop ends a turn itself** in two cases only (`endTurn`: responses that
  get nowhere). A server tool's result can't end one.
- **No E2E spec rejects a plan.** `plan.test.ts` approves one.

## The look (decided)

Decided on mockups in the styleguide, which are removed again (Jan: "You can
remove the mockup and plan the implementation").

Three were drawn: a reply in the panel's own input that rejects, a choice of
three options with one button, and two buttons with a field for the reason. Jan,
2026-12-28: the third ("yes C sounds like the way to go"), and then, on the
mockup:

- "Accept plan", green and as wide as the card, as it is.
- A separator below it ("maybe add a separator before the reject row").
- The field for the reason: a textarea, "What should change? (optional)", always
  there and never required. Two rows while it's empty ("I'd make the textarea 2
  or 3 rows tall"; the variant he then chose had two), growing with its text.
- "Reject" below the field, red and as wide as the card ("Maybe the button
  should be below, because it looks a bit busy"; "yes I would make it
  fullwidth").
- Enter in the field is a new line, not a submit ("since this is a regular
  textarea (not the conversation input), I'd not make pressing Enter submit
  it").
- The X in the card's header goes, and so does the row below the input while a
  plan waits (more, new conversation, stop).

## The behaviour

As recommended in the open points below. Jan, 2026-12-28: "yes, two rows. and
yes, go for your recommdations".

1. **"Reject" with a reason:** the model gets the reason with the rejection and
   goes on in the same turn. No question in between.
2. **"Reject" without a reason:** the plan is gone and the turn ends. The model
   is asked nothing, and reads with the user's next message that the plan was
   rejected.
3. **The conversation says what happened:** a row for the rejection, with the
   reason under it.

## Open points

1. **A rejection without a reason.**
   - **A, the turn ends.** Recommended, and what the mockup says. Nothing is
     guessed, no request is made, and the input is free at once. It is what the
     stop button does today, with a result that says "rejected" in place of
     "stopped". Needs a way for a server tool's result to end the turn.
   - **B, the model answers once,** told not to ask with `ask_question`. A
     sentence like "the plan is dropped" for a request of one to two seconds.
   - **C, as today:** the model asks what to change.
2. **What the model is told with a reason.** Recommended, as the call's result:
   `approved: false`, the reason in a field of its own, and "The user rejected
   the plan and said what should change. Go on from that: a new plan, or the
   work without one if it no longer needs a plan. Don't ask what to change."
   Words the model reads: checked with case 20.
3. **How the rejection shows in the conversation.**
   - **A, a notice** in the look of the user's own actions (as "stopped" has
     it): "Plan rejected", the reason below it. Recommended. It isn't a message
     of the log, so it offers no retry and no edit.
   - **B, the reason as a message of the user.** Reads naturally, and looks like
     something that can be edited and sent again, which it can't.
4. **What goes while a plan waits:** the X, and the whole row below the input
   (more, new conversation, stop), as Jan proposed. Recommended. What follows: a
   new conversation and the list of past ones take a "Reject" first, and the
   turn can't be stopped apart from that. The banner of a lost connection stays.
5. **Text in the field, and then "Accept plan".** Recommended: the text is
   ignored. The field belongs to "Reject", which the separator shows. The other
   way, an approval with a remark, would run a plan that isn't the one the user
   read.
6. **The reason's length.** Recommended: 2,000 characters, refused by the server
   above that: everything a client sends has a limit.
7. **The check, by Jan:** case 20, with its steps changed: reject with "Lass die
   Preise, wo sie sind." in the field. To see: a new plan without the prices'
   step and without a question. And one rejection without a reason: the turn
   ends, and the next message goes on from there.

## The implementation

Three phases, each with its specs first. One commit at the end.

### 1. The server

- **The message** (`shared/types.ts`): `plan_reject` takes `reason: string`,
  optional, at most `MAX_PLAN_REASON` (2,000) characters. A longer one fails the
  message's schema, as every invalid message does.
- **The answer** (`server-tools/index.ts`): `PlanAnswer` becomes an object,
  `{ kind: 'approved' | 'stopped' }` or `{ kind: 'rejected', reason }` (the
  reason trimmed, null when empty). `Session.rejectPlan(reason)` resolves it;
  `server/agent.ts` passes the message's reason.
- **`create_plan`'s result:**
  - with a reason: `approved: false`, `reason`, and the sentence of open point
    2;
  - without one: `approved: false`, "The user rejected the plan and gave no
    reason. The turn ends here: they say what they want with their next
    message.", and the result ends the turn;
  - stopped: as it is.
- **A result that ends the turn:** `ServerToolResult.endsTurn`, read by the loop
  where it takes a server tool's answer. After the response is recorded (with
  its other calls' results, which ran), the loop sends `done` and makes no
  request. No value of `TurnEnd` for it: the panel has its notice from the
  click.
- **Specs** (`Session/index.spec.ts`): a rejection with a reason (the result has
  it, the next request goes out); one without (no request after it, `done`, no
  plan, and the user's next message goes on without a rewrite of the request
  before); a reason over the limit.

### 2. The panel

- **`Panel/Plan`:** no X (`hide-cancel` always). While the plan waits: "Accept
  plan", the separator, the field (`FlexTextarea` without its submit on Enter,
  which also keeps the editor's shortcuts from the keys typed in it;
  `maxlength`), "Reject" (`bk-scheme-red`, small, as wide as the card). It emits
  `reject` with the field's text. Hooks: `agent-plan-reason`,
  `agent-plan-reject`.
- **`planProvider.reject(reason)`** sends the message and adds the notice.
- **The notice** `plan_rejected`: in `conversationNoticeSchema`, with the notice
  item's new optional `text` (the reason; a stored conversation has it). Shown
  as the user's own action, a row like "stopped" ("You rejected the plan."),
  with the reason below it.
- **The input** (`Panel/Input`): a new prop for a plan that waits; its row of
  buttons isn't rendered then. The textarea is hidden already.
- **Texts** in four languages: the placeholder, the notice. "Reject" has one
  (`aiAgentReject`).
- **The styleguide:** the plan's entry shows the new card, the conversation's
  entry the notice with and without a reason.

### 3. E2E, docs, the model test

- **`plan.test.ts`:** a rejection with a reason (the row is gone while the plan
  waits, the transcript's result has the reason, the notice shows it, the
  script's next response plays) and one without (the turn is over, the script's
  next response plays for the next message only).
- **`new-conversation.test.ts`,** "leaves nothing of a plan that waited for its
  approval": the button it clicks is no longer there while a plan waits. The
  case rejects first. That a session's successor leaves a waiting plan behind
  stays covered where the connection is lost with one (`connection-loss`).
- **Docs and skills:** the plan's part of `architecture.md`, the agent skill's
  "Plan System", the hooks in the E2E skill.
- **The model test:** case 20's steps (reject with "Lass die Preise, wo sie
  sind." in the field) and what it expects.
- `bun run verify`, the agent's E2E specs, one commit.

### Changed after the validation

The Plan agent read the plan against the code (2026-12-28). What it found, each
checked in the code, and what the build does instead:

- **The end of the turn sends `done` without a text.** With the response's text
  in it, the panel would show a sentence before the plan a second time, after
  the notice: it only compares with the last item.
- **The calls of the response after the rejected plan aren't made.** The loop
  goes on reading the response's blocks after `create_plan`'s answer, so a write
  that came with the plan would run after its rejection. That is so today too.
  Such a call gets an error ("not made: the user rejected the plan"), for a
  rejection with a reason as well.
- **The row goes while a plan waits and the agent works,** not while a plan
  waits: a lost connection leaves the plan in the panel until the conversation
  is restored, and the row's buttons say that the agent isn't ready. The card's
  buttons are disabled then.
- **The notice comes with the server's answer,** not with the click: the message
  that takes the plan back says that it was rejected, and why. A click whose
  message never arrives, or a second one, would otherwise leave a notice for a
  rejection that didn't happen.
- **The notice's field is `reason`,** not `text`: the notice's component has a
  `text` of its own. A tool's row gets a second line for it.
- **The panel's own textarea gets a hook of its own** (`agent-input-text`): the
  reason's field sits in the same box, where the specs and the model test's
  panel look for "the textarea".
- **The limit is the message's schema's,** so its spec is of the schema. The
  panel cuts the reason to the limit before it sends it: a refused message would
  leave the server waiting and the panel free.
- **`new-conversation.test.ts`'s case goes,** in place of being rewritten: after
  a rejection nothing waits. The session's side is the loop's spec ("a new
  conversation while a plan waits").
- **The steps scroll from 40% of the window's height on,** as while a plan runs
  (60% before, with one button below): the panel's footer can't be scrolled.
- **The model test:** case 20's reason stays a step of the kind "prompt", by
  which the panel finds the case in a stored conversation.

### What changes for a user beside the new field

- While a plan waits there is no stop, no new conversation and no list of past
  conversations: "Reject" comes first. Before, each of the three worked with a
  plan waiting. (A list of past conversations that was open before the plan came
  stays open.)
- A rejection without a reason no longer gets a question from the agent.

## Not known

- Whether the model makes a plan again after a reason that makes one unnecessary
  ("nur die Einleitung kürzen"), or works without one.
- How often editors reject a plan at all: the production project's conversations
  rarely have one.

## Built

2026-12-28, in one commit, as planned and as the validation changed it.

- **The server:** `plan_reject` has an optional `reason` (`MAX_PLAN_REASON`,
  2,000 characters). `create_plan` answers a rejection with a reason with
  `PLAN_CHANGES` and the reason, and one without with `PLAN_REJECTED`, which
  ends the turn (`ServerToolResult.endsTurn`). Either way the response's calls
  after the plan aren't made (`cancelsLaterCalls`). The `plan_update` that takes
  the plan back says that it was rejected, and why.
- **The panel:** the plan's card has "Accept plan", a rule, the field (two rows,
  Enter is a new line, up to 150px) and "Reject", and no X. The input's row of
  buttons isn't rendered while a plan waits and the agent works. The notice "You
  rejected the plan." is a tool's row with the reason as its second line. The
  field is emptied with the rejection (the next plan can come before the card
  has left).
- **A second click does nothing:** the server answers the first, and the notice
  is the server's. So the buttons aren't disabled after a click, which the
  validation had asked for with a notice at the click.
- **The model test:** case 20's reason goes into the plan's field (the panel's
  button writes it there while a plan waits), and its expectation is no
  question.

### Checked

- The loop's new cases failed against the unchanged code (5 of 6), and pass. The
  E2E cases were written with the panel's change: they weren't seen failing.
- `bun run verify`: all 12 gates.
- E2E, against the dev server: the agent's folder, 50 of 51 files in one run
  (239 tests). `tools/get_all_page_content` timed out in its setup there (it
  opens seven pages at once, beside three other workers) and passed alone (11
  tests). The model test's panel spec (`MODEL_TEST_PANEL=1`): 3 tests.

### Not checked

- **How it looks.** Nothing was looked at in a browser: the card's markup is the
  mockup's that Jan decided on, the notice's second line is new. The
  styleguide's "Plan" and "Conversation" entries have both.
- **What the model does** with the two results: Jan's check, below.

### The check with the model

On the Strandbad, the model test's conversation "A plan that is rejected" (case
20):

1. With the reason: the panel's button puts "Lass die Preise, wo sie sind." into
   the plan's field, then "Reject". Expected: no question, a new plan without
   the prices' step (or the work without a plan), nothing changed before the
   approval.
2. Without one, in a new conversation: the same prompt, "Reject" with an empty
   field. Expected: the turn ends at once, with the notice and no reply. Then a
   message ("Lass die Preise, wo sie sind."): the agent goes on from it, with a
   new plan or the work.

### The check's results

Jan, 2026-12-28, run `plan-reject`, two conversations on the Strandbad with case
18's prompt.

|            | With a reason (`124433-c18-c20`)                                                                                  | Without one (`124619-c18`)         |
| ---------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| The plan   | 3 steps: an introduction, the prices further up, a section "Mit Kindern"                                          | the same 3 steps                   |
| The result | `approved: false`, the reason, `PLAN_CHANGES`                                                                     | `approved: false`, `PLAN_REJECTED` |
| After it   | no question and no new plan: two `add_paragraphs` in one response (the introduction, the section), then the reply | nothing: the turn ended            |
| Requests   | 4 (the read, the plan, the two additions, the reply)                                                              | 2 (the read, the plan)             |
| The page   | the prices where they were, the two additions made                                                                | unchanged                          |

- **No question,** in either. That was the entry's problem.
- **Without a reason** the turn ended as built. The message after it isn't in
  the stored conversation (it was stored before): how the model goes on from a
  rejection without a reason isn't shown.
- **With a reason, the work was done without a new plan.** Jan: "the agent
  didn't present a new plan. it just did it afterwards". The result allows it
  ("or do the work without one if it no longer needs a plan"), and the system
  prompt's rule gives the same answer for what was left: two additions are "a
  few of the same kind", for which it says to make no plan. What was done is
  what the rejected plan's two other steps described, and the prices stayed.

### Open: a new plan after every rejection with a reason?

The user pressed "Reject", and the page changed without anything being approved.
The changes were the ones they had read and not objected to, but the button
didn't say that.

- **A, always a new plan.** Recommended. The result says: nothing is approved,
  make a new plan from the reason and wait for its approval before any change.
  After "Reject", the page then never changes without an "Accept plan". It costs
  a request and a click when the reason only takes a step away, as here, for a
  case that is rare (few conversations have a plan, fewer a rejected one). It is
  also the reason given above against an approval with a remark: what runs
  should be what the user read. A reason that drops the task ("lass es") needs a
  way out: change nothing and say so.
- **B, as built:** the model decides by what is left. One click less when the
  reason only removes something, and "Reject" then sometimes means "yes, but".

Either wording is one the model reads: A needs case 20 once more.

### Always a new plan

Jan, 2026-12-28: "yes" to A. Built the same day:

- **The result** (`PLAN_CHANGES`): nothing is approved, change nothing, and make
  a new plan from the reason in this turn, also when little is left to do. A
  reason that drops the task: no plan, and a sentence that nothing was changed.
  No question, as before.
- **A plan of one step is taken.** `create_plan` refused fewer than two, which
  the loop's new spec showed: a reason that leaves one change would have led to
  a refused plan. The steps' description says when one step is right (what is
  left after a rejected plan); the system prompt and the tool's description
  still say that a task of one change gets no plan.
- **Not enforced by the server:** a change of the page after a rejection is not
  refused. It is the result's words that keep the model from it, as for the rest
  of a plan's flow.
- Specs: the loop takes a new plan of one step after a rejected one and runs it;
  the E2E case rejects with a reason, gets a second plan with an empty field,
  and rejects that one without a word.

**Checked** (Jan, 2026-12-28, `125448-c18-c20` in the run `plan-reject`): case
20 with the reason in the field.

- After the rejection: no question and no change. The next response is a new
  plan, "Strandbad für Familien, Preise bleiben", with the two other steps, and
  its last step says that the prices and the texts stay where they are.
- After "Accept plan" it ran: an addition and `complete_plan_step` for each
  step, then the reply. The prices weren't moved.
- 8 requests (the read, two plans, two steps of two requests each, the reply),
  against 4 for the work without a new plan: the second plan is one of them, the
  rest is what a plan's run takes.

**Not shown:**

- Whether the model now makes plans of one step for tasks of one change: this
  conversation has no such task. The short run's first conversation would show
  it.
- A reason that leaves a single change, and one that drops the task.
- How the model goes on from the message after a rejection without a reason
  (that conversation was stored before its second message).
