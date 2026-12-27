# The agent's read: a heading that has a name and no text

**State: decided and built on 2026-12-27.** Jan: "yes, build it as recommended":
way B, no check with the model, and the teaser list with a title of its own is
the next entry. "Decided and built", at the end. From the follow-ups ("The agent
doesn't read a heading that the editor shows as a placeholder").

## The problem

`get_all_page_content` has what the editor's page shows (`rendered`). A teaser
list without a title of its own shows a visitor its source's default as its
heading ("Aktuelles"). The editor shows the same word as a placeholder, which
CSS draws: the heading's element has no text. Since `2293ff1da` it has the
default as its name while editing, for the checks
(`empty-field-while-editing.md`):

```html
<h2
  data-placeholder="Aktuelles"
  aria-label="Aktuelles"
  class="editable-placeholder …"
></h2>
```

The read takes a name for an image only. So the front page's news list begins
like this, for the model:

```
[Alle Meldungen](/de/aktuelles)

[

(image: Das Verwaltungszentrum, …)

News, 25. Dezember 2026

### Das Budget: ein kleines Defizit und grosse Investitionen
```

The model doesn't learn that the list has a heading, nor what it says: a summary
can't name the page's parts as a visitor reads them, and the teasers' H3s have
no H2 above them.

## Measured

A throwaway sandbox of the German content (2026-12-27, after `2293ff1da`).

**Every element with a name by an attribute** (`aria-label`, `aria-labelledby`,
`title`) inside the page's element, which is what the read covers: 154 on the 80
pages. 128 have an `aria-label`. Of those, 109 also have a text (106 `nav`, a
`section` and two `div`: the name says what the region is, and the read has its
text). The 19 with nothing to read:

| Element | On the 80 pages                                                       | The read today           |
| ------- | --------------------------------------------------------------------- | ------------------------ |
| Image   | 6 (the charts, `role="img"`)                                          | its name: `(image: …)`   |
| Heading | 5 (the teaser lists)                                                  | nothing                  |
| Link    | 0                                                                     | an address without words |
| Button  | 6 (the jubilee page's compositions: "Nächste Folie", "Schliessen", …) | nothing                  |
| Input   | 2 (the same page: two sliders, "Jahr")                                | nothing                  |

- **No heading and no link has both a name and a text.**
- **The link's row is the conversion's, checked by itself** (the 80 pages have
  none): `<a href="…" aria-label="Facebook"><svg/></a>` becomes
  `[](https://example.com/fb)`. A link around an image is that image:
  `[(image: Wappen)](/x)`.
- **A heading or a link with a text and a name is its text** (`## Neues`,
  `[Mehr](/x)`), as it should be for what the page shows.

**The name read as the text, tried in the live page** (the element gets its name
as a text node, then the read again):

| Elements that get their name | The 80 reads, characters | What changes                                  |
| ---------------------------- | ------------------------ | --------------------------------------------- |
| none (today)                 | 304,472                  |                                               |
| headings                     | 304,590                  | five `rendered` begin with `## Aktuelles` (…) |
| and links                    | 304,590                  | nothing: there is none                        |
| and every other element      | 304,590                  | nothing: a composition has no `rendered`      |

So on the sandbox the ways below differ by nothing but the five headings. They
differ on a project's pages: by what its components name.

## What the code has

- **An image is its name** (`helpers/rendered/markdown.ts`, `imageText`): the
  `aria-label`, else the `alt`, "as a screen reader gets it".
- **An element without text is "blank" for turndown** and goes to our
  `blankReplacement`: an image is its name, a block is an empty line, anything
  else nothing. An `<a>` isn't blank for it ("meaningful when blank"): it goes
  to the link's rule with no words.
- **The docs tell a site to say it with the name**
  (`docs/define-blokkli/editable.md`, "A Field That Is Empty"): "Give the
  element those words as its name while it's empty."

## Sources

Read through the fetch agent, so these are fragments.

- WAI-ARIA 1.2 (Recommendation, 6 June 2023): the roles `heading`, `link` and
  `button` have "Name From: contents, author" and "Accessible Name Required:
  True". `aria-label`: "Defines a string value that labels the current element."
  Authors use it where "it is not possible to have a visible label on the
  screen"; where "the label text is available in the DOM (i.e. typically visible
  text content)", they "SHOULD use aria-labelledby and SHOULD NOT use
  aria-label".
- Accessible Name Computation 1.2 (Working Draft, 16 December 2026): the step
  for `aria-label` comes before the one for the content ("Otherwise, return the
  value of aria-label."), and "\"content\" is used only if higher priority
  \"author\" features are not provided."
- ARIA Authoring Practices, "Naming with a String Attribute Via aria-label":
  "aria-label hides descendant content from assistive technology users and
  replaces it with the value of aria-label".
- WCAG 2.2, 2.5.3 Label in Name: "the name contains the text that is presented
  visually."
- Anthropic, "Writing effective tools for AI agents": "tool implementations
  should take care to return only high signal information back to agents."

So for a screen reader the name is what a heading or a link says, in place of
its content. The read is what the page shows, so the text comes first there.
Where a site keeps to 2.5.3, a name that differs from the text only adds to it.
Where an element has no text, the name is all it says.

## The ways

- **A. A heading without a text is its name.** `## Aktuelles`. What the entry
  asks.
- **B. A heading or a link without a text is its name.** The link too:
  `[Facebook](https://…)` in place of `[](https://…)`. These are the two
  elements whose words are content and that Markdown has a form for.
- **C. Every element without a text is its name.** Also a button and an input:
  "Nächste Folie", "Schliessen", "Jahr". These are a component's controls, not
  what the page says. On the 80 pages all eight are a composition's, which has
  no `rendered`; in a project a gallery's or a slider's would be lines of its
  paragraph's `rendered`.
- **D. The name wins wherever there is one,** as for a screen reader. Then the
  read isn't what the page shows: a link "Mehr" with the name "Mehr über das
  Strandbad" would be the second, and the user talks about the first.
- **E. The read takes the placeholder.** Four of the sandbox's block types draw
  one in an empty title. Only the teaser list's is what a visitor gets: the
  section's, the story's and the accordion's ("Titel", "Überschrift") would be
  headings that no visitor reads.
- **F. Leave it.** The read is the editor's page. It lacks the heading only
  where a component shows a visitor other words than the editor.

## Recommended

**B.** It's the rule the read has for an image, for the two other elements that
are content: what shows no text is read as its name. And it's what the docs
already tell a site to do for the checks, so one attribute serves both.

- **Not A alone,** since the link has the same fault today, and a worse one: the
  read has its address and no word for it. The 80 pages have none. A project's
  icon links (a download, a social network) and a card's link that lies over the
  card are such links.
- **Not C,** since a control's name is no content, and nothing limits how many a
  component has.

**After it,** on the sandbox: the five teaser lists' `rendered` begin with their
heading (`## Aktuelles`, `## Veranstaltungen`, `## Amtliche Publikationen`), 118
characters more over the 80 pages. Nothing else changes.

**What it takes:**

- `helpers/rendered/markdown.ts`: an `h1` to `h6` or a link with an address,
  with an `aria-label` and nothing to read in it (no text, no image). Unit cases
  for both, and for what stays: a text wins over the name, a link around an
  image is the image, a button is nothing.
- An E2E case of `get_all_page_content`: a new teaser list's `rendered` begins
  with its default heading.
- A sentence in `docs/define-blokkli/editable.md` ("A Field That Is Empty": the
  agent reads the name too) and in the agent skill.
- No word of the tool's description changes: `rendered` is "what it shows on the
  page", "not a stored value".

## Open points

1. **The way:** A to F. Recommended: B.
2. **A check with the model:** none recommended. No description changes, and a
   read gains a heading where the page has one.
3. **The teaser list with a title of its own** (below): whether that is the next
   entry. Recommended: yes, it weighs more than this one.

## Seen on the way

- **A teaser list with a title of its own is that title only, for the model.**
  Measured on the front page's news list, with the title "Aus dem Rathaus": the
  read has `{ "bundle": "teaser_list", "text": "Aus dem Rathaus" }`, and the
  1,154 characters of `rendered` are gone (the three news and "Alle Meldungen").
  `rendered` is only on a paragraph with a reference field or without a text of
  its own (`agent-page-text-paragraphs.md`), and the list's content comes from
  an option. None of the five on the 80 pages has a title, which is why that
  plan's measurement found no word missing. A new entry in the follow-ups.
- **An embed's `<iframe>` has its name in `title`** ("Gebührenrechner", two on
  the 80 pages). The read leaves an iframe out, so it doesn't say what is
  embedded.
- **`search_text` and `find_paragraphs` search an element's text:** a name isn't
  found, with any of the ways above.

## Decided and built

Jan, 2026-12-27: "yes, build it as recommended".

- **A heading or a link that shows nothing to read is its name**
  (`helpers/rendered/markdown.ts`, `contentName` and the rule `named`): an `h1`
  to `h6`, or a link with an address, with an `aria-label`. "Nothing to read" is
  that its Markdown is empty: no text and no image. turndown's own rule writes
  it, so a named heading or link with a text reads as before.
- **The name is text, not Markdown:** it's escaped as a text of the page is.
- **Not a control:** a button's or an input's name stays out.
- **Docs:** a sentence in `docs/define-blokkli/editable.md` ("A Field That Is
  Empty"), and the agent skill.

**Measured again** (a throwaway sandbox, after the change): the 80 reads are
304,590 characters (304,472 before), as tried. Five entries differ, the five
teaser lists, each by its heading at the start (`## Aktuelles`,
`## Veranstaltungen` twice, `## Amtliche Publikationen` twice), and each equals
what the trial gave.

**Checked:**

- Unit (`markdown.spec.ts`): a heading, a link around an icon and a name with
  Markdown's characters, all three seen failing. Four cases for what stays: a
  text wins over the name, a link around an image is the image, no name is as it
  was, a button and an input are nothing.
- E2E (`features/agent/tools/get_all_page_content.test.ts`), seen failing: the
  teaser list of the page "Teasers" has no text of its own, and its `rendered`
  begins with `## Events`.
- `bun run verify`: all 12 gates. E2E `features/agent/tools`, `features/analyze`
  and `features/dragging-overlay` (the page "Teasers" is its fixture too): 25
  files, 125 tests.
