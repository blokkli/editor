# A heading that is only empty while editing

**State: decided and built on 2026-12-27.** Jan: "yes, build it as recommended":
way A, the teaser list's default as the heading's name, and no check with the
model. "Decided and built", at the end. From the follow-ups ("A heading that is
only empty while editing is reported as empty").

## The problem

axe's rule `empty-heading` flags a heading without text. The checks read the
editor's page, and there a component shows an empty field so that it can be
filled. What a visitor gets for that field is the component's decision: nothing,
a default, or the empty element. Only the last is a finding.

The sandbox's teaser list is the case the entry names:

```vue
<h2
  v-blokkli-editable:field_title
  :data-placeholder="source.title"
  class="editable-placeholder font-serif text-h2"
>
  {{ isEditing ? title : title || source.title }}
</h2>
```

A visitor reads "Aktuelles", the source's default. The editor shows the same
word as a placeholder (CSS, `::before`), which axe doesn't read: "Stellt sicher,
dass Überschriften einen wahrnehmbaren Text beinhalten", in the "Analyze" panel
and in the agent's `get_page_issues`.

## Measured

Two throwaway sandboxes of the German content (2026-12-27).

**The 80 pages as they are stored:** five findings of `empty-heading`, on three
pages (three on the front page). All five are teaser lists without a title of
their own. No other finding of axe's is about an empty field.

**New blocks,** added to a page without findings ("Verwaltung"): 15 blocks of 14
types (seven more types couldn't be added empty). Five types have a heading that
is empty then, and the checks flag all of them, by `empty-heading`: six
headings, the title twice (once inside a section).

| Block       | Its title field | A visitor gets, when it's empty            | The finding        |
| ----------- | --------------- | ------------------------------------------ | ------------------ |
| Title       | optional        | an empty `<h2>`                            | right              |
| Accordion   | optional        | an `<h3>` with a button without a name     | right              |
| Section     | optional        | no heading (`v-if="title \|\| isEditing"`) | only while editing |
| Story       | optional        | no heading (the same)                      | only while editing |
| Teaser list | optional        | the source's default                       | only while editing |

- **Two of the five types are right.** An empty title block and an accordion
  without a title are mistakes that a visitor meets, and that the editor fixes
  by typing. No other check has them: Drupal doesn't require these fields, and
  the heading structure doesn't look at a heading's text.
- **A required title is never empty:** the call to action and the step come with
  a sample text ("Lorem ipsum dolor").
- **No other rule fires** on the new blocks: no link, button or summary without
  a name.
- **Four of the five have a placeholder** (`data-placeholder`, shown by CSS):
  the three that are only empty while editing, and the accordion, which is
  right. So a placeholder doesn't tell the two kinds apart.
- **The heading structure counts the empty heading** of a section while editing
  (read in its code: every `h1` to `h6`, whatever its text). A visitor of that
  section gets no H2, so what the editor's check takes for the order isn't what
  the visitor's page has.

## What the code has

- **`bk-skip-analyze`** takes an element out of the analysis: "Elements with
  this class (and everything inside them) are excluded from analysis"
  (`helpers/skip.ts`). The heading structure, the alt texts and the readability
  check keep to it. **axe doesn't:** its analyzer never reads the class. The
  docs say "from text and heading analysis".
- Nothing in the docs says what to do with a field that is empty while editing.
  The placeholder is the sandbox's own utility (`editable-placeholder`,
  `main.css`).

## Sources

axe's rule (`axe-core` 4.14.1, read in its source): `empty-heading`, impact
`minor`, tags `cat.name-role-value` and `best-practice`. It passes with any of
`has-visible-text`, `aria-label`, `aria-labelledby` or a `title`.

Read through the fetch agent, so these are fragments:

- Deque's page of the rule: "User Impact: Minor", listed under "Deque Best
  Practice" only. "It is a best practice to ensure all heading elements …
  contain content."
- The ACT rule behind it (ffd0e9, proposed): "This rule checks that each heading
  has a non-empty accessible name." It applies to "any HTML element that is a
  semantic heading, included in the accessibility tree".
- Accessible Name Computation 1.2, "Name From Generated Content": "Check for CSS
  generated textual content associated with the current node and include it in
  the accumulated text." And for `aria-label`: "Otherwise, return the value of
  aria-label."
- axe's context: "You can tell axe to skip such elements in the test by using an
  object with the `exclude` property", and "if a node's grandparent is included,
  but the parent is excluded, then the node is excluded."

So by the specification the teaser list's heading has a name in the editor (its
placeholder), and axe, which doesn't read generated content, says it has none. A
name given by `aria-label` passes in both.

## The ways

- **A. The component says it.** Only the component knows what a visitor gets,
  and it has two cases:
  - _The element is only there while editing_ (the section, the story): the
    class `bk-skip-analyze` while it's empty. axe keeps to the class as the
    other checks do, and the heading structure then counts what a visitor gets.
  - _A visitor gets other words_ (the teaser list's default): those words are
    the heading's name while editing, by `aria-label`.

  blökkli's part: axe excludes `.bk-skip-analyze`, and the docs get both cases.
  The sandbox's three components get one line each.

- **B. The check drops every finding in an empty field.** No site has to do
  anything. It also drops the two that are right (the title, the accordion), and
  nothing else reports those.
- **C. axe's finding is dropped where the element shows a placeholder,** as the
  specification counts generated content. Right for the three, wrong for the
  accordion, and it depends on how a site draws its placeholder.
- **D. Only the sandbox changes.** The teaser list can (`aria-label`). The
  section and the story can't: without axe keeping to the class they have no way
  to say it.

## Recommended

**A.** The measurement decides it: an empty heading is right for two block types
and wrong for three, and what tells them apart is in the component's template. B
is the one way that needs nothing from a site, and it hides the two mistakes
that an editor can fix.

A is also small: the class exists and is documented as excluding an element from
the analysis, and axe is the one check that doesn't keep to it.

**After it,** on the sandbox: the five findings on the 80 pages are gone, and a
new section, story or teaser list has none. A new title block and a new
accordion keep theirs.

## Open points

1. **The way:** A, B, C or D. Recommended: A.
2. **The teaser list's heading, in A:** `aria-label` with the default while it's
   empty (recommended), or the default as the element's text while editing. The
   second shows text in the field that the field doesn't have, and the muted
   placeholder, which says "not set", goes.
3. **A check with the model:** none recommended. No words that the model reads
   change, and a report loses findings, as with the heading check
   (`heading-structure-scope.md`).

## Seen on the way

- **The agent doesn't read the teaser list's title.** `get_all_page_content` has
  what the page shows (`rendered`), and the editor's page shows the default as a
  placeholder: the five teaser lists have no heading there. An `aria-label`
  wouldn't change that: the read takes one for an image only.
- **The sandbox's title block and accordion can be stored without a title.**
  Their findings are right. Whether the fields should be required is the
  sandbox's content model.

## Decided and built

Jan, 2026-12-27: "yes, build it as recommended".

- **axe leaves out what `bk-skip-analyze` excludes** (`analyzers/axe.ts`,
  `runContext`): the class is one of the selectors a run excludes, in both
  scopes. Everything inside such an element goes with it.
- **The sandbox's components say it:** the section and the story have the class
  on their heading while it's empty, and the teaser list's heading has its
  source's default as its name while editing (`aria-label`).
- **Docs:** "A Field That Is Empty" in `docs/define-blokkli/editable.md` (the
  three cases, with the two templates), and what the class excludes in
  `docs/adapter/getAnalyzers.md` and the consumer skill
  (`skills/blokkli-analyze`).

**Measured again** (a throwaway sandbox, after the change):

|                                       | Before | After  |
| ------------------------------------- | ------ | ------ |
| The 80 pages: headings without a text | 5      | 0      |
| The 80 pages: all findings            | 58     | 53     |
| The 80 pages: all reports, characters | 37,495 | 35,245 |
| The 15 new blocks: headings flagged   | 6      | 3      |

Every other kind of finding on the 80 pages has the count it had, and no check
failed. The three that stay on the new blocks are the two title blocks and the
accordion: the ones a visitor gets.

**Checked:**

- Unit (`axe.spec.ts`): a run leaves out what the class excludes and what the
  analyzer is told to, both seen failing.
- E2E, both seen failing against the old code: a heading staged in an element
  with the class isn't listed (`features/analyze/axe-scope.test.ts`), and of
  five new blocks with an empty heading the title and the accordion are
  reported, the section, the story and the teaser list aren't
  (`features/analyze/empty-heading.test.ts`).
- `bun run verify`: all 12 gates. E2E `features/analyze`, `features/agent/tools`
  and `features/pager`: 24 files, 147 tests.

**A change for a site that uses the class:** axe no longer checks inside an
element with `bk-skip-analyze`, as the heading structure, the alt texts and the
readability check already didn't.
