# axe reports what is the content's

**State: proposed on 2026-12-27, to decide** ("To decide"). From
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

## To decide

1. **The mark:** a class on the wrapper (recommended, as the analyzers already
   have one), or a call with which a module names its selector to the editor (as
   `types.addBlockTextsResolver`).
2. **Placed paragraphs in a composition:** every rule (recommended, one place),
   or the content's rules only.
3. **The default:** the content (recommended, Jan: "excluded in general"). A
   project then sees fewer findings of axe after an update.

## To check

- Unit: which rules are the content's (from axe's own list, so a new rule of axe
  has a place), and what is kept of a result by place.
- E2E: a composition with a text of too little contrast is reported; the
  template's findings are not; `scope: 'page'` has both.
- With the model, by Jan: case 9 again, whose result should be about 500
  characters; and a review of the jubilee page.
