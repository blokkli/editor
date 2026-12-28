# A rejected plan's reason

**State: the look is decided (Jan, 2026-12-28), as mockups in the styleguide;
the behaviour is proposed, to decide.** From the model test's open decisions ("A
rejected plan's reason: the question after it is a guess"). Jan picked it as the
next entry, and asked for mockups before anything is built: "this is primarily a
UI/UX issue".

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

Mockups: the styleguide's entry "Plan approval (mockups)"
(`sandbox/frontend/blokkli/features/styleguide/examples/PlanApproval/`, not
committed: they go when this is built).

Three were drawn: a reply in the panel's own input that rejects, a choice of
three options with one button, and two buttons with the reason's field beside
"Reject". Jan, 2026-12-28: the third ("yes C sounds like the way to go"), with
the field two or three rows tall and a separator before the row with "Reject".

- "Accept plan", green and full width, as it is.
- Below a separator: a field for the reason ("What should change? (optional)"),
  always there and never required, and a red "Reject" below it. Not beside it,
  as first drawn (Jan: "Maybe the button should be below, because it looks a bit
  busy").
- The X in the card's header goes, and so does the row below the input while a
  plan waits.

Open in the look: two rows or three for the field, and "Reject" as a small
button at the right or as wide as the card (all in the styleguide).

## Proposed: the behaviour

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

## What it takes

- **Server:** `plan_reject` takes a reason; `rejectPlan(reason)`; the answer
  carries it; `create_plan`'s two results; a result that ends the turn (a field
  of `ServerToolResult`, read by the loop after the response is recorded).
- **Panel:** the plan's card (no X, the row with the field and "Reject"), the
  input without its row while a plan waits, the notice and its schema (a stored
  conversation has it), the styleguide's entries.
- **Texts** in four languages; specs (the loop: a rejection with and without a
  reason; E2E: both, on a scripted plan); the docs and the agent skill; the
  model test's case 20.

## Not known

- Whether the model makes a plan again after a reason that makes one unnecessary
  ("nur die Einleitung kürzen"), or works without one.
- How often editors reject a plan at all: the production project's conversations
  rarely have one.
