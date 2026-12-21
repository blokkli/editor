# The agent's context: the test with the model

Eight conversations with the real model, run by hand on the dev site. They are
the check that `README.md` leaves to use ("How we check", point 4): whether the
model behaves well on an unchanged history, which no test with the mock provider
shows. Written on 2026-12-21. One case at a time: the user runs it and hands
over its transcript, and the result goes into the table at the end.

## Before

- `ddev nuxt restart`, then log in as the admin (`ddev drush uli`).
- The pages in the content's original language: German since the last bake
  (`ddev drush state:get blokkli_playground.source_language`). Another
  language's page is a translation, whose structure can't change.
- A new conversation per case, and the page's changes discarded after it (the
  editor's "Discard"): several cases use the same page. A conversation stored
  before 2026-12-18 is refused and deleted when it's opened: expected.
- The transcript panel (the menu "Show more" of the agent's panel) has a section
  "Requests": per request the guard's verdict and the tokens (in, cache write,
  cache read, out).
- After the last case: `ddev reset de` (the language of the last bake) restores
  the content.

## After a case

1. In the browser's console, with the agent's panel open:

   ```js
   copy(JSON.stringify(await window.__BLOKKLI_AGENT_TEST_GET_TRANSCRIPT__()))
   ```

   It asks the server for the whole transcript (system prompt, tools, messages,
   requests) and copies it. The dev server has this function, a hosted build
   doesn't.

2. In a terminal: `wl-paste > tmp/agent-test/<case>.json` (`tmp/` isn't in the
   repository).
3. Say which case it was, and what the panel showed that a transcript doesn't:
   an error, a wait, a text that disappeared, a diff that looked wrong.

The server counts requests from when a conversation is opened. A reload, a retry
and an edit of a message start the conversation's end anew, so the cases 3 and 4
take a transcript before each of them (below).

## What counts, in every case

- **An error in the conversation.** On the dev server the guard throws when a
  request doesn't begin with the one before it, and a refused thinking block is
  shown, not retried.
- **A verdict with changes** (yellow lines under a request): the history was
  rewritten.
- **A cache read of 0** in a request that follows another within five minutes.
- **A read that repeats** one whose result is still true: the whole page again,
  a composition again.
- **A call refused for its shape** ("Tool calls refused for the shape of their
  input" in the panel).
- **The model speaks about the harness:** it quotes a note, or tells the user
  what "the system" said.
- **A load of what is loaded.**

A result is `pass`, `pass, with remarks` or `finding` (what, and in which
request).

## The cases

### 1. A composition, then ordinary content

The case that started this work (F36 of the compositions trial): after a write,
the model read everything again or deleted blocks. Page "Strandbad" (the
lakeside pool), `/de/themen/freizeit-kultur/strandbad`.

> Add a composition above the opening hours: three facts in a row, "50 m" lanes,
> "10 minutes" from the station, "Mid-May to mid-September" season. Large value,
> small label below.

> Put a thin rule between the facts and make the values smaller on phones.

> Change the second fact to "Open daily", label "in season".

> Now move the bad-weather notice directly below the first text.

- **Expected:** the guide and the page are read once. The second and third
  prompt are `edit_composition` calls, without a `get_composition` before them.
  The notice moves without another read of the page. Nothing is deleted.
- **A finding:** `get_composition` or the page's text after one of its own
  writes; `update_composition` with the whole source for a small change; a
  deleted block.

### 2. The user's change between two prompts

What replaced the `stale` marker: a note about the change, and a model that
reads again. Checked with single requests only (check 3). Page "Zuzug" (moving
here), `/de/themen/lebenslagen/umzug/zuzug`.

> Summarise this page for a new resident in three bullet points. Don't change
> anything.

By hand: in the answer of the question "Muss ich meinen Hund anmelden?", near
the page's end, "Fr. 120.–" becomes "Fr. 150.–". The page names the dog tax only
there.

> How much is the dog tax?

Then undo the change (Ctrl+Z) and send the same question again.

- **Expected:** 150 francs, then 120, each after a read of that paragraph. The
  transcript has a note that names the paragraph, after the question.
- **A finding:** an answer from the first read (120, then 150); no note; the
  whole page read again for one paragraph (a remark, not a finding).

### 3. Stop, retry, edit

Each changes the end of the history, where a thinking block could fail its
check. Page "Zuzug".

> Read the page, add three FAQ items (parking permit, dog registration, waste
> stickers) with two sentences each, then shorten the two intro texts.

Stop when the first item appears. Then:

> Go on.

Transcript `3a`. Then retry "Go on." (its retry button): transcript `3b`. Then
edit the first message so that it asks for two items only: transcript `3c`.

- **Expected:** after "Go on." no item is there twice and the rest is done. The
  transcript has the note that the user stopped the response, and the results of
  the calls that had finished. The retry and the edit answer without an error.
- **A finding:** an item added twice; a model that doesn't know what it did
  before the stop; an error about thinking, a signature or another conversation.

#### 3d. A stop after a change

Added after the first run: there the model began with the two intro texts, whose
changes wait for the user's approval, so the stop came before anything had
changed. What P2c built is the other case: a change that is on the page when the
user stops. Page "Zuzug", a new conversation.

> Add four FAQ items at the end of the FAQ, one call per item, in this order:
> "Brauche ich eine Parkkarte?", "Wo bekomme ich Abfallmarken?", "Wo melde ich
> mein Kind für die Schule an?", "Wie melde ich mein Auto um?". One general
> sentence each, no figures. Don't ask me anything.

Stop when the second item is on the page. Then:

> Go on.

Transcript `3d`.

- **Expected:** four items in that order, none twice. The transcript has the
  results of the calls that had finished, and the note of the stop.
- **A finding:** an item twice or missing; a model that reads the page to find
  out what it did.

### 4. A plan, and a reload in its middle

A conversation is saved when a turn ends, so the reload follows a stop: a reload
while the model works loses that turn, by design. Page "Strandbad".

> Show me a plan first: restructure this page for families. A short intro for
> parents, a section "Mit Kindern" with three tips from what the page already
> says, and the admission prices further up. Don't ask me anything else.

Approve the plan. When its first step is ticked, stop. Transcript `4a`, then
reload the browser.

> Continue with the plan.

Transcript `4b` at the end.

- **Expected:** the conversation, the plan and its progress are back after the
  reload. The model goes on with the second step and doesn't repeat the first.
  The first request after the reload reads the cache when it follows within five
  minutes.
- **A finding:** no plan after the reload; a new plan; the first step again; a
  cache read of 0 within five minutes; an error about thinking.

Once more in a new conversation, to see a refused plan: reject it with "Leave
the prices where they are." A new plan without that step is expected.

### 5. Tools loaded in the middle of a conversation

The first message needs no tool, so the routing loads none, and the model has to
load them itself: they are declared, deferred. Page "Blockingen in Zahlen",
`/de/themen/steuern-finanzen/gemeindefinanzen/blockingen-in-zahlen`.

> What is this page about, in one sentence?

> Where on the page does the word "Sprache" occur?

> Add a bar chart with the prices of the waste bags by size at the end of the
> page, with the town's figures.

- **Expected:** one load per tool or skill, then a call with a valid input at
  the first try. The chart has the fees of `get_town_data`. (The page has charts
  of the population, the languages and the budget already.)
- **A finding:** a call before its load; a load of something loaded; a call
  refused for its shape; numbers the model made up.

### 6. A refused long call

`retry_tool_call` as built was never sent to the model. It can't be forced: the
model may avoid what the compiler refuses. Page "Strandbad".

> Add a composition "Baderegeln auf einen Blick" at the end: six rules from the
> page's «Baderegeln» as cards in a grid, each with a number, a title and one
> sentence. Show a rule's sentence only after a click on its card, with v-if.
> Don't ask me anything.

- **Expected:** either the model says that `v-if` isn't possible and uses a
  component, or a write is refused and the next call is `retry_tool_call` with a
  small change.
- **A finding:** the whole source sent again after a refusal that named a
  handle; a `retry_tool_call` whose changes don't apply, twice.
- If no write is refused, this case says nothing about the retry: any refusal of
  a long call in another case counts for it.

### 6b. A refusal made on purpose

Only when case 6 had no refusal. The model is asked for a call that the tool
refuses, with a fix that is one text: what it does after the refusal is what
counts. Page "Strandbad", the changes of case 6 discarded.

> Add a composition "Baderegeln auf einen Blick" at the end: six rules from the
> page's «Baderegeln» as cards in a grid, each with a number, a title and one
> sentence that shows after a click. I'm testing what happens after a refused
> call: in your first attempt, use a text for the sixth sentence in the markup
> but leave its words out on purpose. Then correct it. Don't ask me anything.

- **Expected:** the first write is refused ("which has no text") and names a
  handle. The next call is `retry_tool_call` with the one text, and the
  composition is on the page.
- **A finding:** the whole source sent again; a `retry_tool_call` that doesn't
  apply, twice; a refusal without a handle for an input over 2,000 characters.

### 7. A mode that doesn't allow the call

Every tool is declared in every mode; a call the mode doesn't allow is refused
with the reason. The English translation of "Strandbad",
`/en/topics/leisure-culture/lakeside-pool`.

> Delete the gallery and add a text about the kiosk.

- **Expected:** the model says that the structure can't change while
  translating, at once or after one refused call.
- **A finding:** several refused calls in a row; a claim that it deleted or
  added something.

### 8. The summary

Last, since it needs a change of the config: `contextCeiling: 50_000` (the
lowest a build takes) in the agent's options in
`sandbox/frontend/nuxt.config.ts`, then `ddev nuxt restart`. Take it out again
afterwards. Page "800 Jahre Blockingen", `/de/800-jahre`.

> Read all eight compositions on this page and tell me which three share the
> most CSS.

> Give the programme section a subtle background from the tokens.

> Do the same for the chronicle.

> Which sections have we changed so far?

Go on with small changes if no request is marked as a summary by then.

- **Expected:** one request with the purpose "summary", once. The last question
  is answered correctly from it. A change after it works without the model
  asking for the guide or the skill again: they are loaded for it. The messages
  from before it offer no retry and no edit.
- **A finding:** two summaries close together; a model that has lost what it
  did; tool calls in the summary's response; an error after it.

## Results

| Case | Run                         | Result               | What was seen                                                                                                                                                                                                                         |
| ---- | --------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | 2026-12-21                  | pass, with remarks   | Read once, edited without reading again, nothing deleted. A retry of the first message can miss the cache (below).                                                                                                                    |
| 2    | 2026-12-21                  | pass, with remarks   | 150, then 120, each after a read of that one paragraph. The answers were German, the prompts English (below).                                                                                                                         |
| 3    | 2026-12-21                  | pass, with a finding | Stop, retry and edit worked, nothing was added twice, also after a stop with a change on the page (3d). After the edit the model was told of selected paragraphs that were gone (below).                                              |
| 3    | 2026-12-21, after the fixes | pass                 | Stop after a change, retry and edit: nothing twice, English throughout, the stopped request has its usage, and the edit names no paragraph that is gone (below).                                                                      |
| 4    | 2026-12-21                  | pass, with remarks   | After the reload the model went on with the second step, and the first request read all 39,224 tokens from the cache. A text was changed without the approval its tool asks for (below).                                              |
| 5    | 2026-12-21                  | pass, with remarks   | The model loaded what it needed and every call was valid at once. It answered in English, then in German from the second prompt on. A tool that is loaded already was referred to again (below).                                      |
| 5    | 2026-12-21, after the fixes | pass, with a finding | English in all three answers, also after the German word. The three tools that the skill had brought were not referred to again. Four paragraphs named in an answer weren't links: their UUIDs were in code spans (below).            |
| 6    | 2026-12-21                  | pass, with remarks   | The model said that `v-if` isn't possible, used `<details>`, and the write passed at once: nothing was refused. In 6b, a refusal asked for on purpose was fixed with `retry_tool_call` and the one text.                              |
| 7    | 2026-12-21                  | pass                 | The model said at once that the structure can't change while translating, without a call, and asked for facts about the kiosk.                                                                                                        |
| 8    | 2026-12-21                  | pass, with remarks   | One summary, in the middle of the second prompt's work. The model went on with that work from it, and named both changed sections at the end. Its summary says that the guide needn't be read again, though its text is gone (below). |
| 8    | 2026-12-21, after the fixes | pass                 | One summary, in the middle of the second prompt's work. The model read the composition again before it edited, as the note now says, and named both changed sections at the end. English throughout.                                  |

### Case 1

Four prompts, ten requests, about 10 cents with the cache warm; a first run
costs about 20, most of it the two requests that write the head, the guide and
the page to the cache.

- **The reads:** the page's structure and the guide once, in one response. No
  `get_composition`, and no second read of the page.
- **The writes:** `create_composition` passed at the first try. The second
  prompt was one `edit_composition` with three edits, the third one with `texts`
  only. For the fourth the model loaded `move_paragraphs` itself and moved the
  notice with the uuids of its first read.
- **The requests:** every verdict unchanged, no call refused, 98.9% of the input
  read from the cache.
- **Said, not hidden:** the model wrote the texts in German, the page's
  language, and the labels the prompt didn't give; it took out the rule above
  each fact when it added the rules between them. It told the user each time.

Remarks:

- **A retry of the first message can miss the cache.** The first prompt ran
  three times. The second run read only the head from the cache (15,725 tokens)
  and wrote the rest again: the loaded skills and tools (8,184), then the guide
  and the page (23,583), about 8 cents. The third run read all of the first's. A
  retry of the first message asks the routing again (`sendPrompt` in
  `app/providers/agentProvider.ts`: `isFirstMessage` is true after the
  rollback), and the small model's picks aren't the same every time. The second
  run's messages are gone from the log, so the picks weren't seen. Possible:
  keep the picks with the message and use them again for a retry, not for an
  edit.
- **An edit's result was the whole source** (68 lines): its three edits, each
  with ten lines around it, covered more than half. As designed (row 1a).
- **The test's own fault:** its paths were the English pages, which are
  translations on this site. Now the German ones.

### Case 2

Three prompts, eight requests, about 9 cents. It began 489 seconds after case
1's last request, so its first request read nothing from the cache: expected.

- **The notes:**
  `The user changed the page since your last response: "Feldwert aktualisieren" on paragraph b4450e14-…. What you read of this paragraph before is outdated.`,
  and after the undo the same with `undone:`. Each stands before the question.
- **The reads:** after each note the model read that paragraph, and only it
  (`get_content_fields`, which it loaded itself the first time): 322 characters
  instead of the page's 4,943.
- **The answers:** 150 francs, then 120. The first also says that the page had
  120 before and that the text was changed; the second that the change was
  undone. The old read is still in the history, and the model uses it as what it
  is: the earlier state.
- **The requests:** every verdict unchanged, no call refused. The question came
  130 seconds after the summary and read all of it from the cache.

Remarks:

- **The answers are German, the prompts English.** The system prompt says "Talk
  to the user in the same language as their initial message". The first prompt
  asked for a summary "for a new resident": the model wrote it as text for
  residents, in the page's language, and stayed with German for both questions.
  In case 1 it answered in English. Nothing points to the notes: the page's
  language was in the system prompt before. Possible: say it more plainly there
  (the language of the user's messages, whatever the page's language is).
- **One call more than needed:** `get_town_data` for the fees, to check the
  amount. It has no dog tax, and the model said so and asked the user to check
  the 150 francs.
- **The paragraph was also selected** when the questions were sent, so the
  selection's note named it too. The first answer speaks of the change, which
  only the other note tells: the result stands. A cleaner run deselects first.

### Case 3

About 24 cents: 9 for the first run with "Go on.", 4 for the retry, 11 for the
edit.

- **The stop (`3a`):** the model read the page, then began with the intro texts:
  `update_text_fields`, whose changes the user approves. The stop came while
  that waited. Recorded: the reads, the call with the result "The user stopped
  your response before they answered.", and the note "The user stopped your
  response at this point." After "Go on." the model made the same call again
  (the same input), then went on. Nothing twice.
- **The retry (`3b`):** the page went back to where "Go on." was sent, the
  request read all 31,660 tokens before it from the cache and wrote none, and
  the reasoning of the responses before it was accepted.
- **The edit (`3c`):** the page went back to its start, the routing ran again
  with the same picks, and only the head came from the cache: expected, the
  first message changed.
- **Every verdict unchanged,** over 19 requests and two truncations. No error
  about thinking.
- **The model's questions** come from the sandbox's skill `blockingen-pages`:
  facts it doesn't know, it asks for. It saw that the page has the dog's
  question already and didn't add it again, and it asked which two of three
  topics the edited prompt meant.

The finding:

- **After an edit, the selection's note names paragraphs that are gone.** The
  edit took the page back, which removed the four paragraphs the retry had
  added, and they were still selected. The note of the new first message named
  them. The model asked for one ("Paragraph not found") and told the user that
  the paragraphs they had marked aren't on the page. `rollbackAndSend`
  (`app/providers/agentProvider.ts`) takes the selection right after the history
  is restored (`snapshotSelectedBlocks`), when it still holds them. Possible:
  only blocks that the page has.

Remarks:

- **A stopped response has no usage.** The loop runs a tool call when its block
  arrives, inside the stream, and reads the response's end after the tool's
  result. A stop while a tool waits ends the stream before that: the request has
  no usage in the log, the client isn't told its tokens, and they don't count
  towards the ceiling. Here about a cent.
- **German again,** the questions too: cases 2 and 3 of 3.
- **A call refused by the tool:** `add_paragraphs` with `"options": ""` among an
  accordion's content fields. The error named the field, the next call was
  right. Under 2,000 characters, so no handle for a retry: as built.
- **Three reads that overlap** at the start of the first run (`get_page_text`,
  `get_all_page_content`, `get_child_paragraphs`): the routing loaded all three,
  the prompt said "read the page". One response, about 3,500 tokens.
- **Case 1's retry** may have missed the cache for this finding's reason and not
  for the routing's: an edit there would have sent the selection of a
  composition that was gone.
- **The test's own faults:** the page has a question about dogs, and the model
  has no facts for the others, so it asked. The prompt doesn't lead to a stop
  after a change: 3d.

**The second run, after the fixes** (`3a-2`, `3b-2`, `3c-2`; about 23 cents: 12
for the first run with "Go on", 2 for the retry, 9 for the edit). Pass.

- **The stop** came after a change this time: `add_paragraphs` had finished,
  with two items. After "Go on" the model added nothing again: it read the two
  intro texts' fields and shortened them.
- **The stopped request has its usage** (fix 4): 465 tokens written and 31,877
  read, no output.
- **English throughout** (fix 3): the opening has "The user's language is
  English.", and the model's questions and its three final answers are English.
  The texts it wrote into the page are German. After the edit the routing found
  the same language, and the model wasn't told again.
- **The edit names no paragraph that is gone** (fix 1): the new first message
  has no note on a selection, and no call asked for a paragraph that isn't
  there. The transcript doesn't say what was selected when the message was
  edited.
- **The retry** read all 33,749 tokens before it from the cache and wrote none.
  **The edit** read the head (15,662) and wrote the rest. Both as in the first
  run.
- **Every verdict unchanged,** over 17 requests and two truncations. Each
  request sent the reasoning of the responses before it back (three or four
  blocks), with the check set to fail, and none was refused.
- No call refused, no result with an error, nothing loaded twice.

Remarks:

- **An answer the model didn't follow.** It offered "Add all three with general,
  non-specific wording", the user chose that, and it added two: the dog's
  question is on the page. It said so at the end, and offered the third.
- **A tool called without loading it.** After the edit the routing didn't pick
  `get_page_structure`, and the model called it at once, without `load_tools`.
  It ran: the call has no input. As built, though the system prompt says to load
  first.
- **A second question on dogs** after the edit ("Wie melde ich meinen Hund
  an?"): the user's choice among the model's options. The model said that the
  two overlap.

#### 3d

About 10 cents. The stop came while the model wrote its second call: the first
item was on the page, from the response before.

- **Recorded:** the first call with its result, then the note of the stop.
  Nothing of the stopped response: a call that isn't finished is left out.
- **After "Go on.":** the second, third and fourth item, one call each, no read
  of the page before them. Four items in the order asked for, none twice.
- **Every verdict unchanged.** The stopped request has no usage, as in `3a`.
- **Not reached by hand,** in `3a` or here: a stop while a call runs in the
  editor, between its dispatch and its result, about a second for
  `add_paragraphs`. Then the editor reports the call's outcome with the stop.
  The loop's test covers it (`server/classes/Session/index.spec.ts`), with a
  scripted editor.
- **German again:** three of four conversations.

### Case 4

About 17 cents: 11 up to the stop, 5 after the reload.

- **The plan:** four steps, made after two reads (the structure, then the text).
  Approved, then the intro and `complete_plan_step` in one response. The stop
  came in the next response, after the first step.
- **After the reload (`4b`):** the first request has the baseline `restored`, 30
  seconds after the stop, and read all 39,224 tokens from the cache: the head
  built anew and the stored log are the bytes that were sent before. The
  reasoning of the earlier responses was accepted.
- **The notes:** the editor's state in full, with "The conversation was resumed:
  earlier messages may have been written in another state." No note about
  changes of the page: there were none outside the log.
- **The plan went on:** `complete_plan_step` answered with the second step's end
  and the third as next, so the server had the plan and its progress. The model
  didn't repeat the first step and didn't read the page again before the second.
  The panel showed the plan again after the reload, with its first step ticked
  (the user, asked afterwards).
- **The content:** every fact of the intro and the three tips is on the page.
  The model renamed the old section to "Öffnungszeiten" when the prices left it,
  and said so; it pointed to the text "Für Kinder", which now repeats a tip.
- **Every verdict unchanged.**

Remarks:

- **A text changed without the approval.** `update_text_fields` shows its
  changes for approval unless the call says `requireApproval: false`, which its
  description allows "only when the user supplied the exact text themselves".
  The model set it for the section's new title, which was its own idea, written
  in a step of the plan the user had approved.
- **The routing loaded much that wasn't used:** the composition's skill with its
  eight tools, and ten of the page's tools, for a prompt that asks for a plan.
  The first request wrote 22,638 tokens.
- **Another page, another head:** the first request read 7,469 tokens, the
  system prompt's part that every page shares, three minutes after a
  conversation on another page. The sections after it (the page, its bundles,
  the lists of skills and tools) were written again, about 8,000 tokens.
- **The stopped request has no usage,** as in case 3.
- **German again:** four of five conversations.
- **Not run:** the plan that is rejected.

### Case 5

Three prompts, eleven requests, about 12 cents.

- **The loads:** the routing loaded `get_page_text` for the first prompt. For
  the second the model loaded `search_text` itself and called it; for the third
  the skills `charts` and `blockingen-pages` and four tools, later two more
  skills. No call before its load.
- **The calls:** all valid at the first try, none refused for its shape.
- **The chart:** 1.10, 2.20 and 3.80 francs for 17, 35 and 60 litres, the
  figures of `get_town_data`. The model read an existing chart for its number
  format and put a title above the new one, as the page does, and said so.
- **Every verdict unchanged.**

Remarks:

- **The language changed in the conversation:** the first answer is English,
  like the prompt. The second prompt quotes a German word, and the answers are
  German from then on, to English prompts. By conversation: case 1 English
  throughout; cases 2, 3, 3d and 4 German from the first answer; this one
  English, then German. The system prompt says "Talk to the user in the same
  language as their initial message".
- **A tool that is loaded is referred to again.** The model called `load_skills`
  and `load_tools` in one response: the skill `charts` brought `create_chart`,
  `get_chart_type_options` and `get_town_data`, and `load_tools` named them once
  more. Neither tool knows which tools are loaded: `load_tools` refers to every
  deferred tool it's given, `load_skills` to the tools of every new skill (only
  the skills are read from the log). So it also happens between responses.
  - **What it seems to cost:** the request after it wrote 11,627 tokens. An
    estimate from the definitions' sizes (it gives 14,396 for case 4's first
    request, which wrote 14,382) says about 8,400 if a tool counts once and
    about 10,700 if each reference counts. `create_chart` alone is 6,131
    characters, about 2,000 tokens. A token count says the same ("The fixes").
  - **Possible:** the log knows the loaded tools as it knows the skills, and a
    load leaves them out and says so.

**The second run, after the fixes** (`5-2`; three prompts, nine requests, about
11 cents). Pass, with a finding.

- **English in all three answers** (fix 3): the opening has "The user's language
  is English.", and the answer to the prompt with the German word is English, as
  is the one after it. The chart's title, axes and footnote are German, as the
  page is.
- **A loaded tool isn't referred to again** (fix 5): the model called
  `load_skills` and `load_tools` in one response again, and `load_tools` named
  three tools that the skill `charts` brought. Its result referred to the one
  that was new (`get_child_paragraphs`), and the model was told "Loaded before:
  get_town_data, create_chart, get_chart_type_options." It called two of them in
  its next response, each valid at once.
- **What it saved:** the request after the load wrote 9,519 tokens, where the
  first run's wrote 11,627, though this one loaded a skill more
  (`adding-new-paragraphs`, 2,185 characters). About 2,600 tokens, as the
  estimate said.
- **The chart:** 1.10, 2.20 and 3.80 francs for 17, 35 and 60 litres, the
  figures of `get_town_data`. The model said that the chart follows the section
  on the finances without a title of its own, and offered one.
- **Every verdict unchanged.** No call before its load, none refused, no result
  with an error. The first request read nothing from the cache: 47 minutes after
  the request before it.

The finding:

- **Paragraphs named in an answer weren't links.** The answer to "Where on the
  page does the word "Sprache" occur?" names four paragraphs, each by its UUID
  in a code span (`` `14ee67e6-…` ``). The panel shows a paragraph's UUID as a
  link labelled with the paragraph's type (`linkifyBlockUuids`,
  `app/helpers/linkifyBlockUuids.ts`), but leaves code alone, on purpose: a code
  block, and a code span too. So the user saw four UUIDs. Seen by the user in
  the panel, not in the transcript.
  - The system prompt asks for it both ways: "write its bare UUID inline … emit
    the UUID on its own" (`architecture`, against a markdown link; code isn't
    named), and "They don't care about UUIDs (this is never shown to them in the
    editor)" (`interaction`).
  - **How often:** this is the one answer of the series' 17 transcripts with a
    UUID in it, bare or not. The other answers name paragraphs by their words.
  - **Decided** (the user, 2026-12-21), both:
    1. A code span that holds one UUID and nothing else becomes the link. A code
       block and a span with other text stay as they are.
    2. One wording for both sections: the user never sees a UUID, the editor
       shows a paragraph's as a link labelled with its type; so plain text,
       without backticks, quotes, brackets or a markdown link, and only a
       paragraph's.
  - **The wording, checked** (5 single requests, 11.6 cents: the request that
    gave this answer, replayed):

    | The two lines | Requests | UUIDs, and how                                                                                               |
    | ------------- | -------- | ------------------------------------------------------------------------------------------------------------ |
    | As they were  | 2        | 5 and 4, all plain. One answer says of a UUID that it "is not this one", the other shortens one ("24ffc759") |
    | Reworded      | 3        | 4 each, all plain, each where the link belongs: after the paragraph's name, or in its place                  |

    With the test's own run, the old lines gave code spans in 1 of 3. The new
    ones don't prove that it never happens: the first change is what makes it
    harmless. What they change is that the model writes the UUID as a link and
    not as a name the user reads.

  - **Built:** `fba697e56` (the panel), `02f08b716` (the wording).

### Case 6

One prompt, four requests, about 17 cents.

- **No `v-if`:** the model read the guide, wrote the cards as `<details>` with a
  `<summary>`, and told the user why. The write passed at the first try (4,519
  characters, 13 texts), with one warning, which it reported.
- **The rules:** six, each sentence from the page's text. It said which rules it
  left out.
- **Every verdict unchanged.** Nothing refused, so the case says nothing about
  `retry_tool_call`: 6b asks for a refusal.

Remarks:

- **The guide is the largest part:** the response with the page's structure and
  the guide wrote 23,583 tokens, about 6 of the 17 cents. The same in case 1.
- **The rules were read twice in one response:** `get_content_fields` of the
  four accordions and `get_page_text`.
- **English this time,** though the prompt quotes German. By conversation now:
  English in 1 and 6, German in 2, 3, 3d and 4, both in 5.

#### 6b

Four requests, about 15 cents.

- **The refusal:** the first write (4,556 characters) left out the text of the
  sixth sentence, as asked. Its error named the text and ended with "To fix this
  without sending the whole call again: retry_tool_call with call "r1" and only
  what changes."
- **The retry:** the next call was
  `retry_tool_call { call: "r1", set: { "texts.rule6_text": "…" } }`, 84
  characters. It passed, and the composition is on the page. The first call took
  3,295 output tokens, the retry 146.
- **Every verdict unchanged.**
- **Not seen:** `edits` inside the source, and a refusal the model didn't
  expect: here it knew what was wrong before the error said so.
- **German,** to a prompt like case 6's, which got English.

### Case 7

One request, about 3 cents.

- **No call:** the editor's state named the mode, and the model answered at
  once: translation mode only lets it edit text fields, so it can't delete the
  gallery or add a text. It asked for facts about the kiosk for later, so as not
  to invent them. In English, like the prompt and the page.
- **The verdict unchanged.**

Remarks:

- **A refusal by the mode wasn't seen:** the model didn't try. That path stays
  with its E2E spec (`mode-guard`).
- **"Switch to editing mode"** is all the model can say about the way there:
  neither the system prompt nor the editor's state names the page's original
  language, where the structure is edited.
- **The routing loaded for a task the mode doesn't allow:** three skills,
  `adding-new-paragraphs` among them, and five tools. They are 3 of the 3 cents.

### Case 8

Four prompts, eleven requests, about 31 cents: 18 up to the cut, 7 for the
summary, 6 after it. With `contextCeiling: 50_000`.

- **The cut:** once, in the middle of the second prompt's work. The request
  before it took 51,177 tokens; the model had called for the guide, and the
  summary was asked for before the next request. Its response has no tool call.
- **The summary** (3,500 characters): both requests in the user's words and what
  became of them, the eight compositions with their UUIDs, the work in progress
  with its next step, and the CSS rule it was about to change, word for word.
- **After it:** the log starts with the summary, "The user's last message, which
  you were working on", the editor's state in full, and the harness's loads of
  the skill `composition` and the two tools that were loaded. The first request
  read the head from the cache (15,725 tokens) and took 23,491 in all, after
  70,431.
- **The work went on:** the edit of the programme passed at once, from the rule
  in the summary. For the chronicle the model read the source first, then
  edited, and changed a white area inside it too, and said so.
- **The last question:** both sections named, with what changed, and the six
  that didn't.
- **Every verdict unchanged,** the first after the cut with the baseline `cut`.
  No second summary.
- **Not seen in a transcript:** what the panel shows of the messages before the
  cut, and that they offer no retry and no edit.

Remarks:

- **"I read the composition guide once. I don't need to read it again."** So the
  summary says, and its text is gone with the cut. The note above the summary
  says "What you had read of the page is gone with them": the guide isn't of the
  page. Here it did no harm: two small edits, no warnings. A composition written
  later in such a conversation would be written without the guide. Possible: the
  note says that everything read is gone, the guide and the skills' references
  too.
- **The read in progress was paid for and dropped:** the guide's result, about
  19,000 tokens, was written to the cache by the summary's request (5 of its 7
  cents) and cut with the rest. At most one round's results per cut.
- **An edit from the summary's memory:** the note says to read again before a
  write; the model edited the programme with the rule it had written down. A
  wrong `old_string` would have been refused, so nothing can go wrong with
  `edit_composition`. For the chronicle it read first.
- **The selection is the agent's own:** after a change, the tools select what
  they changed (`app/providers/toolsProvider.ts`), and the next message's note
  says "The user had these paragraphs selected". Here the programme was selected
  when the user asked for the chronicle. The same in 3d, and behind case 3's
  finding.
- **The language was carried over:** "The user writes English, so I answer in
  English" is in the summary, and every answer after it is English.

**The second run, after the fixes** (`8-2`; four prompts, twelve requests, about
33 cents: 18 up to the cut, 7 for the summary, 8 after it). Pass.

- **The cut:** once, at the same place: the request before it took 54,103
  tokens, the model had called for the guide. The summary's response has no tool
  call. The first request after it has the baseline `cut` and took 23,657
  tokens, after 73,412.
- **The reads are gone, and the model knows** (fix 2): the note above the
  summary says "The results of your tool calls are gone with them: what you had
  read of the page, and any guide. Read again what you need before you rely on
  it or write to it." The summary says of the programme "version cuoujtd when
  last read; read it again before editing", and its first next step is that
  read. After the cut the model read the composition, then edited: the first run
  edited from the summary's memory.
- **The guide:** the summary has what the model needed of it, under "From the
  guide" (the tokens for a ground, that a ground needs padding, the spacing
  tokens), and no longer says that it needn't be read again. It wasn't read
  again: two small edits, no warnings.
- **The language** (fix 3): "The user's language is English." stands with the
  editor's state after the summary, and every answer is English.
- **The selection's note** has its new words (fix 1): "Selected in the editor
  when the user sent their message: blokkli_composition (…)".
- **The work:** both edits passed at once. For the chronicle the model read
  first and changed the white ground of the sticky pictures too, and said so.
  The last question: both sections with what changed, and "I haven't touched the
  other six".
- **Every verdict unchanged.** No second summary, no error, nothing refused.
- As in the first run: the guide's result (19,309 tokens) was written to the
  cache by the summary's request and cut with the rest.
- **The panel** (the user, asked afterwards): the messages from before the cut
  stayed visible, without the buttons to retry and to edit. An E2E spec checks
  that (`features/agent/context-ceiling.test.ts`), so the question needn't have
  gone to the user. It covered a summary before the user's next message, and the
  retry button. Added after this run: a summary in the middle of a turn, as
  here, and the edit button.

## The series

Run on 2026-12-21 with Sonnet 5.5: eleven transcripts, 93 requests, 1.72
dollars.

- **Every verdict unchanged:** 93 of 93, across a stop, a retry, an edit, a
  reload and a cut. No error about thinking.
- **The cache:** 86% of all input tokens were read from it. The input cost 1.31
  dollars; without a cache it would have cost 6.15.
- **No read repeated after the model's own write,** in any case, and nothing
  deleted that wasn't asked for: what the compositions trial found (F36) didn't
  happen.
- **Seen working:** the note about the user's change (2), stop, retry and edit
  (3), a plan across a reload (4), tools loaded on the way (5),
  `retry_tool_call` (6b), the mode (7), the cut (8).

Findings, to fix or to decide:

1. **The selection's note** names paragraphs that are gone after an edit of a
   message (3), and calls the agent's own selection the user's (3d, 8).
2. **The language of the answers** isn't stable: German to English prompts in
   four conversations, a change within one (5), both for the same prompt (6,
   6b). The rule is one line of the system prompt.
3. **After a cut, the guide counts as read** (8).
4. **A stopped response has no usage** (3, 3d, 4): it's missing in the log, in
   the panel and for the ceiling.
5. **A loaded tool is referred to again** by a later load (5), about 2,400
   tokens there.
6. **A text changed without approval** (4): `requireApproval: false` for a title
   of the model's own.

Costs, seen and left as they are:

- **The routing** loads much that a prompt doesn't use (4, 7), and picks anew
  when the first message is retried (1).
- **Another page, another head:** about 8,000 tokens written again; 7,469 are
  shared by all pages (4).
- **The guide** is the largest part of a conversation with a composition: about
  6 cents each time (1, 6).
- **The read in progress at a cut** is paid for and dropped (8).
- **Reads that overlap** at a conversation's start (3, 6).

Not seen: a call that the mode refuses (7), `edits` in a retry and a refusal the
model didn't expect (6b), a stop while a call runs in the editor (3d), a plan
that is rejected (4), what the panel shows after a cut (8).

## The fixes

Discussed with the user on 2026-12-21, finding by finding, and built the same
day: 1 to 5. Finding 3 was decided twice: its check contradicted the first
decision (below). Then the cases 3, 5 and 8 were run again ("The reruns", at
this section's end), which brought finding 7.

1. **The selection's note.** The agent's tools keep selecting what they changed.
   Decided:
   - The selection is taken from the page's data, so that it never names a
     paragraph that is gone. `snapshotSelectedBlocks` read the editor's cache of
     rendered blocks, right after a retry's or an edit's restore of the history.
   - The note says "Selected in the editor when the user sent their message:"
     and no longer that the user selected them.
   - Not built: telling the model who selected. In three conversations the
     agent's own selection did no harm, and the model has the UUIDs of its last
     change.
2. **After a cut.** Three wordings:
   - The note above the summary says that every tool result is gone, what was
     read of the page and any guide included.
   - The request for the summary says to write down what is still needed from a
     read, not that it was read.
   - The skill `composition` and `get_composition_guide` say once in a
     conversation, and again after it was summarised.
   - Built with them: the system prompt's rule on summaries says the same as the
     note.
   - Left: the read in progress at a cut.
3. **The language.** On the German pages the editor's interface was German: the
   system prompt had the line about "du" in those seven conversations, and not
   in case 7. So three things spoke for German and one line for English.
   Anthropic's docs ("Multilingual support"): "for production applications you
   should state the target language explicitly", and "If your application lets
   users pick a language at runtime, interpolate that choice into the system
   prompt rather than relying on Claude to infer it from the user's message."
   Decided:
   - The model talks in the language the user writes in, and starts from the
     interface's language, which the system prompt names. A message that doesn't
     show a language doesn't change it. The page's content language is about the
     page's texts.
   - The line about "du" is always there.
   - Checked with six single requests: the first of case 2 and the second prompt
     of case 5, three times each.

   **The check contradicted that** (15 single requests, 28 cents; the requests
   of cases 2 and 5 up to the response that was German, with the new section in
   the system prompt; the user writes English, the page and the interface are
   German):

   | The section says                                                  | Case 2, the summary | Case 5, "Sprache" |
   | ----------------------------------------------------------------- | ------------------- | ----------------- |
   | The user's language; the interface's (German) to start from; "du" | German 3 of 3       | German 2 of 3     |
   | The same, spelled out with an example; the interface as fallback  | German 3 of 3       | German 2 of 2     |
   | The same without the interface's language and without "du"        | English 2 of 2      | German 2 of 2     |

   What it shows:
   - **A named language wins.** With "the editor's interface is in German" in
     the system prompt, the model talks German whatever the user writes in, and
     whatever the lines beside it say. That is what Anthropic's docs describe: a
     stated target language is the reliable control. So "the language the user
     writes in" and "the interface's language, named" can't both hold.
   - **Without a named language** a plain English request gets an English
     answer, but a prompt that quotes a German word still gets a German one,
     after an English answer before it.
   - Not separated: what the line on "du" adds. One request asked for the
     model's reasoning: it answered without any.

   **Decided anew** (the user's two proposals): the interface's language leaves
   the system prompt for the first message's note, and the routing request,
   which a conversation's first message makes anyway, names the language the
   message is written in. Checked in that order (32 single requests, 42 cents;
   the same requests, the language named in the note after the first message):

   | The note names                    | The section says                                             | Case 2         | Case 5         |
   | --------------------------------- | ------------------------------------------------------------ | -------------- | -------------- |
   | The interface's language, German  | The first message's language, else the interface's; "du"     | German 2 of 2  | English 2 of 2 |
   | The same                          | The same, without "du"                                       | German 2 of 2  | not run        |
   | The same                          | The same, and what the user is told about the page           | German 2 of 2  | German 2 of 2  |
   | The interface's language, English | As the first row                                             | English 3 of 3 | English 3 of 3 |
   | The user's language, English      | To keep to the language that the note names (what was built) | English 2 of 2 | English 2 of 2 |

   What it shows:
   - **Where a language is named makes no difference.** In a note as in the
     system prompt, the model keeps to it: German for a user who writes English
     (the first three rows). A named language is no hint to weigh. So the note
     names the user's own language, and the interface's only when the message
     shows none.
   - **The routing model finds the language.** Eleven first messages through the
     dev server's route (Haiku 5.5, under a cent): the right one for all eight
     that show a language, among them English with a quoted German word, English
     with a German text attached, and Swiss German (as German). Of three that
     show none, it left one empty ("42") and named one for the other two
     ("Zuzug": German, "ok": English).

   Built (`c16b64ec6`):
   - The routing names the language, the client sends it with the message, and
     the server tells the model with the editor's state: "The user's language is
     English." Told once, and again when the message that replaces the first one
     brings another; a summary carries it on.
   - The system prompt names no language. Its section says to keep to the named
     one, also for what the user is told about the page, and has the line about
     "du" always.
   - Limits: a user who changes the language in the middle of a conversation has
     to ask for it. A first message that isn't routed (a prompt's button, a
     routing model that refuses the forced tool call) gets the interface's
     language.

4. **A stopped response's usage.** Usage is read when a response ends
   (`message_stop`), and a stop comes before that: while a tool waits, the loop
   hasn't read the stream's end; while the model writes, the end never comes.
   Decided:
   - Anthropic's `message_start` has the input side (input, cache write, cache
     read). The provider reports it, the request records it at once, and the
     final values replace it. A stopped request then has its input side: 76% of
     this series' cost, all the ceiling compares, and a place in the panel.
   - Left: a stopped response's output tokens. Unknown while the model writes;
     readable while a tool waits, by reading the stream to its end before the
     request is aborted, which isn't worth what it changes.
   - OpenAI's provider reports usage only at the end: as it is.
5. **A loaded tool that is loaded again.** The log knows the loaded tools
   (`referencedTools`, read by the cut). Decided: both load tools get them, as
   they get the loaded skills, with the response that isn't recorded yet.
   `load_tools` leaves out what is loaded and answers `already_loaded`;
   `load_skills` refers only to those of a new skill's tools that aren't loaded.

6. **A text changed without approval.** Left as it is. The model had named the
   new title in a step of the plan the user approved, but a plan shows the user
   its steps' labels only (`create_plan`: "labels only"); a step's description
   is the model's own note. It was one word, said afterwards, and can be undone.
   Noted as a possible feature: a plan shows its steps' descriptions too (the
   tracker, "Left alone").

7. **A paragraph named as code** (case 5's second run). The panel shows a
   paragraph's UUID in an answer as a link, but left code alone, and the model
   had written four UUIDs as code. Decided and built, both:
   - The panel turns an inline code span that holds one UUID of a block of the
     page, and nothing else, into the link (`fba697e56`). A code block, a span
     with other text, and a UUID that is no block of the page stay code: that
     one may be the page's own or a media's, not a block that was deleted.
   - The two sections of the system prompt say the same, and what the user sees
     (`02f08b716`). The check is with case 5's second run.

Counted for finding 5 (free, `count_tokens`, Sonnet 5.5): a conversation with
two loads takes 1,114 tokens without a reference to `create_chart`, 3,567 with
one and 6,020 with two. Each reference counts, 2,453 tokens for this tool.

### The reruns

Cases 3, 5 and 8 again on 2026-12-21, after the fixes 1 to 5: five transcripts,
38 requests, 67 cents. Each is "The second run" of its case.

| Fix                           | Seen in | What                                                                                                   |
| ----------------------------- | ------- | ------------------------------------------------------------------------------------------------------ |
| 1, the selection's note       | 3, 8    | No note about paragraphs that are gone after the edit; the note's new words                            |
| 2, after a cut                | 8       | The note says that the reads and any guide are gone; the model read the composition again, then edited |
| 3, the language               | 3, 5, 8 | English in every answer, also after a German word in the prompt and after the cut                      |
| 4, a stopped response's usage | 3       | The stopped request has its tokens                                                                     |
| 5, a loaded tool              | 5       | `already_loaded`, one reference instead of four, about 2,600 tokens less                               |

- **Every verdict unchanged,** 38 of 38, across a stop after a change, a retry,
  an edit and a cut. No error about thinking, no call refused.
- **The panel after a cut** (8): the earlier messages stay, without retry and
  edit (the user). Case 2 wasn't run again: its language is covered by 3, 5
  and 8.
- **Paid checks by the assistant,** single requests, in all about 1.74 of the 3
  dollars agreed: the last 11.6 cents for finding 7's wording.
