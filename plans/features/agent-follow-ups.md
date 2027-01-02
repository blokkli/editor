# The agent: what's left

State on 2027-01-01, branch `poc-editorial-editing`. The system prompt was
written anew on 2026-12-26 and checked with the model, and everything that came
out of that check is built or closed. This file has only what is open. A done
entry is deleted, and so is its plan file: git has the record
(`git log --diff-filter=D --name-only -- plans/`). How it works is in
`docs/modules/agent/` and the `agent` skill.

## How this list is worked

- **One entry at a time, and Jan picks it.** Ask which one, with a short list of
  candidates, before researching any.
- **Proposed, decided, built.** The proposal has a recommendation from
  measurements and primary sources, in a plan file here, committed as
  `docs(plans)`. Jan decides. Then: specs first and seen failing,
  `bun run verify`, the E2E specs that fit, one local commit for all of it
  (code, docs, skill, plan), no push unless asked. The entry is deleted, and its
  plan file with it; what is left of it becomes a line here.
- **A check with the model:** Jan runs the conversations in the editor's "Model
  test" panel (`.claude/skills/agent/model-test/README.md`) and names the run.
  Or Claude runs one, after Jan's go for that check: Claude names its cases and
  its rough cost first (Jan, 2026-12-31). Without that go, Claude sends nothing
  to the real model. A handful of cheap cases, never a long list. The result is
  a `docs(plans)` commit of a line or two here: what is still to watch, and a
  number that later runs compare with.
- **A change of server code restarts the dev server** and drops an open
  conversation: `ddev nuxt restart` between two conversations, and Jan reloads
  the editor.
- **Weigh by how the agent is used** (the one production project): many short
  conversations of one task, new ones all the time, plans rarely. A
  conversation's start counts most.

## On another machine

- **Not in the repository:** the stored runs of the model test
  (`tmp/agent-test/`), needed only to compare a new run with an old one: those
  up to `reply-wording` (2026-12-28) are on the laptop, the later ones on the
  other machine. And the secrets (`.ddev/.env.web`, with the model's key).
- **After pulling:** `ddev start`, `bun run dev:prepare` in the container,
  `bun run styles:build`, then `bun run dev:prepare` on the host last (the stub
  in `dist/` has the paths of the side that ran it, and the host's
  `typecheck:playground` fails on the container's), and `ddev nuxt restart`.
  Only when they changed: `bun install --frozen-lockfile` in the container
  (`bun.lock`), and `ddev bake`, `ddev bake --source=fr` and
  `ddev bake --source=de` (`sandbox/drupal/`, the compositions' compiler; the
  model test's pages are the German site's).

## Numbers to compare with

Claude Sonnet 5.6 at `medium`, Claude Haiku 5.5 for the routing and rewrites.

- **The head:** about 11,100 tokens on the Strandbad page (2026-12-30): 9,287
  shared by every page and user, 1,307 by the editorial pages in German, the
  rest the page's own. Before the page's own part stood last: 10,850, 9,060 of
  them shared (the old prompt: 16,180). A token is 2.8 characters of the head
  and 1.8 of a tool's JSON result.
- **A conversation:** 7.0 cents, 5.4 without the head's write (20 conversations,
  2026-12-27 and 28). The routing's loads at the start: 2,100 tokens.
- **Against the old prompt,** over 13 conversations: 96 requests for 112, a
  third less input, 90.5 cents for 127.6.
- **The short run's first conversation** (cases 1 to 5): 27 to 31 requests.
- **The composition guide** is about 19,000 tokens, in every request after it
  was read.
- **The newer cases,** one conversation each (2026-12-29 and 30): cases 1, 3 and
  4 together 18 requests, case 7 in 3, cases 15 and 17 in 5, case 8 in 5, case
  11 in 3, case 13 in 4. A translation (cases 29 and 31): a read, one call of
  the writer, 3 requests, with 21,200 and 16,900 tokens of context at the end.
  Case 32 (clearing the marks): 3 requests, 1.2 cents. Case 33 (a question about
  a translation): 2 requests, 1.6 cents. On a page whose type is warm, a
  conversation writes nothing for an hour and reads 10,350 to 10,600 tokens.
- **A look at the page** (`take_screenshot`, the runs `take-screenshot` and
  `take-screenshot-fixes` of 2026-12-29): a screen of a phone is about 450
  tokens, a desktop's 1,500, a sheet of six phone screens 2,700. Its text: 900
  tokens for the chronicle's four screens. A new composition takes 5 requests
  for the 3 without a look, and about 3 cents more, when a fix comes of the look
  (cases 12 and 24: the fix and the second look are one response), and 4
  requests and 1.5 cents more when none does. The whole jubilee page on a phone:
  two calls in one response, 4.5 cents. A change to an existing composition
  after a look at it: 6 requests and 10.4 cents, half of it the guide (case 28).
  The tool's line in the head: 25 tokens. `edit_composition`'s definition, which
  the composition skill loads: 1,200 tokens.

## Candidates for the next entry

- **E2E specs that fail when the whole suite runs, and pass alone.** Not looked
  into.
  - `features/editable-field/open.test.ts`: "with Ctrl held, a double click
    opens the block's form" (2026-12-31, and 2027-01-01 in a run of 41 files)
    and "after a text above it grew, a double click still finds the text"
    (2026-12-31), at the test's 15 seconds and at no assertion.
  - `features/composition/measured.test.ts`, "compiles a verified, measured
    composition again, and measures it anew": once (2027-01-01), in a run of 41
    files right after `ddev nuxt restart`. The value it stored had no
    measurement.
  - The setup of `features/agent/tools/get_all_page_content.test.ts` (seven
    pages at once, 30 seconds).
  - `add-block-drag.test.ts`, "dragging a text block from the add-list adds it
    to the page": 15 seconds, in two of three full runs on the laptop
    (2026-12-31).
  - `diff-approval-chunks.test.ts`, "rejecting one <li> persists the hybrid":
    once (2026-12-31), the page still showed the old text after "Apply",
    although the save's request was sent. Not reproduced in 14 runs alone; by
    the code, the save didn't change the state.

## The current entry

**The agent's question: its finding, and several at once** (picked and built
2027-01-01). A call of `ask_question` has one to four questions, each with a
short header, and the question is text in the card. **Open: its check with the
model,** cases 8, 13 and 21. To see: a header of two or three words, what the
agent found in the question's text, a question per decision, and that the
unclear request of case 8 doesn't become four questions. The tool's definition
is about 250 tokens larger (estimated from its characters).

**Waiting for `artboard-deluxe` 0.2.1: a scroll to a block keeps the zoom**
(picked 2027-01-01): `scroll-keeps-zoom.md`. Every scroll of the editor ends at
100 % today, since the library takes `scale: 'none'` as the scale 1. The fix is
the library's (its own agent, from a brief); blökkli's part, the version and two
E2E checks, waits for the release.

## Proposed or noted, left for later (Jan)

- **A paragraph that hides its own content can't show a change that is being
  approved** (Jan, 2027-01-01: left out). The approval shows what a field in
  proxy mode or a composition hides; a paragraph with a state of its own (its
  own tabs, a closed accordion) has no documented way to be asked. The editor's
  `reveal` event carries the element, and the compositions' `onReveal` is the
  shape a composable for paragraphs would have. Today such a paragraph shows
  everything while editing, as the sandbox's accordion does.
- **The agent can't put an attached image on the page:**
  `agent-attached-image-upload.md`, undecided.
- **axe doesn't test what is hidden** (a composition's closed dialog and
  inactive tab, a block that a field in proxy mode renders out of sight):
  `axe-hidden-content.md`, undecided. Compositions aren't released. The agent's
  screenshots don't show a closed dialog or another tab either
  (`take_screenshot` can't click).
- **`QueryResult.images` for projects' own tools** isn't documented. The agent's
  own screenshots use it (`take_screenshot`, checked with the model in the run
  `take-screenshot`). To document once its edges are settled: an http site, more
  than four pictures.
- **No other model is asked after a request that the provider declines.** The
  turn ends with a notice. Anthropic's fallback (`fallbacks: "default"`) also
  needs a response's calls to wait for its end; OpenAI's refusals aren't
  recognised. To decide when the server's log shows declined requests ("The
  provider declined a request").
- **The charts module doesn't label its charts by itself.** A chart is read by
  its `aria-label`, by a screen reader and by the agent. ECharts writes one when
  its `aria` option is on, which only the site's transform does (the sandbox's
  `chartTransform.ts`). To decide: whether the module turns it on, and with
  which words (ECharts' own are English without a locale, and garble stacked
  charts).
- **Nothing of the model's thinking is shown** (2026-12-30, the run `thinking`).
  Sonnet 5.6 at `medium` writes no text before a call: 37 responses had 15
  thinking blocks, none with text (`thinking.display: "updates"`, a beta), so
  notes would have to be asked for in the system prompt. Titles (`"titles"`, a
  beta) came half in English in a German conversation, and less than a second
  before their block closed. The long wait is a large call, not the thinking: a
  composition's source takes up to about 22 seconds. If the wait comes up: show
  how far a large call is. Not tried: `"summarized"`.
- **Anthropic's tool search in place of `load_tools`** (an idea): the list of
  tools to load is 4,800 characters of the head. Its calls and results are block
  types of their own, OpenAI keeps `load_tools`, and it needs a model test of
  whether the model finds the right tools by searching.

## To watch in the next runs

What each change was and why is in the `agent` skill and the docs; here is what
its check left open.

- **A delegated translation** is made from the source language, and keeps what
  is still right. Not tried: a translation that is right and badly worded, an
  outdated place in a long text, fields without a translation among translated
  ones, and what the site's translation service says when it fails. Seen once
  each: "couloirs;" without the French space, and an added "pataugeoire".
- **The translation service** is for paragraphs without a translation. No case
  has such a page, and the dev site's service has no key.
- **The mark of an outdated translation:** one reply of three added that the
  change shows on the website once the page is published, which a mark never
  does.
- **The source language's texts** (`get_source_language_texts`):
  - a translation that the agent writes itself from the two texts it now reads,
    in place of the writer: not seen;
  - in case 31 the writer got the four marked texts without the title and the
    lead (six before); the result was the same;
  - case 34 (a reader on the German page asks about the French translation) took
    3 requests for 1: the model loaded `search_content`, `web_fetch` and
    `get_all_page_content` and searched the site before it answered.
- **The page's own part stands last in the system prompt.** Not in the run: a
  second page of a type within the hour, which the change is for. Its first
  request should write nothing for an hour.
- **A question's options have a description.** Not in the run: cases 18 and 21,
  an answer that the user typed (`ownAnswer`), and two options with the same
  label. The double listing of the options that the production project shows
  wasn't seen: it needs a model that writes text before its calls.
- **The other prompt texts:** the summary's prompt stayed as it was. Case 23's
  instruction to the writer still has "kurze, aktive Sätze" and "füge nichts
  hinzu", which the writer has too.
- **A rewrite keeps to what the text says** (the skill says so since
  2026-12-29). In one conversation of four the model first wrote "springen Sie
  beim Steg in den See" and took it back in the same turn: a request and an
  approval more, and a reply that doesn't mention it.
- **A plan rejected with a reason** is answered with a new plan. No run has
  shown a reason that leaves one change, one that drops the task, or the message
  after a rejection without a reason.
- **The devices of a second look.** After a fix, the agent looks again where the
  fix shows: on the desktop only when the source confines the change to it, on
  both otherwise. A fix that can show on the phone and isn't looked at there
  would be a finding.
- **«Mach die Seite attraktiver.» gets `take_screenshot` from the routing** in
  three answers of three. No conversation of case 8 has run with the tool
  loaded: whether it looks at the page, and what that costs.
- **The routing's picks differ by press.** Of three answers each:
  - a restructuring of the page got both reads of it in one
    (`get_page_structure` and `get_all_page_content`), and the model calls both;
  - a fix of hard texts got tools beside its skill in one;
  - a change to a selected composition got `get_composition` in two, and
    `get_paragraph_context` with `update_text_fields` in the third;
  - one answer of 213 came without a call (logged: nothing is loaded then, and
    the agent talks in the interface's language).

## Known and left as it is

The screenshots:

- A model before Claude 4.7, or another provider's, scales a sheet of several
  screens down: small text is hard to read there (in the docs).
- A header that stays at the top of the window covers the top of a paragraph
  that the window was scrolled to, as for a visitor (in the docs).
- A picture that two results of one response have is lost in both when only the
  second found no room: a lost image is recorded on its entry by its id. The
  summary that follows makes room for another look.
- After a retry or an edit, the pictures of the removed calls stay in the
  browser's database until the conversation is deleted (30 days at most).
- A prompt's pre-seeded result has no pictures.

The conversation:

- Nothing limits a turn whose calls succeed (the most responses in a turn of the
  model test: 11). A limit needs a measurement first.
- A turn that a closed connection cut off isn't recovered: the user gets their
  message back in the input.
- A conversation that can't be continued isn't shown read-only.
- A conversation deleted in the admin while a panel shows it is stored again by
  the panel's next save.
- A stored user message that fails its schema gets a new id when it's read
  (`app/helpers/parseConversationData.ts`) and would count as lost.
- A summary that the provider declines reads as any error. A conversation over
  its ceiling can't go on then, and nothing says to start a new one.
- The user switches languages in the middle: the agent keeps to the first
  message's until it's asked for another.
- A stopped response's output tokens aren't counted: the API reports them with a
  response's end.
- Every change applies at once: no built-in tool sets `requiresApproval`.
- `retry_tool_call` has no path for a property name with a ".", and no handle
  for a server tool's refusal.

The panel:

- Images come in by paste and drop only, and none can be added while a sent
  message is edited. A whole page as one screenshot can't be read (scaled to 464
  px in width); split into several images it could, at about 15,000 tokens.
- A toast lies over the panel's buttons for six seconds.
- A question's text is plain: no markdown, and a paragraph's UUID in it is no
  link (`paragraphUuids` shows the paragraphs on the page instead). They stay
  selected when the next question of the call names none.
- A response that was stopped because it was bad can't be rated.
- The notice of an editor that another tab locks shows `bk_mdi_select_window`.
  Whether that is the better icon Jan asked for was never said.

The approval of text changes:

- Its panel lies over the right of the page when no sidebar was open: the page
  stays centred in the old width. No issue (Jan, 2026-12-31).
- Under the panel, the agent's stop button can't be reached. "Cancel" rejects
  the changes, and the agent answers.
- A change that the page doesn't show is shown once it's the current one (a
  slider's image, a composition's tab or dialog), and has no note until then
  (Jan, 2027-01-01: the note is for what truly can't be seen). "Not shown on the
  page" is only on a change that the page can't show: in the Structure view, a
  field that nothing renders, and one that stayed out of sight when it was the
  current change. Nothing tells the last beforehand, so its note comes when the
  user first goes to it. A box that isn't seen counts as shown: a clamped text,
  a text behind something else.
- A block that mounts later than a second after a slider showed it, and isn't
  the current change's, has its preview without an element until the user goes
  to its change.

The reads and the checks:

- The editor is hidden while axe runs, on every page. A composition's contrast
  needs it (126 texts looked at on the jubilee page, 13 with the editor shown);
  on pages without one no finding differs, and it stays (Jan, 2026-12-31: only
  the artboard's position after it was fixed).
- The read leaves an embed's `<iframe>` out: it doesn't say what is embedded.
- `search_text` and `find_paragraphs` search an element's text, not its name (an
  `aria-label`), and weren't looked at for blocks out of sight.
- A finding in a block out of sight has no `field`.
- `get_bundle_info` is still asked for the kinds of a type's content fields.
- The German readability score takes the period of "Fr. 80.–" and "22.00 Uhr"
  for a sentence's end (`getSentences`, the readability module's `builtin.ts`).

The routing:

- A rewrite of several texts starts without `delegate_text_rewrite`: the model
  loads it itself (1.2 seconds, 0.4 cents). Left (Jan): the skill's description
  stays.
- `find_paragraphs` is called in no conversation of any run. Kept (Jan), and no
  longer offered to the routing. To look at again with the production project's
  conversations.
- A change to a selected paragraph from the library gets `update_text_fields`
  (920 tokens). A rare case, and the library skill's sentence stays (Jan).
- What the model loads after it has read the page the routing can't know: six
  requests that only load in a run's 14 conversations.
- `bun run agent:routing` takes a skill's tools from the run's loads: after a
  change of a skill's `tools`, a new run has to come first.
- A read that the editor runs ahead of the model's first request was measured
  and not proposed: a second saved, and about nothing in money.

The writer of a delegated rewrite:

- The small model writes "Außerdem" at a sentence's start, on a site whose rules
  say "always ss, never ß" with two examples, which are in its system prompt
  (case 22: in both runs of `stream-record` and `stream-record-fix`). The words
  it spells with "ss" there are in the texts it was given. With the rules of
  German alone (the run `stream-language`, three conversations, the site's skill
  changed by hand): once more in three first requests, "Zudem" once, and
  "ausserdem" within a sentence once. So rules for the written language alone
  don't cure it, and three runs don't show whether it is rarer. Left (Jan):
  blökkli corrects no text after it's written. A site can name the word in its
  own rules.

The model test doesn't reach a user whose skills or tools differ, nor debug
mode. A code fence around a rewrite's response would end up in the last field's
text: not seen.

## For the release

- **A spec that pins the stored conversation's schema to `STATE_VERSION`**
  (`server/helpers/storedState.ts`), so that a change of the format fails until
  the version is raised. Not before: until then the format may change.
- **For the release notes:**
  - conversations stored up to `2.0.0-alpha.74` can't be restored;
  - a system prompt section has a `scope` (`site`, `skills`, `pageType`, `page`)
    in place of `cacheGroup`. A section about a kind of page is a `pageType`
    one: without a scope it stands last, and every conversation writes it anew;
  - the tool `get_page_text` is gone (`get_all_page_content` has what a
    paragraph shows);
  - a model has an `effort`, and the sandbox runs `claude-sonnet-5-6` at
    `medium`: the production project switches with the release (Jan);
  - the "Analyze" panel no longer reports a page without an H2, and axe reports
    what is the content's (`scope: 'page'` has the rest);
  - the secrets' new names and the peer dependencies:
    `plans/compositions-trial.md`.
- **To ask about the production project:** whether a prompt or a skill of its
  own names `get_page_text` or `find_paragraphs`; whether it relies on the "no
  H2" finding; whether it has fields in proxy mode; whether its editors attach
  images; whether its backend has an alt text generator.

## Never tried

Only read in the docs or covered by unit specs: reasoning sent back to OpenAI
(no key here), the routing with an OpenAI model, a response with an empty text
block before a reasoning block, `redacted_thinking` blocks, `edits` in a
`retry_tool_call` of the model, and a response that the provider declines (it
can't be asked for).

Of the screenshots: a tool's pictures sent to an OpenAI model (the shape has a
spec), a page with a `<canvas>` (drawn in one case and blank in others in the
first trial, before the tool), a paragraph beside the window in a real page (a
carousel: a unit spec only), and whether the agent's compositions are better
since it looks at them (the composition skill's model test can answer that).

Dropped: strict tool use (`strict: true`). It wants every key of an object
listed, the tools it's for take objects whose keys aren't known ahead, and a
request takes only 20 strict tools. Worth another look if transcripts show calls
refused for their shape.
