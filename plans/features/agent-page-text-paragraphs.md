# The page's text names its paragraphs

**State: decided, built and checked with the model on 2026-12-27.** Two ways
were proposed: the page's text gets a marker per paragraph (below), or the
content read gets what a paragraph shows and `get_page_text` goes ("The second
way, worked out"). Jan: "yes, build the second way as recommended". What was
built, what differs from the proposal and what the model made of it: "Decided
and built" and "Checked with the model", at the end. From the follow-ups ("A
start with two reads of the same page"): a review read the page twice, once for
what it shows and once for the paragraphs' UUIDs.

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

Way 2 is worked out and measured below.

## The second way, worked out

Jan, 2026-12-27: "yes, work out the second way with the sizes measured".

### What the read returns

`get_all_page_content` keeps its shape and gets two things:

```json
{
  "page": {
    "rendered": "1. [Start](/de)\n2. [Themen](/de/themen)\n…\n\n# Strandbad\n\nSchwimmen im See, …\n\n(image: Das Strandbad: ein Becken am See …)"
  },
  "content": {
    "field_paragraphs": [
      {
        "uuid": "3ec63130-…",
        "bundle": "text",
        "text": "<p><strong>Bei schlechtem Wetter</strong> bleibt das Bad geschlossen. …</p>"
      },
      {
        "uuid": "a6a5a879-…",
        "bundle": "teaser",
        "referenceFields": ["field_link", "field_media"],
        "rendered": "[\n\n(image: Frühschwimmerinnen und -schwimmer …)\n\nNews, 23. Dezember 2026\n\n### Das Strandbad öffnet am Samstag\n\nNach der Sanierung öffnet das Bad …\n\n](/de/aktuelles/das-strandbad-oeffnet-am-samstag)"
      },
      {
        "uuid": "3ebd7978-…",
        "bundle": "link",
        "text": "Saisonkarte kaufen",
        "referenceFields": ["field_link"],
        "rendered": "- [Saisonkarte kaufen](https://www.example.com/season-ticket)"
      }
    ]
  }
}
```

The texts are the prototype's for the Strandbad, shortened.

- **`text` stays what it is:** the paragraph's own stored text.
- **`rendered` on a paragraph with a reference field, or without text of its
  own:** what its element shows, as Markdown (the conversion `get_page_text`
  has, with its tables). Without the paragraphs inside it, which have their own
  entries. An image is its alt text, `(image: …)` or `(image without alt text)`:
  no addresses of image files.
- **`page.rendered`:** what the page shows outside its paragraphs: the
  breadcrumb, the title, the lead, the hero image, and what the template adds (a
  detail page's contact and "Auf dieser Seite", the list of a listing page).
- **`get_page_text` is removed.** Its conversion (`markdown.ts`) moves to the
  helpers.

### Measured

A prototype of it on all 80 pages of the German content, in a throwaway sandbox
(2026-12-27; the patch is not in the repository). 901 paragraphs, 248 of them
get `rendered`. Characters of the results:

|                       | Page text | Content read today | With `rendered` | And the page |
| --------------------- | --------- | ------------------ | --------------- | ------------ |
| The median page       | 1,983     | 1,340              | 1,807           | 2,255        |
| Strandbad             | 4,650     | 5,484              | 6,997           | 7,406        |
| 800 Jahre             | 9,899     | 9,135              | 11,596          | 11,596       |
| Aktuelles (a listing) | 3,155     | 106                | 479             | 2,731        |
| All 80 pages together | 213,338   | 197,976            | 234,234         | 296,857      |

What that means per task, over all 80 pages:

| Task                             | Reads today                            | Today   | Way 2   |      | Way 1 (markers) |
| -------------------------------- | -------------------------------------- | ------- | ------- | ---- | --------------- |
| A review                         | the page's text, then the content read | 411,314 | 296,857 | −28% | 260,202         |
| A summary, a question            | the page's text                        | 213,338 | 296,857 | +39% | 260,202         |
| Finding the paragraphs to change | the content read                       | 197,976 | 296,857 | +50% | 197,976         |

- **Way 2 isn't the smaller one.** The markers of way 1 cost less for a review
  and for a summary, and nothing for a change. On the median page way 2 adds
  about 900 characters to the content read, some 250 tokens.
- **A review reads once:** the Strandbad's 10,134 characters become 7,406, the
  jubilee page's 19,034 become 11,596, and the requests for the second read go.
- **The content read's other use is the more frequent one:** the routing picked
  it for a change in 12 of 84 answers, the page's text in 10. Each of those gets
  larger. What it gets for it: a teaser, an image or a contact can be found by
  what it shows (today the Strandbad's news teaser and its contact are a UUID
  and a type, nothing else).
- **The page's part** is 58,552 characters over the 80 pages (16,560 of them the
  addresses of its links). The median by type: 881 on a detail page, 870 on an
  office, 690 on an editorial page, under 500 on events, news and publications.
  A listing is nearly all page: Aktuelles has 2,159 of 2,731.
- **What the page's text has and this read doesn't:** 75 of its 13,791 words of
  four letters and more. They are the label of a notice ("Warnung",
  "Information"), the link filter's "(öffnet in einem neuen Tab)", and 38 on the
  jubilee page that the page's text runs together ("800Jahre"). Without the
  page's part it would be 1,586, most of them on the listings (Aktuelles: 130 of
  172).
- **Time:** the prototype rendered every paragraph and the page: 6 ms on the
  median page, 67 ms at most.

The other rule that was tried: `rendered` wherever it has a word that the stored
text lacks. It lacks none of the page's words, but it is 309,147 characters, a
text with a notice's label gets its whole text twice (31 of 265), a composition
too (the jubilee page: 16,524 in place of 11,596), and only 21 of 104 links get
one (the others' addresses have no new word). So the model couldn't tell which
paragraph has one.

### What speaks for it, and against

For:

- One read has the paragraphs and what they show, so a review needs no second
  one and a summary can point to a paragraph.
- Stored and rendered are apart: `text` is what a field holds, `rendered` is
  only where there is no text to copy by mistake. The two warnings of
  `get_page_text` ("Never copy a passage from here …") go with it.
- A tool, its line in the list and one choice of the routing go: two reads of
  the whole page are left, the tree (`get_page_structure`) and the content.
- Every paragraph is in it, also one that isn't shown at the moment (a gallery's
  other images).

Against:

- Larger for a summary and for a change (the table).
- A summary and a review read stored HTML in JSON, not the page as Markdown.
  Whether they are as good is to check with the model.
- More to change than the markers: the tool's specs move, the docs, the skills
  and the model test name the tool.
- A project's own prompts and skills that name `get_page_text` break. The
  sandbox's style guide prompt does.

### Open points

1. **The second way, the first, or neither.** Recommended: the second, for the
   reasons above, not for its size.
2. **Which paragraphs get `rendered`.** Recommended: the fixed rule (a reference
   field, or no text of its own). The model can know it, and the 75 words it
   leaves out are no content.
3. **The page's part.** Recommended: always. Without it the listings and the
   page's title and lead are missing, and a parameter is one more thing for the
   model to think of. The other ways: only by a parameter; or without the
   addresses of the page's own links (16,560 characters less).
4. **`get_page_text` goes at once,** with a line in the changelog, and no tool
   of that name stays behind. Recommended. To know: whether the project that
   uses the agent names it in a prompt or a skill of its own.
5. **The check with the model:** the routing once, then three conversations of
   one case each: case 9 (the review: one read, the points with their
   paragraphs), case 7 (a summary) and case 23 (a rewrite that starts with the
   content read).

### What it takes

- `get_all_page_content`: `rendered` and `page`, from the elements the editor
  has registered. Two things the prototype didn't solve:
  - In the structure view the page isn't rendered: the read then has no
    `rendered`, and says so (`get_page_text` has no check for that today).
  - A paragraph that isn't shown at the moment should get what it would show.
    The prototype's had what was left of it: "Bild 2" for a gallery's second
    image.
- The lines of the tools' list: the content read's names the summary, the answer
  and the review; the sentence "A review also takes get_page_issues" moves to
  it.
- `get_page_text` is deleted: its E2E spec's cases and those of
  `processed-text.test.ts` that call it move to the content read's; the unit
  specs that only use its name take another tool's.
- `styleGuide.ts` of the sandbox, the docs (`architecture.md`), the skills
  (`agent`, `agent-e2e-testing`, `blokkli-setup-agent`), the translations of the
  tool's labels.

## Decided and built

Jan, 2026-12-27: "yes, build the second way as recommended". So: the second way,
the fixed rule for `rendered`, the page's part always, `get_page_text` gone at
once.

- **`get_all_page_content`** has `rendered` on a paragraph with a reference
  field or without a text of its own, and `page.rendered`. Its line in the
  tools' list: "Every paragraph with its UUID and what it says: for a summary,
  an answer or a review, and to find those to change. A review also takes
  get_page_issues."
- **`app/helpers/rendered`** makes the text (`renderedText`): an element as
  Markdown, without the paragraphs inside it and without what is hidden. An
  image is `(image: its alt text)` or `(image without alt text)`, on a line of
  its own. A link of the page to itself has no `blokkliEditing` (the editor's
  parameter, with the page's UUID).
- **`get_page_text` is deleted,** with its labels. A prompt or a skill of a
  project that names it has to name `get_all_page_content` (the sandbox's style
  guide prompt did).

What differs from the proposal:

- **A paragraph that the editor doesn't show has no `rendered`,** and
  `notRendered: true` says so. The proposal wanted what it would show, but there
  is nothing to read: a field in proxy mode (a gallery as a slider) renders the
  one paragraph it shows, and the element of each other one is its page in the
  field's band ("Bild", "2").
- **`hidden: true` on a paragraph that visitors don't see** (unpublished, or
  hidden by its options or by the page). The page's text left those out, so a
  summary didn't have them. The content read lists them, and now says which.
- **In the structure view** the read has no `rendered`, and a `note` says why.

The built read on the 80 pages (2026-12-27): 297,107 characters (the
prototype's: 296,857), 2,259 on the median page, 7,406 for the Strandbad, 11,596
for the jubilee page. 243 of 901 paragraphs have `rendered`, 9 are
`notRendered`, none is `hidden`. 2 ms on the median page, 28 ms at most.

Open: **whether the project that uses the agent names `get_page_text`** in a
prompt or a skill of its own (not answered).

## Checked with the model

Jan, 2026-12-27, run `content-read`: the routing's check once
(`routing/123115.json`), then cases 9, 7 and 23, each alone.

### The routing

- **The review (case 9):** `get_all_page_content` and `get_page_issues`, 3 of 3.
  Before: `get_page_text` and `get_page_issues`.
- **The summaries (cases 7 and 15):** `get_all_page_content`, 3 of 3 each.
- **"Mach die Seite attraktiver." (case 8):** `get_all_page_content`, 3 of 3.
  Before, each of the three reads of the whole page once.
- **Over all 87 answers** the content read is picked 26 times (12 of 84 before),
  `get_page_structure` 12 times (24 before). "Kürze den ersten Text." (case 16)
  now gets the content read 3 of 3, where it got the tree twice.
- **To watch:** for "Welche Texte dieser Seite sind schwer zu lesen? Verbessere
  sie." (case 22) one answer of three now picks tools beside the readability
  skill, the content read among them. Before, none did. One press: the picks
  differ between presses.

### Case 9, the review of the Strandbad (`123245-c09.json`)

- **Two requests** in place of five (`checks-2`): the first calls
  `get_all_page_content` (7,406 characters) and `get_page_issues` (1,185), the
  second is the reply. Before, the two reads were 10,220 characters. Input
  tokens over all requests: 31,344 in place of 78,897.
- **Every point has its paragraph,** from the one read: the image without alt
  text and the table without header cells (the checks' findings), the link to
  `www.example.com` and the news item dated 23 December (both from `rendered`),
  two points of the site's rules.
- **What it says of the checks is true:** nothing flagged for readability and
  the heading structure.
- It doesn't mention the contact's opening hours, which `checks-2` did. They are
  in the read (the contact's `rendered`).

### Case 7, the summary (`123329-c07.json`)

- One read (7,701 characters), then the summary: three points, each fact in the
  read (the 14 days, the fine, Fr. 20.– a person, the documents, whom to tell).
- **The second step, "Wo steht das mit der Hundetaxe?", needs no read:** the
  reply names the paragraph by its UUID (the accordion's text with "Fr. 120.– im
  Jahr"). The page's text had no UUIDs.

### Case 23, the rewrite (`123410-c23.json`)

- Five requests, as in the runs before (`skills`, `skills-2`). The read is 5,935
  characters in place of 4,838.
- It finds the texts below the titles «Gesuch» and «Auflagen», and rewrites them
  with `delegate_text_rewrite`. The one that was refused with a reason is
  written again as the reason asks.
