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
