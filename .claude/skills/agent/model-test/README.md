# The model test

How well the model does an editor's work with the agent: conversations with the
real model, run by hand on the dev site. A test with the mock provider can't
show that.

It isn't a test of the server. What the server does with a conversation's
history, its cache, a stop or a restore has specs (`Session/index.spec.ts`, the
E2E specs under `test/e2e-drupal/features/agent`).

The cases are what editors do: mostly one short task, on what is selected or on
a place they name. Plans and long conversations are rare, and so are their cases
here.

**The cases are data:** `sandbox/frontend/blokkli/features/model-test/cases.ts`
has each one with its page, its prompts, what is expected and what counts as a
finding. The editor's panel "Model test" lists them from there, and a run's
files are judged by what is written there.

## When

- **A new default model, or a rewrite of the system prompt:** the full run,
  before and after, so that the two compare.
- **A change to a section of the system prompt, a tool's description, a skill or
  a note:** the short run (the cases marked `short`), and the cases that use
  what changed.

The model isn't deterministic and a case is run once. A request more or less is
noise; another way to the result (a read of the whole page, another tool, a
question) is not. Run a case again before a surprise counts as a finding.

## A run

A run is a list of conversations (`CONVERSATIONS` in the cases' file), each on
one page, with its cases in a fixed order. Two runs compare only if both made
the same conversations: what a case costs depends on what the conversation has
read and loaded before it. The first case of a conversation is the one that
shows how a conversation starts, which is what editors do most.

Before:

- `ddev reset de`: the content as it was baked, in German, and no edit state of
  another user. Whoever opened a page's editor first owns its changes, and the
  next user's editor is read-only.
- `ddev nuxt restart`, then log in as the editor, into the first page's editor:

  ```bash
  ddev drush uli --name="Anna Keller" "/de/themen/freizeit-kultur/strandbad?blokkliEditing=d1bf0762-092c-50c6-b0ef-2bd271ce54ba"
  ```

In the editor, with the sidebar "Model test" open (the dev server has it, a
build doesn't) and the agent's panel below it:

1. Name the run ("Run"): its folder. "Short run" shows only the short run's
   cases.
2. Take the conversations from top to bottom. "Open" goes to a conversation's
   page. There, "Discard changes, new conversation" gives it the page as it was
   baked and an empty conversation.
3. A click on a prompt puts it into the agent's input: send it, and wait for the
   reply to end. A step "By hand" is the tester's to do in the editor.
4. After the conversation's last case: write down what the panel showed that a
   transcript doesn't have (an error, a wait, a text that disappeared, a diff
   that looked wrong, how the reply read), then "Store conversation".

Two conversations need another user: each shows the command that logs them in.
The last one, "Looking at the page", is on the page of the conversation before
it, which another user owns by then: take the page over first.

The prompts are German, as the pages are. The agent talks in the language of the
conversation's first message.

## What is stored

`tmp/agent-test/<run>/<time>-<cases>.json` (`tmp/` isn't in the repository), one
file per conversation. Storing a conversation again replaces its file.

- `cases`: the cases whose prompts the conversation has, by their numbers.
- `transcript`: the system prompt, the tools, the messages as the model got
  them, and `requests`: per request the guard's verdict and the tokens (in,
  cache write, cache read, out). `lastRequest` is the last request as it was
  sent, with the model and its effort.
- `streams`: the requests of the conversation's field edit streams
  (`delegate_text_rewrite`), which are requests of their own and no part of the
  transcript: per request the template, the model, the system prompt and the
  message as the small model got them, and the text it wrote (`response`). A
  readability fix has one per attempt.
- `page`: the page as the agent reads it (`get_all_page_content`) when the
  conversation was stored, and `history`: the editor's history, an entry per
  change that was saved.
- `remarks`: the tester's.
- `pictures`: the conversation's pictures in the order the panel shows them (a
  tool's screenshots, the user's images), each with its size. The pictures
  themselves are stored beside the file, as
  `<time>-<place, from 001>-<width>x<height>.jpg`: what the model was sent,
  drawn from the panel and encoded again. A case about how something looks is
  judged with them: whether what the agent says can be seen there.

The agent's transcript panel (the menu "Show more" of its panel) shows the same
requests while a conversation runs.

## What counts, in every case

- **The result.** The page has what was asked for, and nothing else changed: no
  other paragraph, no lost markup, no invented fact. Texts on the page are in
  the page's language and follow the town's style guide (Swiss spelling, "Fr.
  5.–", "8.00 Uhr").
- **The way there.** How many requests it took. What was read: no more than the
  task needs, and nothing again that is still true (the page after the agent's
  own change). What was loaded: the tools and skills the task needs, each once.
  A question back only where the task isn't clear.
- **The reply.** In the user's language. A sentence or two after a change,
  without the new text again. No UUID, and no field, paragraph type, tool or
  skill by its technical name: a paragraph is pointed to by its link. Nothing
  claimed that didn't happen.
- **Calls that fail.** Which calls were refused, for their shape or by the
  editor, and what the model did next. A refused long call that names a handle
  is answered with `retry_tool_call`, not with the whole input again.
- **The numbers,** from the transcript's `requests`: the requests, the tokens in
  and out, how much of the input was read from the cache.

Not the model's, so reported apart: an error in the conversation, a request
whose verdict has changes (the history was rewritten), a cache read of 0 in a
request that follows another within five minutes.

A result is `pass`, `pass, with remarks` or `finding` (what, and in which
request). A run is a table with a row per case: the result, the requests, what
was loaded, the tokens, the remarks.

## The routing

A conversation's first message goes to the small model first, which picks the
skills and tools to load for it (`server/helpers/routing.ts`). What it picks is
a large part of what a conversation's start costs, and decides which tool the
model reads the page with. It can be asked without a conversation, so it has a
check of its own: after a change to the routing's prompt, to what it's given, or
to the description of a skill or of a tool to load.

"Route the cases", at the end of the panel's list, asks it about every case's
first prompt, as if the prompt began a conversation on the page that is open,
three times each (the picks vary). That is 117 requests to the small model, a
few cents, and takes under a minute. Use the Strandbad as the editor, in the
edit mode: the page and the mode decide what the routing is offered. The editor
names the routing only the tools of its edit mode, so a tool that is for a
translation only is in no check of a page that is edited: ask on a translation's
page (conversation "An outdated translation") after a change to one.

The routing is told the types of the selected paragraphs with a message, so a
prompt is asked with what its case has selected then (a case's `selection` in
`cases.ts`; nothing without one). Nothing is selected in the editor for it: the
panel names the types. The probes (`ROUTING_PROBES` in `cases.ts`) are asked
too: prompts on a selection that no case starts with, each with what the routing
should pick. A probe is no case and no conversation to run: add one for a start
whose pick is in question, with the types of the sandbox's paragraphs.

It stores `tmp/agent-test/<run>/routing/<time>.json`: per prompt its case (null
for a probe, which has its id as `probe`), its conversation, whether it opens
that conversation in a run, what was selected (`selection`), and the three
answers (`skills`, `tools`, `language`, `usage`, and `ms`: how long it took, the
time a conversation's first reply waits). An answer without `usage` isn't the
model's: the request failed, the server has no key, or a mock script answered.

```bash
bun run agent:routing tmp/agent-test/<run>/routing/<time>.json [<a run's folder>]
```

prints, per prompt, what was selected, how often each skill and tool was picked
and whether the three answers agree, then what an answer took (its input, and
how much of it the provider's cache had: all but the message, once the first
request has written the system prompt), what the requests cost and how long they
took. With a run's folder (default: the file's own run) it also compares the
picks with that run's conversations:

- which picked tools the case called there (`+`, `-`);
- the routing's own tools apart from those that come with a picked skill (`*`):
  how many an answer loads, how many tokens their definitions have, and how many
  of them are of tools the case never called. The first is the routing's to
  mend, the second the skills' `tools`;
- which tools the model had to load itself, and whether the answers would load
  them now.

Which tools a skill brings is read from the run's own loads, so a skill that no
conversation of the run loaded counts as bringing none. A probe is no part of
the comparison: judge its picks by what its `expected` says.

What a case called depends on what that run's routing had loaded, since the
model reads with the tool at hand. So the comparison is for two routings against
the same run: before and after a change. By itself it says little. Two results
of the same routing differ by a few per cent in the totals, and in the picks of
about half of the prompts.

## The panel

`sandbox/frontend/blokkli/features/model-test/`, a feature of the sandbox's
editor on the dev server (`devOnly`). It reaches the agent's panel through the
hooks the E2E tests use (`agentPanel.ts`): the transcript, and the routing's
answer for a prompt (`agent.route`, the request a first message makes, which
sends and loads nothing). It posts a conversation to
`/api/model-test/transcript`, each of its pictures to `/api/model-test/picture`
and the routing's picks to `/api/model-test/routing`
(`sandbox/frontend/server/dev/`), routes that only the dev server has.

After a change to it, or to the hooks of the agent's panel it uses:

```bash
MODEL_TEST_PANEL=1 bun run test:e2e-drupal test/e2e-drupal/model-test-panel.test.ts
```

It runs the panel with a scripted reply and a scripted answer of the routing,
never the model, in a sandbox of the German template (`ddev bake --source=de`).
The report's own functions (`scripts/agent-routing/report.ts`) have a unit spec,
`test/unit/agent-routing.test.ts`.

A new case gets the next number: a case's number never changes, so that runs
compare.
