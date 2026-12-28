# The routing's leftovers: a finder that is never used, a search that isn't enough, a library text

**State: decided and built on 2026-12-28; checked with the model the same day
(run `routing-leftovers`). To decide: the library skill's line, which changed
nothing.** From the follow-ups ("The routing": `find_paragraphs` is picked and
never called, a change of a text starts with a search, a change to a text from
the library gets the tool to write it). Jan picked it as the next entry.

## Measured

From what is stored: the routing's last check (`content-read`, 2026-12-27: 29
prompts, three answers each) and the 57 conversations of every run of the model
test. No request to the model for this.

### `find_paragraphs`

- **The routing picks it in 9 of 87 answers:** for "Verschiebe den Hinweis zum
  schlechten Wetter …" and "Der Abschnitt «Was Sie erwartet» soll nur zwei
  Spalten haben." all three times, for the custom section above the opening
  hours twice, for the gallery's first image once. Each time a message names a
  paragraph by a word.
- **The model never calls it:** not once in 57 conversations, also not in the
  four where it was loaded. It finds such a paragraph with `get_page_structure`
  (15 calls), `search_text` (9) or the page's content (29).
- **A pick costs about 540 tokens** of definition, in the conversation from then
  on.
- What only it can do: list paragraphs by a type, a nesting or an option's
  value, without their texts. No case asks for that.

### A search, then the same paragraph again

`search_text` returns a snippet of up to 150 characters around the first match.

- **All 9 searches found their paragraph.** Two were the library's table.
- **Four of the other 7 were followed by a change of the text they found, and
  before two of those four the model read the paragraph again** to have its
  whole text (`get_content_fields`, which it had to load first: the notice on
  bad weather in the run `check-3`, the kiosk's text in `skills`). The other two
  it changed straight from the snippet, with a search and its replacement. The
  three searches for the dog tax were answered from the snippet.
  - Corrected on 2026-12-28, after the check: the proposal that Jan decided on
    said "after 5 of the other 7". The three reads after the dog tax's search
    were of a page that the user had changed in between ("Und jetzt?"), not of
    the search's paragraph for its text.
- **One request more:** "Der Text zum Kiosk ist noch englisch. Übersetze ihn."
  took 4 requests where the routing had loaded the page's content (5,506
  characters read), and 5 where it had loaded the search (279 characters, then
  315 for the fields).
- The routing picks the search for a change of a text that the message names by
  a word: all three times for the kiosk's text and for the notice on bad
  weather.

### A text from the library

- **With the library's paragraph selected,** the routing picks the library's
  skill all three times, and beside it `update_text_fields` twice and
  `get_content_fields` twice. The text can't be changed on that page: the skill
  says so in its text, and not in the line the routing reads ("Load it before
  you search that library, or change or detach a paragraph that comes from it").
- **With nothing selected,** it picks `search_text` and `update_text_fields`. It
  can't know where the table comes from, and its rules say not to guess. Nothing
  to change there.
- `update_text_fields` is about 920 tokens of definition.

## Proposed

1. **`find_paragraphs` goes.** The routing's picks for a paragraph that a
   message names then fall to the tools the model uses.
2. **A search's match has the field's whole text** where that is short, so that
   a hit is enough to change the text or to answer from it: no second read, and
   no tool to load for it. A long field keeps the snippet, marked as one, and a
   result with many matches too.
3. **The library skill's line says what can't be done on the page:** that the
   texts and media of such a paragraph are changed in the library.

What isn't proposed: steering a change of a text to the page's content in place
of the search. That read is 5,500 characters on the Strandbad and grows with the
page; a search doesn't.

## Open points, as proposed

1. **`find_paragraphs`.**
   - **A, remove it.** Recommended. One tool and one line fewer in every
     conversation's head, and nothing left to pick wrongly. What is lost: a list
     by an option's value ("every section with three columns"), which the model
     then reads from the structure and the paragraphs' options.
   - **B, keep it with a narrower line,** such as "List the paragraphs of a
     type, in a field or with an option's value." The capability stays, for a
     tool that nothing has used, and the line is one more to check.
   - **C, keep it and leave it out of the routing's list.** The model can still
     load it, and hasn't.
2. **How much of a text a search returns.** Recommended: the whole field up to
   1,200 characters, for as many matches as fit into 6,000 characters together;
   after that, snippets as now. The Strandbad's longest text is 462 characters,
   and its page's content 5,500. A search for a common word then stays about as
   large as a read of that page.
3. **The library skill's line.** Recommended: "… A paragraph that comes from it
   ("from_library") can't be changed on the page: its texts and media are
   changed in the library." The words are the routing's to read, and the model's
   in its list of skills.
4. **The check, by Jan:** one press of "Route the cases", and two conversations
   of the short run: the translation (`strandbad-translation`) and the questions
   (`zuzug-questions`, whose second case searches). To see: no pick of a tool
   that isn't called for cases 4, 5, 6 and 12, the kiosk's text changed without
   a second read, and the library's paragraph without `update_text_fields`.

## Decided and built

Jan, 2026-12-28:

1. **`find_paragraphs` stays, and the routing isn't offered it** (C, not the
   recommended removal). `LEFT_TO_THE_ASSISTANT` in `server/helpers/routing.ts`,
   beside the list of what a message comes with: the tool isn't in the routing's
   list nor among the names its answer may have. The model still has its line in
   the system prompt and can load it.
2. **A search's match has the field's whole text,** as recommended: up to 1,200
   characters a field and 6,000 a result (`tools/search_text/matches.ts`). A
   match has `text` (the whole stored value) or `snippet` (150 characters around
   the first hit, as before), never both. `matchedText` is gone.
3. **The library skill's line,** in these words: "The texts and media of such a
   paragraph can't be changed on the page: that is done in the library." Not the
   proposed "can't be changed on the page" for the paragraph as a whole: its
   options can be, which the skill's text says.
4. The check is Jan's (below).

Built beside what was decided, since the whole text made it matter:

- **A match is one field, not one paragraph.** Before, a paragraph whose title
  and text both had the query was one match: the first field's snippet, with the
  hits of both counted. With the whole text of the first field alone, the model
  would take the title for all there is. Each field that has the query is now a
  match with its own count; a paragraph's fields stay together, the paragraph
  with the most hits first. `totalMatches` counts fields, the row in the panel
  paragraphs, as before.
- **Hits are counted with the global flag.** The model writes `/kiosk/i`:
  without `g`, a field with three hits counted one, and a pattern with groups
  counted its groups.

The tool's description says what `text` and `snippet` are, and that a rendered
snippet is no text to change. Its line for the routing is as it was.

## Checked

- Specs first: the routing's case failed against the unchanged code (the request
  named `find_paragraphs`); the cases of the search's matches are new with their
  file (`tools/search_text/matches.spec.ts`, six).
- `bun run verify`: all 12 gates.
- E2E, the seven specs of the agent that use the search or the routing (among
  them `tools/processed-text`, which now expects the whole stored value of a
  field's match): 37 passed.
- Not checked: the search on a page with a field over 1,200 characters or with
  more than 6,000 characters of matches (the unit cases hold the limits), and
  the model.

## The check with the model (Jan, 2026-12-28, run `routing-leftovers`)

One press of "Route the cases" (87 answers), and two conversations: the
Strandbad's changes (cases 1 to 5) and its custom section (case 12). Not the two
that were named for it (the translation and the questions).

**The routing, where it picked `find_paragraphs` before:**

| Case                          | Before (`content-read`)                                                                                     | Now                                                                      |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| 4, move the notice            | `find_paragraphs` 3, `move_paragraphs` 3, the structure 2                                                   | `move_paragraphs` 3, with one read each (the content 2, the structure 1) |
| 5, a section's columns        | `find_paragraphs` 3, the two option tools 3                                                                 | the structure 3, the two option tools 3                                  |
| 6, the gallery's first image  | the two media tools 3, the structure 2, `find_paragraphs`, `get_child_paragraphs` and `select_media` 1 each | the structure and the two media tools, 3 of 3                            |
| 12, a section above the hours | `find_paragraphs` 2, the content 1, `move_paragraphs` 1                                                     | the content alone 1, the structure with `search_text` 2                  |

- An answer picks 1.4 tools (1.6 before). The same pick every time: 13 of 29
  prompts (14 before).
- **Case 12 still gets two finders in two of three answers:** the search has
  taken the place of `find_paragraphs` beside the structure. In the conversation
  the routing loaded the structure alone, and the model called nothing else to
  find the place.
- **One answer had no call that could be read** (the restructuring, its third):
  the response ended with `tool_use`, and the call's input wasn't a JSON object.
  Nothing was loaded for it.

**The library's paragraph, selected:** the skill in 2 of 3 answers (3 of 3
before), `update_text_fields` in 3 of 3 (2 of 3 before), `search_text` and
`get_content_fields` in 2 each. One answer picked what case 13 gets with nothing
selected. The skill's new sentence changed nothing that three answers can show.

**The search's whole text, in the conversation:** for the notice on bad weather
(case 2) the model loaded the search, got the notice's whole text (297
characters in all) and changed it with a search and its replacement. No second
read. It did the same from a snippet in two of the three runs before, so this
shows that nothing broke, not that the whole text saved a read.

**Not shown:** a translation after a search (case 14), the one case where the
model needs the whole text and read the paragraph again before. The translation
was run for it afterwards (the same run, 11:44): the routing loaded
`get_all_page_content` for it, its pick in one answer of three, so the model
read the page (8,321 characters) and never searched. Four requests, the kiosk's
text translated with its heading, the gallery refused in German. And cases 4 and
5 as a conversation's first message: in the conversation they came fourth and
fifth, where nothing is routed (the model loaded `move_paragraphs` and the two
option tools itself and called them).

## To decide

**The library skill's sentence.** It was added for the routing, which picks the
tool to write a text all the same.

- **A, take it out again.** Recommended. The conversation's model loads the
  skill for such a paragraph anyway (the line's "Load it before you … change … a
  paragraph that comes from it"), and reads there what can't be changed. The
  sentence is then about 20 tokens in every conversation's head that no check
  backs.
- **B, keep it.** It is true, and one press is three answers.

Either way the routing keeps picking `update_text_fields` (about 920 tokens) for
a change to a selected paragraph from the library. A rule of the routing for it
would be words for a rare case: not proposed.

## Not known

- What the routing picks for cases 4 and 5 now: the structure, which fits, or
  the search, which doesn't for a section's options. The check shows it.
- How often a search misses when the user names a text by its topic and not by a
  word in it. None of the nine did.
- Whether the model changes a field from a `snippet` when a match has no `text`.
  It did so twice from the snippets before, both times with a search and its
  replacement, which a part of the stored value allows.

## Left as it is

- **`find_paragraphs` itself:** declared, and called in no conversation.
- **A start with two reads of the same page:** in the last check only a
  restructuring of the whole page gets both, and the model calls both there.
- **A fix of hard texts with tools beside its skill:** one answer of three, as
  before. To watch.
- **An answer without a call:** none in 87.
