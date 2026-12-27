# The page's text names its paragraphs

**State: proposed on 2026-12-27, not decided.** From the follow-ups ("A start
with two reads of the same page"): a review reads the page twice, once for what
it shows and once for the paragraphs' UUIDs.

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
