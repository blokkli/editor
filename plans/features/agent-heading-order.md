# A skipped heading level, reported once

**State: decided and built on 2026-12-27.** Jan: way A, with the rule for a
missing alt text, and no check with the model. "Decided and built", at the end.
From the follow-ups ("A skipped heading level is reported twice").

## The problem

Two checks of the "Analyze" panel look for a heading that skips a level: the
editor's heading structure (`headingStructureAnalyzer`) and axe's rule
`heading-order` (`axeAnalyzer`). A site that has both, as the sandbox does, gets
the same heading twice: in the panel, and in the agent's `get_page_issues`:

```json
{ "check": "Titelstruktur", "title": "Übersprungene Überschriftenebenen",
  "description": "Eine Überschrift überspringt eine Ebene. …",
  "findings": [{ "paragraph": "e8c0d735-…", "field": "field_office",
    "text": "Sport und Freizeit", "description": "H1 → H3: \"Sport und Freizeit\"" }] }
{ "check": "Axe (Barrierefreiheit)",
  "title": "Stellt sicher, dass Überschriften in der semantisch korrekten Reihenfolge sind.",
  "description": "Überschriftenebenen sollten nur jeweils um eins steigen.",
  "findings": [{ "paragraph": "e8c0d735-…", "field": "field_office",
    "text": "Sport und Freizeit",
    "description": "Korrigiere mindestens einen der folgenden Punkte: Die Überschriftenstruktur ist nicht valide." }] }
```

And a finding the user ignored comes back. The editor's finding can be ignored
(its node has an `identifier`), axe's can't (`mapAxeNode` sets none, and the
panel's button and the report's filter both need one). Read from the code, not
tried.

## The two checks

|                | The editor's (`headingStructure.ts`)                            | axe's `heading-order` (axe-core 4.14.1)                                           |
| -------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Which headings | `h1`–`h6` in the page's root element, hidden ones too           | `h1`–`h6` and `[role=heading]` of the whole document that a screen reader gets    |
| Left out       | inside `.bk-skip-analyze`                                       | hidden ones                                                                       |
| The rule       | more than one level below the heading before it                 | the same (`currLevel - prevLevel <= 1`)                                           |
| The first one  | compared with level 1: a page that starts with an H3 is flagged | never fails (`if (index === 0) return true`)                                      |
| Reported       | every such heading in the page's root                           | in a paragraph, a field of the page, markup that is content (the scope `content`) |
| Says           | `H1 → H3: "Sport und Freizeit"`                                 | "Heading order invalid"                                                           |
| Can be ignored | yes                                                             | no                                                                                |
| Runs           | by itself, while editing                                        | with "Analyze page", and with the agent's tool                                    |

The rule is the same. The editor's check says which levels, which is what tells
an editor or the agent what to do (here: a heading of level 2 is missing
before).

## Measured

All 80 pages of the German content, in a throwaway sandbox (2026-12-27): every
heading of each page, and the result of `get_page_issues`.

- **713 headings:** 633 in the page, 80 the site's (the footer's H2, one a
  page). 3 are hidden, in one composition. None has `role="heading"`.
- **The editor's check flags 7 headings, on 7 pages. axe flags 5 of them:** the
  same element each time, by its paragraph, its field and its text. No page has
  a finding of axe's that the editor's check lacks.
- **The other 2** are in the list of an overview page (events, publications):
  not in a paragraph or a field, so axe's scope leaves them out as the site's.
- **A duplicate is 476 to 506 characters:** 28 to 44 % of the report of those
  five pages, 2,435 of the 44,269 characters of all 80 reports (5.5 %).
- All 7 are `H1 → H3`: a component's own H3 (a teaser's, a contact's, a list
  item's) right below the page's title.

Both rules, computed from the pages' headings as the code has them, give the
report's findings on all 80 pages: the table above is what the two do.

**Not measured:** what the model makes of the duplicate. No stored conversation
has one: none of the model test's pages is among the five.

## What the sources say

**axe-core 4.14.1**, the rule as installed (`node_modules/axe-core/axe.js`):
`tags: ['cat.semantics', 'best-practice']`, `impact: 'moderate'`, help "Heading
levels should only increase by one". A best practice of Deque's, not a WCAG
rule. Deque's page of the rule
(https://dequeuniversity.com/rules/axe/4.11/heading-order):

> Headings must be in a valid logical order, meaning `h1` through `h6` element
> tags must appear in a sequentially-descending order.

> For example, the heading level following an `h1` element should be an `h2`
> element, not an `h3` element.

**W3C WAI**, the tutorial on headings
(https://www.w3.org/WAI/tutorials/page-structure/headings/):

> Skipping heading ranks can be confusing and should be avoided where possible:
> Make sure that a `<h2>` is not followed directly by an `<h4>`, for example.

> It is ok to skip ranks when closing subsections, for instance, a `<h2>`
> beginning a new section, can follow an `<h4>` as it closes the previous
> section.

Both checks do that: only a step down of more than one level is a finding.

## The ways

- **A. axe leaves the rule out where the page has the editor's check.** In its
  scope `content`, the axe analyzer turns `heading-order` off when the heading
  structure is among the page's analyzers. The analyzer's context says which
  analyzers the page has. A site that sets the rule itself (`runOptions.rules`)
  keeps its setting, and the scope `page` (the whole audit, for developers)
  keeps every rule. No site has to do anything.
- **B. The scope `content` always leaves it out,** as it always asks for
  `td-has-header`. Less code, but a site with axe and without the heading check
  loses the rule without a word, until it turns it on.
- **C. The site turns it off:** one line in the sandbox's adapter, and a
  sentence in the docs. Every site has to know.
- **D. Only the agent's report leaves it out.** The panel keeps both, and the
  ignored finding still comes back there.
- **E. Leave it.**

**Recommended: A.** The duplicate is the panel's as much as the agent's, so it
is fixed where the findings are made. And the editor's finding is the one to
keep: it names the levels, covers the page's first heading, and can be ignored.

## What goes with axe's rule

With A, the page loses what only axe's rule sees:

- **An element with `role="heading"`.** None on the 80 pages. A composition's
  source can't have one (no `role`, no `aria-level`); a site's component can.
- **A hidden heading doesn't count for axe,** and does for the editor's check.
  Three on the 80 pages (a composition's hidden panels), without a finding
  either way.
- **The heading before the page's first one,** when it is the site's (a header
  with a heading). The editor's check compares the first one with level 1
  instead.

## Open points

1. **A, B, C, D or E.** Recommended: A.
2. **The same for a missing alt text.** axe's `image-alt` fails an `<img>`
   without an `alt` attribute (`hasAltEvaluate`: `virtualNode.hasAttr('alt')`),
   the editor's `altTextAnalyzer` flags one whose `alt` is missing or empty. So
   every finding of axe's in the page is one of the editor's. Not on the 80
   pages: the sandbox's images always have the attribute (axe flags none, the
   editor's check 2 pages). Recommended: with it, by the same rule. It is one
   more line, and can only be shown by a unit spec here.
3. **A check with the model:** none. Nothing the model reads is reworded; the
   report has one issue less. The E2E spec shows it.

## What it takes

- `AnalyzerContext`: the ids of the page's analyzers, from the provider.
- `helpers/axeScope.ts`: which rule which of the editor's checks covers, and its
  unit spec. `axe.ts`: those rules off, in the scope `content`, unless the site
  set them.
- The E2E spec of `get_page_issues`: a heading that skips a level is one issue.
- `docs/adapter/getAnalyzers.md`: "What axe reports".

## Decided and built

Jan, 2026-12-27: "1. A 2. yes, include it 3. agree".

- **Which rule which check covers** (`helpers/axeScope.ts`, `COVERED_RULES`):
  `heading-order` the heading structure, `image-alt` the alt text check.
  `contentRules()` makes a run's rules of it: on what axe leaves out and the
  editor asks for (`td-has-header`), off what another analyzer of the page
  covers, and the site's own setting over both.
- **An analyzer knows the page's analyzers** (`AnalyzerContext.analyzerIds`,
  from the provider). The axe analyzer makes its run's options from them, in the
  scope `content` only.
- **A rule that is off isn't listed at all,** not as passed and not as "nothing
  to check": axe doesn't run it.
- The unit tests have the analyzers' alias (`#blokkli/analyzer` in
  `vitest.config.ts`): the spec compares the map's ids with the analyzers' own.

The E2E spec of `get_page_issues` adds an accordion below the page's H1: the
heading structure reports "H1 → H3" with its paragraph, and no issue has axe's
words for the rule. Seen failing with them. The rule for a missing alt text has
its unit spec only: the sandbox's images always have the attribute.

## Seen on the way

Not part of this, in the follow-ups: the editor's heading check reports what
nobody can change in the editor. Two of its seven findings are in the list of an
overview page, and "no H2" is flagged on 15 of the 80 pages (7 of the 8 events,
3 of the 5 publications): short pages of one or two paragraphs.
