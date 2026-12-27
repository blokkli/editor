# The page's text names its paragraphs

**State: proposed on 2026-12-27, not decided, and in question since the same
day:** Jan asked why the agent goes to `get_page_text` first, and whether the
tool makes sense at all ("Whether the tool makes sense", at the end). From the
follow-ups ("A start with two reads of the same page"): a review reads the page
twice, once for what it shows and once for the paragraphs' UUIDs.

## The problem

Both reviews that were run alone with the model read the page a second time
(2026-12-27):

- `checks-2` (the Strandbad): `get_page_text` and `get_page_issues`, then a
  request to load `get_all_page_content` and one to call it: 5,484 characters
  beside the text's 4,736.
- `checks-jubilee`: the same second read, 9,135 characters beside 9,847.

The replies link every point to its paragraph. That is what the two texts the
model reads tell it to do:

- The system prompt (`talking.ts`): "To point the user to a paragraph, write its
  UUID in your answer as plain text."
- The description of `get_page_text`: "It has no UUIDs: to act on paragraphs,
  find them with `get_all_page_content`."

So the second read is no slip of the model: it's the way the tools are made.

## Measured

All 80 pages of the German content, in a throwaway sandbox (2026-12-27): the
length of `get_page_text`, of `get_all_page_content`, and what a line with the
type and the UUID before each paragraph would add (the type's name, the UUID and
11 characters).

|                         | Page text | Paragraphs | Markers | The second read |
| ----------------------- | --------- | ---------- | ------- | --------------- |
| The median page         | 1,983     | 5          | 260     | 1,340           |
| Strandbad               | 4,650     | 26         | 1,379   | 5,484           |
| 800 Jahre (the jubilee) | 9,900     | 33         | 1,821   | 9,135           |
| All 80 pages together   | 213,339   | 892        | 46,863  | 197,976         |

- Markers are 22 % of the text over all pages, 14 % on the median page.
- A review of the Strandbad would read about 6,000 characters in place of
  10,100, and save the two requests for the second read. On the jubilee page the
  second read came with another tool's, so only its 9,135 characters go.
- Of the 892 paragraphs, 265 are inside another paragraph. Both reviews pointed
  to such ones (an image in a gallery, a link in a list).
- Where a paragraph's element is: a block in 704 cases (a `div`, an `h2`, a
  `figure`, a `section`), a list item in 182, and seven links inside a sentence
  of a composition. 20 have no text of their own (images).

## What Anthropic's docs say

"Define tools", best practices (quoted in `agent-page-checks.md`): "Return
semantic, stable identifiers (for example, slugs or UUIDs) rather than opaque
internal references, and include only the fields Claude needs to reason about
its next step."

## The ways

- **A. Every paragraph of the page's text starts with its type and UUID,**
  always. A comment, so that it reads as no part of the text:

  ```markdown
  <!-- title 5a1f0c3e-… -->

  ## Öffnungszeiten und Eintritt

  <!-- table 1de83d6f-d9b6-5ca6-be7c-bbe46b45d526 -->

  <table>
  …

  - <!-- link 3ebd7978-00a9-517f-a0e1-0ba5fae61d13 --> [Saisonkarte kaufen](…)
  ```

  One read is enough for a review, and an answer to a question can point to
  where it found something. Every other use of the tool pays the markers too: a
  summary, a question (cases 7 and 15 of the model test).

- **B. The same, by a parameter** that the model sets for a review. The other
  uses stay as they are. But the model has to think of it: without it, a review
  is as today.
- **C. Leave it.**

**Recommended: A.** The markers are small beside what they save, and nothing
depends on the model remembering a parameter.

## The risk

`get_page_text` is the rendered page: "Never copy a passage from here into a
field update". With a UUID beside each passage, a change straight from it is one
step nearer. The description keeps that sentence and says what the markers are
for (to point the user to a paragraph; to change one, read its fields first).
Whether the model keeps to it is to check: a second step for case 9, "Ja, pass
die Tabelle an.", should read the table's stored value before it writes.

## Open points

1. **A, B or C.** Recommended: A.
2. **Which paragraphs.** Recommended: all, the ones inside others too (30 % of
   the markers; the reviews pointed to them). The other way: only the page's
   own.
3. **The check with the model:** case 9 alone with the second step, one
   conversation. And the routing's check once: the tool's line stays as it is,
   so its picks shouldn't change.

## What it takes

- `get_page_text` puts a marker before each paragraph's element in its copy of
  the page (inside a list item, and inline before a link in a sentence), and
  `markdown.ts` writes it as the comment. Specs: the unit spec of the
  conversion, the tool's E2E spec.
- The tool's description: the sentence "It has no UUIDs …" goes, one on the
  markers comes.

## Whether the tool makes sense

Jan, 2026-12-27: "the question is why the agent tends to go with get_page_text
first. And if this tool even makes sense."

### Why the agent reads it first

It does where the tools' list says so, and nowhere else. The routing's check of
2026-12-27 (`checks/routing/095104.json`, 28 first messages, three answers
each):

- `get_page_text` is picked in 10 of 84 answers: for the review (3 of 3), for
  the two summaries (cases 7 and 15, 3 of 3 each) and once of three for "Mach
  die Seite attraktiver."
- A change gets `get_page_structure` (24 answers), `search_text` (12) or
  `get_all_page_content` (12).

Its line names those tasks: "what it says, for a summary, an answer or a review.
A review also takes get_page_issues." The words on the review are of this work
(the run `review-3`): before them a review got the readability skill and no
read. The model then calls what was loaded for it.

### What it's for

Added on 2026-06-02 (`f634f16f8`), with the reason in the other read's
description: `get_all_page_content` "does NOT follow references — a teaser
appears with empty text".

That gap is real. The content read takes a paragraph's own text from the edit
state, and of a reference only the field's name:

- **Strandbad:** 7 of 28 paragraphs have a reference. The news teaser and the
  contact have no text at all, the link no address, the images no alt text.
- **The jubilee page:** 25 of 33, 18 of them images with nothing.
- **All 80 pages:** about 250 of 902 paragraphs are of such types (links,
  teasers, images, contacts, fragments, charts).

Three of the five points of the review `checks-2` are only in the rendered page:
the link to `example.com`, the news item's date, the contact's opening hours.

### What is wrong with it

- **No UUIDs,** so a review reads the page twice (above).
- **Only what is shown at the moment:** two of the Strandbad's three gallery
  images aren't in it (10 paragraphs on two of the 80 pages). The content read
  has all three.
- **Addresses of image files:** 438 of the Strandbad's 4,578 characters, 2,019
  of the jubilee page's 9,576.
- **The same words as the content read,** mostly: 213,339 characters over the 80
  pages against 197,976.
- **Rendered isn't stored,** so its description and its result both warn never
  to copy from it into a field.

And it's one of three reads of the whole page (`get_page_structure`: 273,516
characters over the 80 pages). For "Mach die Seite attraktiver." the routing
picked each of the three once.

### One cause, two ways

No read has both the paragraphs (their UUIDs) and what they show.

- **1. The page's text gets the paragraphs** (way A above). Small. Three reads
  of the whole page stay, and the warning about rendered text matters more.
- **2. The content read gets what a paragraph shows, and `get_page_text` goes.**
  A paragraph with a reference, or without text of its own, also has what it
  renders (the teaser's page with its date, the contact's hours, a link's
  address, an image's alt text), and the read has the page's own fields. A
  paragraph's own text stays the stored one. Then nothing rendered sits where a
  text can be edited, a review and a summary need one read, and a tool, its
  warnings and a choice of the routing go. Lost: what the page renders outside
  its paragraphs and fields (the breadcrumb, what the layout adds).

Way 2 isn't measured: how large the read gets, and whether a review and a
summary are as good from it (cases 9, 7 and 15). The three points above are all
in paragraphs with a reference, so it would have them.
