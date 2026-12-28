# The agent's read: a paragraph that shows more than its text

**State: decided, built (2026-12-27) and checked with the model (2026-12-28).**
Jan: "A, build it as recommended." "Decided and built", at the end. From the
follow-ups ("A teaser list with a title of its own is that title only, for the
model").

## The problem

`get_all_page_content` has each paragraph's own stored text (`text`), and what
it shows (`rendered`) only for a paragraph with a reference field or without a
text of its own (`agent-page-text-paragraphs.md`). The rule stands for "its text
is all it shows". That doesn't hold for a type that has a text and shows content
from somewhere else: an option, its own code, a composition's structure.

- **A teaser list with a title of its own** is that title only. With "Aus dem
  Rathaus" on the front page's news list, the read has
  `{ "bundle": "teaser_list", "text": "Aus dem Rathaus" }`: the three news and
  "Alle Meldungen" are gone. None of the five lists on the 80 pages has a title,
  so this one was found by trying.
- **The front page's fragment "Heute"** is on the 80 pages as they are. Its text
  is its seven labels, both of two alternatives among them. What it shows is
  something else:

  ```json
  {
    "bundle": "blokkli_fragment",
    "text": "Heute\n\nHeute geöffnet\n\nHeute geschlossen\n\nNächste Abfuhr\n\nKehricht\n\nBis 7.00 Uhr an den Strassenrand\n\nDetails"
  }
  ```

  ```
  ## Gemeindekanzlei

  Heute geschlossen

  Wieder geöffnet am Montag

  ## Nächste Abfuhr

  Kehricht · Dienstag, 29. Dezember

  Bis 7.00 Uhr an den Strassenrand

  ## Gemeindeversammlung

  Samstag, 30. Januar

  [Details](/de/veranstaltungen/gemeindeversammlung)
  ```

- **The front page's call to action** shows "Samstag, 30. Januar um 19:30", from
  an option. Its text has the tagline, the title and the lead.

Five of the fragment's words are nowhere in today's read of the front page
("Gemeindekanzlei", "Montag", "Dienstag", "Samstag", "wieder"). The earlier plan
counted the words that the read lacks (75 of 13,791 over the 80 pages) and named
a notice's label, the link filter's words and the jubilee page: not these.

## Measured

A prototype on all 80 pages of the German content, in a throwaway sandbox
(2026-12-27; the patch is not in the repository). It gave every paragraph its
`rendered` and the texts its element shows, and the rules were applied to that.

**901 paragraphs, 243 with `rendered` today.** Of the others, 32 show a word
that their own text doesn't have:

| Type           | Paragraphs | What they show that their text lacks                                | `rendered`, characters |
| -------------- | ---------- | ------------------------------------------------------------------- | ---------------------- |
| Text           | 24         | a notice's label, from an option ("Information" 18, "Warnung" 6)    | 5,384                  |
| Composition    | 4          | a countdown, counted numbers, a timeline's years (the jubilee page) | 2,449                  |
| Call to action | 2          | the date, from an option                                            | 548                    |
| Fragment       | 1          | "Heute", above                                                      | 279                    |
| Story          | 1          | its tabs' labels, which are its sections' titles                    | 100                    |

- **Two of the 24 texts also show "(öffnet in einem neuen Tab)",** which the
  site's link filter adds to a link to another site.
- **Nothing else differs:** the other 239 texts, the 171 titles, 75 accordions,
  40 steps and 27 tables show no word that their text lacks.
- **The story is the one that adds nothing:** its sections have those titles as
  their own text.
- **The front page with titles on two of its teaser lists:** both show words
  their text lacks (69 and 28), so both would get their `rendered` (1,174 and
  438 characters), beginning with the title.

**The whole read, by rule,** characters over the 80 pages:

| `rendered` on a paragraph …                     | Paragraphs | Characters | More             |
| ----------------------------------------------- | ---------- | ---------- | ---------------- |
| with a reference field, or without text (today) | 243        | 304,590    |                  |
| … or that shows a word its text lacks           | 275        | 313,414    | 8,824 (2.9 %)    |
| every one                                       | 837        | 419,701    | 115,111 (37.8 %) |

- **24 of the 80 pages grow** with the second rule: the jubilee page by 2,457
  characters (11,873 to 14,330), the front page by 557, a page with notices by
  140 to 590.
- **Words of four letters and more** in place of any word: one paragraph less (a
  composition whose numbers count up: "120", "3", "600", "800"). A date and a
  price are numbers, so any length.
- **Time:** the prototype, which rendered every paragraph, took 36 ms on the
  median page and 66 ms at most.

## What the code has

- **The rule** is one condition in `get_all_page_content`
  (`referenceFields.length || !text`), and the tool's description says it: "A
  paragraph that references something (a teaser's page, an image, a link's
  target) or has no text of its own also has `rendered`".
- **A paragraph's own texts** come by field, each as markup or plain
  (`readBlockContentFields`).
- **No other tool reads what one paragraph shows.** `get_page_text` is gone, so
  what the read leaves out, the model can't get.

## Sources

- Anthropic, "Define tools" (quoted in `agent-page-checks.md`): "include only
  the fields Claude needs to reason about its next step."
- Anthropic, "Writing effective tools for AI agents" (through the fetch agent,
  fragments): "tool implementations should take care to return only high signal
  information back to agents", and a section on "optimizing the quantity of
  context returned back to agents in tool responses."

Both hold here: what a paragraph shows is what the model needs for a summary or
a review, and the same text twice is not.

## The ways

- **A. `rendered` also where the paragraph shows a word that its text doesn't
  have.** The read compares the words of what the element shows with the words
  of the paragraph's own texts. 32 more paragraphs, 2.9 % more. No site has to
  do anything, and the rule can be said to the model: without `rendered`, a
  paragraph shows the words of its `text` and no others.

  What it costs: a text with a notice comes twice for one word, its label (24
  paragraphs, 5,384 characters). A site whose filters add words to many texts
  gets many of them twice. The worst case is B.

- **B. `rendered` on every paragraph.** The simplest rule. 37.8 % more: every
  text, title and table twice (562 paragraphs that say nothing new).
- **C. The type says it:** a setting of `defineBlokkli` for a type that shows
  content of its own, and `rendered` always for such a type. Nothing twice by
  mistake. But a site has to know of it, and a type without it has the gap, as
  every type has today. The text's notice doesn't fit: the type would say it for
  all 265, or for none.
- **D. Leave it.** The fragment "Heute" stays seven labels, and a title on a
  teaser list takes its list out of the read.

## Recommended

**A.** The rule today is a guess at "its text is all it shows", and A asks that
directly. It finds what the guess misses on the 80 pages (the fragment, the two
calls to action, the notices, the compositions) and the teaser list that was
found by trying, and it leaves the 562 paragraphs alone that show their text and
nothing else.

**What a word is, and what is compared:**

- A word is a run of letters or digits, whatever its length, without regard to
  case. Soft hyphens and zero-width characters are taken out first, so that a
  site that hyphenates its texts doesn't get each of them twice.
- What the element shows: its texts as `rendered` has them (without the
  paragraphs inside it, and without what is hidden). The paragraph's own: its
  fields' stored values, markup as its text.
- **Not compared: images and link addresses.** A link's stored target and its
  rendered address differ by site (an internal link's alias), so comparing them
  would give a text with a link its `rendered` for nothing. On the 80 pages no
  paragraph differs by an image or an address alone.

**The description's sentence** (a draft, to be checked with the model):

> A paragraph that shows more than that text also has `rendered`: what it shows
> on the page, as Markdown, an image as its alt text. That is one that
> references something (a teaser's page, an image, a link's target), one without
> a text of its own, and one that shows words its text doesn't have (a list of
> other pages, a date). Without `rendered`, a paragraph shows the words of its
> `text` and no others.

**What it takes:**

- `helpers/rendered`: the words an element shows, against the words of the
  stored texts. Unit cases: a text that shows its text, one with a label, a list
  with a title, a hyphenated text, a number.
- `get_all_page_content`: the condition and the description.
- E2E: a teaser list with a title of its own has `text` and `rendered`, and a
  text that shows only its text has no `rendered`.
- The agent skill's paragraph on the read.

## Open points

1. **The way:** A to D. Recommended: A.
2. **A word of any length, numbers too.** Recommended, for dates and prices. The
   other way: four letters and more, which leaves out one composition here.
3. **The story's tabs** (its sections' titles, 100 characters): leave them in.
   Taking them out would need the read to know which words belong to the
   paragraphs inside.
4. **A check with the model:** recommended, since the description's words
   change. Case 9 once (the review of the Strandbad, where one text has a
   notice): it reads once, and says nothing of a `rendered` that isn't so.

## Seen on the way

- **A fragment's text is every text it could show.** "Heute" has "Heute
  geöffnet" and "Heute geschlossen" side by side, and nothing in `text` says
  which one the page shows. With A, `rendered` does.

## Decided and built

Jan, 2026-12-27: "A, build it as recommended." So also: a word of any length,
numbers too; the story's tabs stay in; a check with the model.

- **`showsMoreThan(element, texts)`** (`helpers/rendered/index.ts`): whether the
  element shows a word that none of the paragraph's own texts has. A word is a
  run of letters or digits. Each text node by itself, without regard to case and
  order, and without soft hyphens and zero-width characters. A stored markup
  value is parsed, a plain one is read as it is. Nothing of what the conversion
  leaves out counts: the paragraphs inside, what is hidden, a drawing, the
  inside of an image.
- **`get_all_page_content`** gives `rendered` to a paragraph with a reference
  field, without a text of its own, or for which that holds.
- **The description** has the draft's sentence, word for word: 1,333 characters
  in place of 1,127. The server sends it without a restart (read from a mock
  conversation's transcript).

**Measured again** (a throwaway sandbox, with the built rule): 313,414
characters over the 80 reads and 275 paragraphs with `rendered`, both as the
prototype said. The 32 more are the same ones, by type: 24 texts, 4
compositions, 2 calls to action, the fragment and the story. One `rendered`
differs from the prototype's: the jubilee page's countdown, 17 minutes on. The
read takes 35 ms on the median page and 57 ms at most.

**Checked:**

- Unit (`helpers/rendered/index.spec.ts`), nine cases, all seen failing: a text
  that shows its text, a label, a list below a title, a number, the texts
  together in any order and case, a soft hyphen, what the read leaves out, a
  plain text with angle brackets, a text shown with other words.
- E2E, both seen failing: the teaser list of the page "Teasers" gets a title,
  and the read has it as `text` and the list as `rendered`
  (`features/agent/tools/get_all_page_content.test.ts`); on the page "Links" a
  title with "ß" and a text with a link to another site have their stored value
  as `text` and what the page shows as `rendered`
  (`features/agent/tools/processed-text.test.ts`).
- `bun run verify`: all 12 gates. E2E `features/agent` and the model test's
  panel: 50 files, 241 tests.

**What the second E2E case shows:** a text whose words the backend changes while
it renders them gets `rendered` too, beside its stored `text`. That is the rule
as decided ("a site whose filters add words to many texts gets many of them
twice"), and it's the first time that a plain text paragraph has both. `text` is
the stored value as before, and the description says never to write `rendered`
into a field. Whether the model keeps to that for such a paragraph is what the
check's second case was for ("Checked with the model": it didn't get there).

## Checked with the model

Jan, 2026-12-28, run `check-3`: cases 9 and 2 on the Strandbad, each in a
conversation of its own.

### Case 9, the review (`080146-c09.json`)

- **Two requests,** as in `content-read`: the first calls `get_page_issues`
  (1,185 characters) and `get_all_page_content` (7,547), the second is the
  reply.
- **The read differs from `content-read`'s in one paragraph:** the notice about
  bad weather now has `rendered` ("Warnung", then its text as Markdown) beside
  its `text`. That is the 141 characters more (7,406 before). The news item's
  date is the other difference, and it comes from the bake.
- **Five points, each with its paragraph:** the link to `www.example.com`, the
  table without header cells, the image without alt text, the subheadings inside
  texts, the news item's date. The same ones as in `content-read`, less the one
  about the title «Baderegeln».
- **Nothing is said of the notice or of a `rendered` that isn't so,** and what
  the reply says of the checks is true (nothing flagged for readability, the
  heading structure, the language and the validations).
- Input tokens over both requests: 30,889 (31,344 in `content-read`; the
  description of `get_page_issues` got 311 characters shorter in between, so the
  two don't compare one to one).

### Case 2, the change to the notice (`080228-c02.json`)

- **The change is right:** the stored value with its bold beginning, the kiosk
  in the first sentence ("bleiben das Bad und der Kiosk geschlossen"), "es" made
  "das Bad" in the second. No "Warnung" in it, no Markdown. One approval, five
  requests, a reply of two sentences that says both changes.
- **It doesn't show what it was for.** The model never called
  `get_all_page_content`, so the notice's `rendered` was never in the
  conversation. The routing loaded `search_text` for this prompt; the model
  found the notice with it, read the field with `get_content_fields` and wrote
  it.
- **That was to be known:** the runs `baseline` and `skills` found the notice
  with `search_text` too. Only the two of `new-prompt` read the whole page
  first, and the case was named after those.

### The change after a read of the whole page (`083640-c02-c09.json`)

The second case didn't show whether a model that has a text paragraph's `text`
and its `rendered` in the conversation writes the stored one. So one more
conversation on the Strandbad, the same day and run: case 9's prompt, then case
2's.

- **The review reads the page,** as above: the notice has `rendered` ("Warnung",
  then its text) beside its `text`. Five points with their paragraphs, two small
  ones without.
- **The change is a patch of the field:** `update_text_fields` with a search
  ("bleibt das Bad geschlossen.") and its replacement ("bleiben das Bad und der
  Kiosk geschlossen."), right away, without a read of the field before it. One
  approval. The stored value keeps its bold beginning, and has no "Warnung" and
  no Markdown.
- **What that shows:** with both in the conversation, nothing of `rendered`
  reached the field. The model didn't have to choose between the two as a whole
  value: the words it searched for are in both. A change that replaces the whole
  value after such a read isn't in any run.
- Three requests for the change (five in the conversation of its own): the
  tools' load, the patch, the reply.
