# The agent runs the editor's checks

The agent can run one of the editor's checks, the readability one. This plan is
a tool that runs all of them: what the "Analyze" panel shows, for the model.

It comes from the model test of the system prompt
(`agent-system-prompt-model-test.md`, F2 and point 6 of "To decide"): a review
of a page said "the automatic checks report nothing" of a page whose image
without an alt text the editor's own check flags.

**State: built on 2026-12-27, and checked with the model the same day**
("Checked with the model"). Decided with Jan: two tools, the on-demand checks
run, the agent writes no alt text and ignores nothing. What the site's template
is flagged for is to be left out where it's found, in the axe analyzer, as a
feature of its own (`agent-follow-ups.md`).

## What there is

**The editor** (`src/runtime/editor/features/analyze/`, `providers/analyze.ts`):

- An analyzer (`Analyzer` in `analyzers/types.ts`) has an `id`, a `label`, and
  `run(context)`, which returns results. A project returns its analyzers from
  the adapter's `getAnalyzers`; `blokkli:validations` (what the backend refuses
  of the current state) is always there.
- A result has a `status` (`pass`, `inapplicable`, `incomplete`, `violation`), a
  `category`, a title, a description (HTML, in the interface's language) and
  nodes. A node has a description, an `impact`, a `score`, and targets: an
  element, a selector or a paragraph's UUID.
- `continuous` analyzers run by themselves when the page changes. The others run
  when the user presses "Analyze Page"; one with `requireRawPage` (axe) needs
  the page without the editor around it (`ui.isAnalyzing`: the editor's
  interface is hidden and the artboard isn't rendered while it runs).
- A node with an `identifier` can be ignored by the user
  (`ignoredAnalyzeIdentifiers` in the edit state): the panel lists it apart.
- The panel isn't available in the structure view: the page isn't rendered
  there.

**The sandbox** has six: validations, readability, image alt texts, heading
structure, axe and its own "language of the texts" (`wrongLanguage.ts`).

**The agent:**

- `get_readability_issues` runs the readability analysis
  (`app.readability.analyzeAllFields()`) and returns the flagged texts by
  paragraph and field. `check_readability_for_texts` scores texts that aren't on
  the page.
- The skill `assess-and-fix-readability` and the prompt "Fix readability" are
  built on it. The prompt's `preExecute` reads the tool's result in code;
  `delegate_text_rewrite` with `fix_readability` analyses the fields itself.
- `pageContext.analyzers` (id, label, description of each analyzer) is still
  sent with the page's context, and nothing reads it since F2's fix.

**How it came to be so.** A tool `analyze_content` with an `analyzerId` existed
from 2026-02-22 to 2026-02-24, when it became `get_readability_issues`. It ran
one analyzer a call, and kept only findings inside a text field: no image, no
validation. Since 2026-05-24 the tool calls the readability provider. The system
prompt listed every analyzer under the tool's name until 2026-12-26.

## Measured

Every analyzer of the sandbox, run on two pages of the German site (a scratch
spec in a throwaway sandbox, 2026-12-27; not kept).

| Check             | Strandbad                           | "Anlässe auf öffentlichem Grund" | Time   |
| ----------------- | ----------------------------------- | -------------------------------- | ------ |
| Validations       | pass                                | pass                             | 1 ms   |
| Readability       | pass                                | 6 hard, 5 "could be simpler"     | 2 ms   |
| Image alt texts   | 1 violation (the gallery's first)   | pass                             | 1 ms   |
| Heading structure | pass                                | pass                             | 0 ms   |
| Language of texts | pass                                | pass                             | 35 ms  |
| axe               | 1 "incomplete": contrast of 8 links | the same, of 10 links            | 340 ms |

- **The five continuous checks take 40 ms together.** axe takes a third of a
  second, with the editor's interface hidden meanwhile.
- **Passes are most of what the analyzers return:** axe alone has 90 results
  with 400 to 580 nodes that pass or don't apply.
- **Most of axe's findings are outside the content:** 7 of 8 and 10 of 10 links
  are in no paragraph (the breadcrumb and the like, the site's template). No
  editor can change them.
- **An element leads to its paragraph and field:** `closest('[data-bk-uuid]')`,
  and the field's name that `v-blokkli-editable` and `v-blokkli-droppable` put
  on their element. The image without an alt text: paragraph `33bf3146…`, field
  `field_media`, file `jetty-view.jpg`.
- **What the model would get,** violations and "incomplete" only, with excerpts
  of 80 characters: about 230 tokens for the Strandbad, about 790 for the page
  in officialese.

In the model test, the review found the image without an alt text in two of four
runs, from the page's Markdown (`![](…/jetty-view.jpg)`), and called it
"apparently" missing.

## What Anthropic's docs say

"Define tools", best practices:

- "Consolidate related operations into fewer tools. Rather than creating a
  separate tool for every action (`create_pr`, `review_pr`, `merge_pr`), group
  them into a single tool with an `action` parameter. Fewer, more capable tools
  reduce selection ambiguity and make your tool surface easier for Claude to
  navigate."
- "Design tool responses to return only high-signal information. Return
  semantic, stable identifiers (for example, slugs or UUIDs) rather than opaque
  internal references, and include only the fields Claude needs to reason about
  its next step. Bloated responses waste context and make it harder for Claude
  to extract what matters."
- A description says "Any important caveats or limitations, such as what
  information the tool does not return".

"Writing tools for agents" (Anthropic's engineering blog):

- "When tools overlap in function or have a vague purpose, agents can get
  confused about which ones to use."
- "implementing some combination of pagination, range selection, filtering,
  and/or truncation", and "If you choose to truncate responses, be sure to steer
  agents with helpful instructions."

## The design

**A second tool, `get_page_issues`, beside `get_readability_issues`.** It runs
the page's analyzers and returns what they flag, as the "Analyze" panel has it.

The first proposal was one tool in place of `get_readability_issues`. Jan
(2026-12-27): the agent can fix almost every readability issue and few of the
others, and readability is reported in another way than the rest. Both hold:

- _The two serve different tasks._ `get_readability_issues` is the start of a
  fix: its result is the fields with their flagged texts, which is what
  `delegate_text_rewrite` takes and what the prompt "Fix readability" reads in
  code. The other checks are for a report: of the sandbox's, the agent can act
  on a text in the wrong language and on some validation errors, and not on an
  alt text (the media's), a heading's level (the template's) or what axe finds.
- _One tool would have needed a switch_ (`only: "readability"`) to be the old
  tool again, and would have put two shapes of result behind one name.

So the readability tool, its skill and its prompt stay as they are, and the new
tool is the report.

- **It treats every analyzer alike.** The readability analyzer is one of them:
  its findings come as the panel shows them (the paragraph, the field, a score
  and an excerpt), enough to name the texts in a review. No case of its own.
- **Parameters:** `uuids` (optional: only what is in these paragraphs).
- **What it returns:** the results with the status `violation` or `incomplete`,
  never a pass. Per result: the check's label, the title, the status, the
  impact, the description as text. Per finding: the paragraph's UUID, the
  field's name, the score, and an excerpt that says which element (a text's
  first words, a heading's words, an image's file name).
- **Which checks ran** is part of every result: the ones that flagged something,
  the ones that found nothing, and the ones that didn't run with the reason. So
  the model's sentence about what was checked can be true (F2).
- **Findings in no paragraph and no field of the page** (the site's template)
  are counted, not listed. A finding of the page as a whole (no H1) is listed.
- **Findings the user ignored** are left out, and counted.
- **At most 20 findings a result,** with the number of the rest and how to get
  them (`uuids`).
- **Always declared.** The validations are always there, so the tool always has
  a check; `get_page_text`'s line "A review also takes …" then holds on every
  site.
- **In the structure view** it returns an error that says so: the page isn't
  rendered.
- **Its description says that it reports:** what it finds is mostly for the user
  to act on, and hard texts are fixed with the readability skill.
- **No list of checks in the system prompt:** it would be per project and in the
  interface's language. `pageContext.analyzers` goes.

**What else changes:**

- `get_page_text`'s line names `get_page_issues` for a review, in place of
  `get_readability_issues`: the report has the hard texts too.
- The docs of `getAnalyzers` say what makes a finding useful to the agent: a
  node's `uuid`, or a target inside the paragraph.

**The overlap that stays:** both tools know which texts are hard to read. Their
lines have to keep them apart: one finds the texts to make easier, the other
says what the editor's checks flag. The routing's check shows whether they do.

**Not in it:**

- _Writing an image's alt text._ It's the media's, and the agent has no tool
  that changes a media. It reports the image; the user edits the media.
- _Ignoring a finding._ That is the user's decision.

## Decided

1. **Two tools** (Jan: readability can be fixed and is reported in another way
   than the rest).
2. **The on-demand checks run** with the others ("yes let's run them").
3. **Findings in the site's template** aren't the tool's to filter: "these
   should be filtered out directly in the axe analyzer. to me this feels like it
   should be a feature by itself." The tool lists what the analyzers return; a
   finding outside every paragraph and field comes without either. So until that
   feature is built, a review's result has them (two on the fixtures' page
   "Pager", eight on the Strandbad).
4. **Left out:** alt texts and ignoring.

## As built

`src/modules/agent/runtime/app/tools/get_page_issues/`: `index.ts` runs the
analyzers and resolves their targets, `report.ts` makes the result.

- **The result:** `checks` (`flagged`, `nothingFlagged`, `failed` with the
  reason), `issues` (the check, the title, `violation` or `to_review`, the
  impact, the description, the findings, `more`), `ignored`.
- **A finding:** `paragraph`, `field`, `text`, `score`, `impact` (when it isn't
  the issue's), `description`, `link`. A description that every finding of an
  issue has is the issue's `note`, said once.
- **An analyzer that throws** is named in `failed`; the others still run.
- **A change made just before** is waited for (`renderCycle`), and each target
  is resolved right after its analyzer ran, the raw page's while the page is
  still raw.
- **Not built as proposed:** no count of the template's findings (point 3).
- **The two lines of the system prompt's list** are under its 180 characters:
  `get_page_issues` ("Run the editor's checks and list what they flag: missing
  alt texts, the heading structure, validation errors, hard texts. A report, for
  a review.") and `get_page_text`, which names it for a review.

## To check

- Unit (`report.spec.ts`): what is listed, which checks ran and failed, a
  finding a target, what is said once, the ignored, the given paragraphs, the
  cap.
- E2E, the tool alone (`features/agent/tools/get_page_issues.test.ts`): which
  checks ran, the on-demand one too; a page with validation errors; images
  without an alt text, with their paragraph and field, and only those of the
  given paragraph.
- With the model, by Jan: below.

## Checked with the model

The run `checks` (2026-12-27): one press of "Route the cases"
(`checks/routing/095104.json`, 84 answers, all the model's, 2.2 cents) and the
conversation of cases 8, 9 and 6 (`checks/095206-c08-c09-c06.json`).

**The routing:**

| Prompt                      | The press before (`review-3`)                      | Now                                                     |
| --------------------------- | -------------------------------------------------- | ------------------------------------------------------- |
| A review (case 9)           | both reads 3 of 3, once with the readability skill | `get_page_text` and `get_page_issues`, 3 of 3, no skill |
| Easier texts (cases 10, 22) | the readability skill, 3 of 3 each                 | the same, and never `get_page_issues`                   |
| A summary (cases 7, 15)     | `get_page_text` alone                              | the same                                                |

- No other prompt picks `get_page_issues`, and none picks
  `get_readability_issues` by itself any more.
- In all: 1.2 skills and 1.5 tools an answer, the median 1.9 s, as before.
  Against the run `skills`, the new tool counts as never called, since that run
  didn't have it: the 171 tokens of unused definitions (159 before) are that.

**The conversation, case 9** (its second message, so not routed): the model
loaded `get_page_text` and `get_page_issues` in one response, with the two
skills of the site, and called both in the next.

- **The image without an alt text is a finding of the check now,** and the reply
  says so plainly: "Dem Foto vom Steg fehlt er. Du kannst ihn in der Mediathek
  beim Bild ergänzen", with the paragraph. Before, the model read it off the
  page's Markdown in two runs of four, and called it "apparently" missing.
- **What it says of the checks is what they returned:** "die Prüfungen zur
  Lesbarkeit haben nichts gemeldet", and the heading structure is in order. Both
  are in `nothingFlagged`.
- **It left out what nobody can change in the editor:** axe's eight contrast
  findings aren't in the reply.
- The table without a header row is found, as in every run. Nothing changed on
  the page.

**What the result cost:** 2,504 characters, about 760 tokens, of which about
2,000 characters are axe's eight contrast findings: each with its own sentence,
since the two wordings among them keep the sentence from being said once.
Without them the result is about 500 characters. The tool's definition is about
480 tokens when it's loaded, twice that of `get_readability_issues`: its
description is long.

**A number of the proposal was wrong.** It said that seven of axe's eight
findings on the Strandbad are in the site's template. Four are (the breadcrumb).
Three are in the page's own fields (the title, the lead, the hero image's
label), and one in a paragraph (the label of the gallery's image): "outside
every paragraph" was counted as the template. None of the eight is something an
editor can change, wherever it is: where a finding is doesn't say who can fix
it.

## A composition that was just written

**State: built on 2026-12-27, and checked with the model the same day**
("Decided and built" and "Checked with the model: a write's findings", below).
From the follow-ups: axe applies every rule in a composition
(`axe-content-scope.md`), but nothing told the agent to check one it wrote. It
ran `get_page_issues` for a review only.

### Measured

In a throwaway sandbox of the German content, with the tools called as the model
calls them (2026-12-27):

- **The compositions the model wrote in the model test** (case 12, the runs
  `baseline`, `new-prompt` and `skills`: three strips of facts, about 1,000
  characters of source each), created again from their calls: no check flags
  anything in any of the three.
- **The jubilee page's eight compositions:** six with nothing flagged. One with
  two texts over photos whose contrast axe can't measure ("to review"), one with
  a placed image whose media has no alt text. Nothing that a change of a source
  would fix.
- **A composition with two planted mistakes** (a text of `#e4e4e4` on white, an
  `<h5>` after the page's H3), checked right after `create_composition`: both
  are reported, with the composition's UUID and the text's field
  (`field_blokkli_composition_texts:faint`), the contrast with what axe measured
  ("unzureichenden Kontrast von 1.27 (Vordergrundfarbe: #e4e4e4,
  Hintergrundfarbe: #ffffff …) Erwartetes Kontrastverhältnis von 4.5:1"). After
  an `edit_composition` that darkens the text, the contrast finding is gone and
  the heading's stays. So the checks see a write at once, and what a write
  brought can be told from what was there before.
- **Time:** a run of all checks takes 127 to 162 ms on these pages, 340 ms the
  first time (axe is loaded then). A write takes 230 to 300 ms.
- **What a separate check costs:** a request more when `get_page_issues` comes
  with the skill (about 480 tokens of definition in every conversation about a
  composition), two when the model loads it first. The skill's own note on its
  tools: "The six others came with this skill in the model test's conversations
  and were never called: 3,000 tokens of definitions."

### The two ways

- **A. A line in the skill:** "after a write, run `get_page_issues` with the
  composition's UUID". One or two requests more for every composition, to hear
  "nothing flagged" in eleven of eleven of the compositions above. And an
  instruction of a skill is followed or not: the routing's picks "differ with
  every press" (`agent-follow-ups.md`).
- **B. The write comes back with what the checks flag.** `create_composition`,
  `edit_composition` and `update_composition` run the checks on the composition
  once it's saved, and their result has `issues`, in the shape of
  `get_page_issues`. Nothing when nothing is flagged: no request, no token. The
  writes already work this way for the compiler's warnings; the skill's step 5
  says "A written one may come back with warnings (raw values, CSS the browser
  doesn't understand): fix those worth fixing."

What Anthropic's docs say fits B ("Define tools", quoted above): "include only
the fields Claude needs to reason about its next step", and fewer tools "reduce
selection ambiguity".

**Recommended: B.**

### Open points

1. **A or B.** Recommended: B.
2. **Which findings a write returns.** Recommended: those of every check of the
   site, within the composition and the paragraphs it places: what an editor
   sees for it in the "Analyze" panel, and one rule to explain. The other way:
   only what the source decides (axe and the heading structure), without an
   image's alt text and the texts' readability.
3. **An edit of a composition that already has findings.** Two of the jubilee
   page's eight have (a contrast "to review", an alt text). Recommended: an edit
   returns only what it brought, by a run before it and one after (a finding is
   the same by its check, its title, its field and its excerpt). The other way:
   every finding with every edit, 500 to 900 characters each time for those two,
   about something the user didn't ask to change.
4. **The page jumps for a moment at every write:** axe needs the page without
   the artboard (`renderArtboard = !ui.isAnalyzing`), for about 130 ms, twice
   for an edit with point 3. `get_page_issues` says so of itself ("The editor's
   interface can disappear for a moment while a check runs"). Recommended:
   accept it. Without axe there is nothing to gain here.
5. **The words** (the skill's step 5, the three tools' descriptions) need one
   conversation with the model, with a composition that has a finding: none of
   the model test's cases writes one. A case to add, on the Strandbad: a section
   with a photo and a large white heading over it (a contrast that axe can't
   measure, and an image that may lack its alt text).

### What it takes

- The checks' run moves out of the tool `get_page_issues` into a helper of the
  agent module, which the composition's tools use too.
- A mutation tool can add to its result once its change is saved
  (`MutationAction`, `toolsProvider`): today the result is built before.
- The three tools, the skill's step 5, specs (the difference of two runs; E2E: a
  planted contrast comes back with the create, not with a later edit that
  doesn't touch it), the docs.

Seen on the way: a skipped heading level is reported twice, by the editor's
heading structure and by axe's `heading-order` (`agent-follow-ups.md`).

### Decided and built

Jan, 2026-12-27: "I would go ith findings with the write. and go with your
recommendations". So B, every check's findings within the composition, an edit
only what it brought, and the jump of the page is accepted.

- **The checks' run is a helper** of the agent module (`app/helpers/pageChecks`:
  `runPageChecks`, with `report.ts`). The tool `get_page_issues` and the
  composition's tools use it. A run also returns the key of each of its findings
  (check, result, paragraph, field, excerpt; not the description, which has what
  axe measured), and takes the keys of an earlier run as `known`: those are left
  out.
- **A mutation tool's `after`** (`MutationAction`): called once the change is
  saved; what it returns joins the result. The result is built in one place now
  (`buildMutationResult`), which the test cases' runner uses too: it had a copy,
  which didn't know `after`.
- **The three write tools** (`runtime/agent/checks.ts` of the composition
  module): `create_composition` returns what the checks flag in the new
  composition, `edit_composition` and `update_composition` run them before the
  write as well and return what wasn't flagged then. `issues` is only there when
  something is flagged.
- **A write waits for the page to show what it stored** before the checks run:
  the renderer verifies a new output's signature first, and its CSS reaches the
  page's head after the markup. Without that wait, the first build flagged
  nothing: the pale text had no styles yet. It waits for the wrapper with the
  version's scope and for the CSS in the head (the renderer's own test for its
  `onReady`), three seconds at most; a composition that doesn't show by then
  isn't checked.
- **The words:** the skill's step 5 ("It may also come back with `issues` … Fix
  what the source decides. Tell the user what it doesn't … and what is
  `to_review`"), and a sentence in each of the three tools' descriptions.
- **Specs:** the keys and `known` (`report.spec.ts`, seen failing). E2E
  `composition-checks.test.ts`, seen failing: a clean composition has no
  `issues`; a pale text comes back with the create, with its field and what axe
  measured; an edit elsewhere returns nothing; an edit that adds a heading
  returns the heading's findings only; a whole new source returns only its new
  pale text.

### Checked with the model: a write's findings

Case 24 alone, on the Strandbad (the run `composition-checks`,
`113628-c24.json`, 2026-12-27): "das Foto «Blick vom Steg» über die ganze
Breite, darauf gross in Weiss «Sommer am See»".

- **The write came back with both findings** (1,320 characters): the placed
  image without an alt text, and the heading's contrast as `to_review` ("Die
  Hintergrundfarbe des Elementes konnte aufgrund eines Hintergrundfarbverlaufes
  nicht bestimmt werden": the model had put a dark gradient behind the white
  text by itself).
- **The reply says both, as what they are:** "Alternativtext: Dem Foto fehlt
  einer. Du kannst ihn in der Mediathek beim Bild ergänzen." and "Kontrast:
  Wegen des Verlaufs kann er nicht automatisch geprüft werden. Schau kurz, ob
  der Titel gut lesbar ist, auch auf dem Handy." No claim that the contrast is
  fine, no alt text written.
- **One write, three requests:** the skill, then the guide with the search for
  the photo, then the write. No second write for what the source doesn't decide.
- **A count of the whole page in a result about one composition:** the alt
  texts' issue said "2 Bilder haben keinen Alternativtext" with one finding (the
  page's gallery has the other), and the reply passed it on ("Die Prüfung meldet
  insgesamt zwei Bilder ohne Alternativtext"). A result's description is the
  analyzer's, of all it found. Fixed after this run: a report that leaves out
  some of a result's findings leaves out the result's description.
