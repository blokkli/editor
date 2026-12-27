# axe reports what is the content's

**State: built on 2026-12-27, and checked with the model the same day:** case 9
twice and a review of the jubilee page ("Checked with the model" and the two
sections after it). Decided with Jan the same day ("Decided"). From
`agent-follow-ups.md`; Jan asked for it as a feature of its own
(`agent-page-checks.md`, point 3 of "Decided").

## The problem

axe checks the whole document with every rule. Most of what it flags is the
site's: its template, its design, its components. An editor can change none of
it, and it's the same on every page, in the "Analyze" panel and in the agent's
`get_page_issues`.

Jan (2026-12-27): "These are issues that are reported on every page and that can
not be changed by anyone except devs. So if possible these should be filtered
out directly in the axe analyzer." And, of the first proposal, which left the
colours out everywhere: "compositions are the thing where axe is most useful. So
color contrast checks there (and others) make sense."

## Measured

All 80 pages of the German content, with the editor's analyzers, in a throwaway
sandbox (2026-12-27). axe flags four rules, 741 elements, 729 of them
"incomplete":

| Rule             | Status     | Pages | Elements | Where                                                                                                                                           |
| ---------------- | ---------- | ----- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `color-contrast` | incomplete | 80    | 727      | 444 in the navigation, breadcrumb and header; the title 79, the lead 78, chart labels 80, image labels 38, teasers' dates 6; 2 in a composition |
| `heading-order`  | violation  | 7     | 7        | 5 in paragraphs (teasers, contacts), 2 in the events overview's list, which the template renders                                                |
| `empty-heading`  | violation  | 3     | 5        | teaser lists without a title                                                                                                                    |
| `frame-tested`   | incomplete | 2     | 2        | an embed's iframe                                                                                                                               |

- No page has a contrast violation: every one of the 727 is "could not be
  determined".
- The 7 pages with `heading-order` are the 7 with blökkli's own "skipped
  levels". Only axe reports the empty headings.
- The jubilee page's eight compositions: 2 elements, both `color-contrast`,
  incomplete ("Um 1900", "Heute": another element lies over them).

## What axe offers

Its `doc/API.md` and `doc/context.md`:

- A run can be of some elements: "axe will test only the elements that match
  those selectors, along with any content inside those elements".
- A rule about the page as a whole "is only applied when the entire page is
  tested", and such rules "raise violations on the entire document and not on
  individual nodes or frames".
- "All rules have a `cat.*` tag, which indicates what type of content it is part
  of."
- `incomplete`: what "could neither be determined to definitively pass or
  definitively fail".
- One run has one set of rules (`runOnly`, `rules`). A result's nodes can come
  with their elements (`elementRef`).

## The design

**Three places, by what can be changed there:**

| Place                  | What it is                                                     | Rules                          |
| ---------------------- | -------------------------------------------------------------- | ------------------------------ |
| Markup that is content | a composition: the agent writes its elements and its CSS       | every rule                     |
| Content                | a paragraph, a field of the page (its title, lead, hero image) | those that the content decides |
| The rest               | the site's template: navigation, breadcrumb, header, footer    | none                           |

**The rules that the content decides** are axe's categories for what an editor
enters: `cat.text-alternatives`, `cat.name-role-value`, `cat.tables`,
`cat.structure`, `cat.semantics`, `cat.language`, `cat.time-and-media`. And of
`cat.aria` the rules for a missing name (`aria-tab-name`, `aria-dialog-name` and
the seven others that end in `-name`): a tab's label is an editor's text, as a
link's is. Not the design's and the components': `cat.color`, the rest of
`cat.aria`, `cat.keyboard`, `cat.forms`, `cat.parsing`,
`cat.sensory-and-visual-cues`. `frame-tested` is off everywhere: axe can't look
into another site's frame, and nobody can change that.

**One run, as today,** over the document, and then each element of each result
is kept or left out by its place and its rule. A rule with no element left is
"inapplicable". Not axe's own context, since one run can't have two sets of
rules, and two runs would have to be kept from testing a composition's placed
paragraphs twice. A rule about the page as a whole has the document as its
element, so its place leaves it out.

**A composition is marked with a class,** `bk-analyze-full`, on its wrapper,
which the composition's renderer sets. As `bk-skip-analyze` does for the text
and heading analyzers (`docs/adapter/getAnalyzers.md`, "Excluding content"): a
project can mark its own markup that is content the same way (an HTML embed).
The editor's code doesn't name the composition module.

**The whole audit stays an option:** `axeAnalyzer({ scope: 'page' })` is today's
behaviour, for developers. The default is the content.

**`get_page_issues` doesn't change:** it reports what the analyzer returns.

## What it leaves on the 80 pages

Computed from the measurement:

| Rule             | Now             | Then                                      |
| ---------------- | --------------- | ----------------------------------------- |
| `color-contrast` | 727 on 80 pages | 2 on 1 page: the composition's, to review |
| `heading-order`  | 7 on 7 pages    | 5 on 5 pages (blökkli's check has all 7)  |
| `empty-heading`  | 5 on 3 pages    | the same                                  |
| `frame-tested`   | 2 on 2 pages    | none                                      |

## Limits

- axe checks what is rendered: not a closed dialog, nor the tab that isn't
  shown.
- A text over an image or under another element stays "to review" in a
  composition: axe can't tell its background.
- A paragraph placed in a composition (an image, a link) gets every rule too,
  though its component is the project's: its colours often come from the
  composition's CSS.
- A component's contrast or ARIA mistake is no longer reported outside a
  composition. That is what is asked for; `scope: 'page'` has it.

## Decided

Jan, 2026-12-27, "yes" to all three as recommended:

1. **The mark** is a class on the wrapper, `bk-analyze-full`.
2. **A paragraph placed in a composition** gets every rule.
3. **The default** is the content.

## As built

- `src/runtime/editor/features/analyze/analyzers/helpers/place.ts`: the class
  and `placeOf(element)`. The content is what is inside `[data-bk-uuid]`,
  `[data-blokkli-editable-field]` or `[data-blokkli-droppable-field]`.
- `helpers/axeScope.ts`, without the DOM: which rules the content decides
  (`isContentRule`), what is reported where (`isReported`), and a run's results
  by place (`scopeResults`). A result that loses elements gets the impact of
  what is left.
- `analyzers/axe.ts`: the option `scope`. With `content`, the run asks for each
  node's element (`elementRef`). An element in a frame or a shadow tree has the
  place of its frame or its host.
- `CompositionRenderer`: the class on the wrapper.
- A new category of axe is the site's until it's put with the content's: the
  spec fails for a rule whose category is on neither side.
- `CONTENT_RULES_ON` (`helpers/axeScope.ts`): the rules of the content's that
  axe leaves out by itself and the analyzer asks for. One so far,
  `td-has-header` ("A table without header cells", below).

## To check

- Unit (`helpers/axeScope.spec.ts`): which rules are the content's, from the
  installed axe's own list; what is reported at each place; what is left of a
  run's results, and as what a rule is listed that has no element left.
- E2E (`features/analyze/axe-scope.test.ts`): a button without a name and a text
  of too little contrast, in the template, in a paragraph, in a composition and
  in a paragraph placed in it. The button is reported in the three that are
  content, the text in the composition's two. Seen failing against the code
  before: it reported the template's, and the paragraph's contrast.
  `scope: 'page'` is the run's results as they are: no spec of its own.
- Measured again on the 80 pages: "Measured again", below.
- With the model, by Jan: case 9 again ("Checked with the model"); a review of
  the jubilee page is open.

## Measured again

The same 80 pages with the filter as built (2026-12-27), and what it was
computed to leave is what it leaves:

| Rule             | Before          | With the filter                                        |
| ---------------- | --------------- | ------------------------------------------------------ |
| `color-contrast` | 727 on 80 pages | 2 on 1 page, both in a composition of the jubilee page |
| `heading-order`  | 7 on 7 pages    | 5 on 5 pages, in teasers and contacts                  |
| `empty-heading`  | 5 on 3 pages    | 5 on 3 pages, in teaser lists                          |
| `frame-tested`   | 2 on 2 pages    | none                                                   |

No element outside a paragraph, a field of the page or a composition is left.

## Checked with the model

Case 9 alone, as a conversation's first message (the run `checks`,
`103248-c09.json`, 2026-12-27). The routing loaded `get_page_issues` and
`get_page_text`, the model called both in its first response: two requests.

- **The result of `get_page_issues` is 531 characters** (2,504 before): one
  issue, the image without an alt text, and axe among the checks that flagged
  nothing.
- **The reply says of the checks what they returned:** "Bei Lesbarkeit,
  Überschriften und Barrierefreiheit haben die Prüfungen nichts gemeldet." The
  alt text is its first point, with the paragraph and where to add it. Nothing
  changed on the page.
- **It didn't see the table without a header row,** which the five runs before
  all named. Not the filter's doing: axe never flagged that table. In those runs
  case 9 came after case 8, whose `get_all_page_content` had the table as HTML.
  Alone, the model reads the page with `get_page_text`, which gave a table as
  one cell a line. Since fixed (2026-12-27): a table with a header row is a
  Markdown table, any other stays HTML (`get_page_text/markdown.ts`).

## A table without header cells

From case 9 (above): no check flagged the Strandbad's admission table. axe has
the rule, `td-has-header` ("Non-empty <td> elements in larger <table> must have
an associated table header"), in `cat.tables`, but with the tag `experimental`,
which it leaves out unless asked. Jan, 2026-12-27: "yes, build both" (this and
the tables of `get_page_text`).

- **What it applies to** (axe's `dataTableLargeMatches`, `isDataTable`): a table
  of three rows and three columns or more that axe takes for a data table. One
  without any header cell is that when its cells have borders, when its rows
  differ in their background, or when it has ten cells or more and isn't as wide
  as the window. So a table of two columns is never flagged.
- **Measured on the 80 pages** with the rule on (2026-12-27): of 40 tables, 31
  of them in paragraphs, two have no header cell, the Strandbad's and one on
  "Blöcke", and those two are what the rule flags. It passes on 12 pages and
  doesn't apply on 67. axe's other findings are as before.
- **In the content's scope only:** `scope: 'page'` is axe as it is. A project
  turns it off with `runOptions.rules`.
- E2E (`axe-scope.test.ts`): a table of twelve cells without a header cell is
  reported in a paragraph and in a composition, not in the template. Seen
  failing before the rule was on.
- Checked with the model: the run `checks-2`, below.

## Checked with the model again

Case 9 alone once more, with the table's rule on and the page's text with its
tables (the run `checks-2`, `105406-c09.json`, 2026-12-27).

- **Both mistakes of the page are findings of the checks now,** each with its
  paragraph: the image without an alt text, and "Die Tabelle hat keine
  Kopfzellen, deshalb können Screenreader die Preise schlecht zuordnen", with
  the offer to fix it. The result of `get_page_issues` is 1,185 characters.
- **The page's text has the two tables:** the opening hours as a Markdown table,
  the admission prices as HTML with data cells only.
- **What it says of the other checks is what they returned:** "Lesbarkeit und
  Titelstruktur werden nicht beanstandet."
- **Five requests, not two.** After the two reads the model loaded
  `get_town_data` and didn't call it, then loaded and called
  `get_all_page_content` (5,484 characters beside the text's 4,736): its reply
  links every point to its paragraph, and the page's text has no UUIDs. In
  `agent-follow-ups.md`, with the routing's reads.
- **The table's excerpt has its cells run together** ("EintrittEinzelnSaison
  ErwachseneFr. 7.–…"): the excerpt is the element's `textContent`. Fixed after
  this run.

## Checked with the model: the jubilee page

The prompt of case 9 on the page of compositions, alone (the run
`checks-jubilee`, `110121-c09.json`, 2026-12-27).

- **The result of `get_page_issues`** (1,247 characters): the image without an
  alt text that is placed in a composition, and axe's `color-contrast` as
  `to_review` for "Um 1900" and "Heute", each with its composition and its text
  (`field_blokkli_composition_texts:then`, `:now`). What axe says of both is
  said once, as the issue's note.
- **What is to review is told as that:** "Prüfe von Auge, ob «Um 1900» und
  «Heute» auf den Fotos gut lesbar sind. Automatisch liess sich das nicht
  messen." No claim that the contrast is too low, and no change. This point has
  no link to its paragraph, the others have.
- **What it says of the other checks is what they returned:** "Bei Lesbarkeit,
  Überschriftenstruktur, Sprache und Pflichtangaben haben die Prüfungen nichts
  beanstandet." "Pflichtangaben" is its word for the check "Validierungen".
- **Four requests:** after the two reads it loaded and called
  `get_all_page_content` (9,135 characters beside the text's 9,847) and
  `search_content`, with which it found that two links named "Strandbad" don't
  go to the page of that name. As in `checks-2`, the second read of the page is
  for the paragraphs' UUIDs.
