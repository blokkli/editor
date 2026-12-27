# The heading check, by what the content decides

**State: decided and built on 2026-12-27.** Jan: both as recommended (a skipped
level by the heading's place, no finding "no H2"). "Decided and built", at the
end. From the follow-ups ("The editor's heading check reports what nobody can
change in the editor").

## The problem

The heading structure (`headingStructureAnalyzer`) reports three things: the
number of H1s, a heading that skips a level, and a page without an H2. Two of
them report what the page's content doesn't decide:

1. **A skipped level at a heading of the site's template.** The check reads
   every heading in the page's root element, the template's too, and reports
   each alike. axe reports by place (`helpers/place.ts`): a finding in the
   template is the site's, and isn't reported.
2. **"No H2"** on a page whose template has no H2 of its own and whose content
   is short.

## Measured

All 80 pages of the German content, in a throwaway sandbox (2026-12-27): every
heading with its place, in the editor and on the same page outside it, and the
result of `get_page_issues`.

**The headings.** 633 in the pages' roots:

| Place                               | Headings | Which                                                  |
| ----------------------------------- | -------- | ------------------------------------------------------ |
| A paragraph, or a field of the page | 438      | 79 of them the page's title (a field)                  |
| A composition                       | 23       |                                                        |
| The site's template                 | 172      | H2s of a page's type, and the H3s of lists (see below) |

The template's: on a detail page the H2s "Kontakt", "Verwandte Themen" and "Auf
dieser Seite" (28 each), on an editorial page "In diesem Bereich" (16), and the
H3s of the lists of sub-pages (54) and of the overviews (18).

**A skipped level: 7 findings,** all "H1 → H3", right below the page's title.

- 5 at the H3 of a paragraph's component (a teaser 3, a contact 2).
- 2 at the first H3 of an overview's list (events, publications): the
  template's.

**No H2: 15 pages.**

| Type        | Flagged | Of  |
| ----------- | ------- | --- |
| Event       | 7       | 8   |
| Publication | 3       | 5   |
| News        | 2       | 6   |
| Editorial   | 3       | 24  |
| Detail page | 0       | 28  |
| Office      | 0       | 9   |

- The 15 have 4 to 189 words in the page's root, and 0 to 5 paragraphs. The
  three editorial pages are the search and the two overviews.
- **16 more pages pass with an H2 of the template's only** ("In diesem
  Bereich"): editorial pages of 33 to 215 words. And every detail page has the
  template's three.
- So the finding follows the type's template, not the content: a type whose
  template has an H2 never gets it.
- No page of the 80 has a long text without a heading. The content here can't
  show what the rule is for.

**In the reports** (`get_page_issues`, 41,834 characters over all pages):

- The 15 "no H2" issues are 4,680 characters (11.2 %), the two findings in the
  template 790 (1.9 %).
- The heading check flags 16 pages now, 5 without both.
- Pages on which nothing at all is flagged: 43 now, 51 then.

**The editor's page and the visitor's.** The headings differ on 4 pages, and the
check's rules give the same outcome on all 80. What only the editor shows
doesn't mislead this check here.

## What the sources say

**WCAG 2.2, 2.4.6 Headings and Labels** (AA), its intent
(https://www.w3.org/WAI/WCAG22/Understanding/headings-and-labels.html):

> This success criterion does not require headings or labels

**WCAG 2.2, 2.4.10 Section Headings** (AAA): "Section headings are used to
organize the content." Its intent
(https://www.w3.org/WAI/WCAG22/Understanding/section-headings.html) is to

> provide headings for sections of a web page, when the page is organized into
> sections.

and it is at AAA because

> it cannot be applied to all types of content and it may not always be possible
> to insert headings.

**Google, the SEO Starter Guide**, under "Things we believe you shouldn't focus
on", "Number and order of headings"
(https://developers.google.com/search/docs/fundamentals/seo-starter-guide):

> There's also no magical, ideal amount of headings a given page should have.

> from Google Search perspective, it doesn't matter if you're using them out of
> order.

**W3C WAI, the tutorial on headings**, "Exception for fixed page sections"
(https://www.w3.org/WAI/tutorials/page-structure/headings/):

> In fixed sections of the page, for example in sidebars, the heading ranks
> should not change depending on the ranks in the content area.

**axe-core 4.14.1** has a rule for the H1 (`page-has-heading-one`), for the
order and for an empty heading. None for an H2.

So no source asks for an H2 on every page: headings are for the sections of a
page that has sections. And a fixed part of the page keeps its ranks whatever
the content's are.

## 1. A skipped level at a heading of the template

- **A. Report by the heading's place, as axe does.** A skipped level is a
  finding where the heading is in a paragraph, a field of the page or a
  composition. Every heading still counts for the order: a heading of the
  content right below one of the template's is checked against it.
- **B. Report it, and say that it's the template's.** The finding stays, on
  every visit of such a page.
- **C. Leave it.**

**Recommended: A.** It is what axe's scope does, for the same reason. What it
leaves out:

- An editor could put a title before such a list. The list's level is still the
  site's.
- The site's developers have axe's whole audit (`scope: 'page'`), which keeps
  `heading-order` on the whole document.
- A page whose only skipped level is the template's gets no finding, and not the
  row "correct heading structure" either.

Ignoring doesn't settle such a finding today: its identifier has the heading's
text, and a list's first item changes. Read from the code, not tried.

## 2. A page without an H2

- **A. Drop the finding.** The check is then: one H1, no skipped level.
- **B. Only on a long page.** It needs a number of words. No source gives one,
  and no page here has a long text without a heading to try it on.
- **C. Count only the content's H2s.** 31 pages flagged instead of 15: the 16
  that pass by the template's H2 too.
- **D. Leave it.**

**Recommended: A.** No source asks for it, here it follows the type's template,
and every page it flags is a short one.

## Open points

1. **A skipped level in the template:** A, B or C. Recommended: A.
2. **No H2:** A, B, C or D. Recommended: A.
3. **Whether a project relies on "no H2".** The check has it since its first
   version (`b8df36c8e`, 2026-03-08).
4. **A check with the model:** none. The report has fewer issues, and nothing
   the model reads is reworded.

## What it takes

- `headingStructure.ts`: a skipped level by `placeOf()`, and no result "no H2".
  The pass row's words, and the translations that go (`bun run texts`).
- The E2E spec of the check (`features/analyze/heading-structure.test.ts`): its
  baseline is the missing H2. A heading of the template that skips a level, and
  one of the content below it.
- The docs (`docs/adapter/getAnalyzers.md`) and the consumer skill
  (`skills/blokkli-analyze/SKILL.md`): "exactly one H1, no skipped levels".

## Decided and built

Jan, 2026-12-27: "yes, build both as recommended". Whether a project relies on
"no H2" (open point 3) wasn't answered apart from that.

- **A skipped level by the heading's place** (`headingStructure.ts`): every
  heading in the page's root counts for the order, and one that skips a level is
  reported unless `placeOf()` says it is the template's.
- **No result "no H2".** Its three texts are gone from the translations.
- **The row "Correct heading structure"** needs one H1 and no skipped level, the
  template's included: a page whose only skipped level is the template's has
  neither a finding nor that row. Its text no longer counts the H2s.
- A unit spec of the check (`headingStructure.spec.ts`, the first it has): a
  page with its title alone, a skipped level in a paragraph, in a composition
  and in the template, and a heading of the template as what the next one is
  compared with. Six of its nine cases seen failing.

**Measured again on the 80 pages, with the change:**

|                               | Before | After  |
| ----------------------------- | ------ | ------ |
| "No H2"                       | 15     | 0      |
| Skipped levels                | 7      | 5      |
| Pages the heading check flags | 16     | 5      |
| Pages with nothing flagged    | 43     | 51     |
| All reports, characters       | 41,834 | 36,396 |

The five that stay are the ones in a paragraph. Every other kind of finding has
the number it had.

## Seen on the way

Not part of this, in the follow-ups: axe's `empty-heading` flags a heading that
is only empty while editing. The sandbox's teaser list shows its title field's
own value in the editor, and the source's title ("Veranstaltungen") to visitors:
5 headings on 3 pages.
