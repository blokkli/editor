# The new system prompt's model test: the run `new-prompt`

The cases of the model test (`.claude/skills/agent/model-test/`) with the system
prompt of `0e5efba47`, one conversation at a time, each compared with the
baseline's (`tmp/agent-test/baseline/`, the old prompt, 2026-12-25). Jan runs a
conversation and stores it; what it shows is written down here.

The conversations compare with the baseline's, each on its own. A fix during the
run is named with the finding it answers, with what it changes of the head (F1:
nothing; F2: two texts), and the conversation it concerns is run again where
more than a sentence of it depends on the fix.

Claude Sonnet 5.6, effort `medium`, adaptive thinking, as in the baseline.

## What the run shows

The run is complete (2026-12-26): 14 conversations, 21 cases, all pass. No
finding is the model's. Three are ours: F1 and F2 were fixed during the run, F3
after it. Ten remarks (R1 to R10), none of which fails a case.

**Against the baseline,** over the 13 conversations that have one:

|                                    | New       | Baseline  |      |
| ---------------------------------- | --------- | --------- | ---- |
| Requests                           | 96        | 112       | −14% |
| Input tokens, all requests         | 2,108,000 | 3,201,000 | −34% |
| Output tokens                      | 21,800    | 24,200    | −10% |
| Tokens written for an hour         | 18,900    | 73,200    | −74% |
| Cost, at Sonnet's prices, in cents | 90.5      | 127.6     | −29% |

The cost is each request's usage at $2 a million tokens of input, $2.50 written
for five minutes, $4 written for an hour, $0.10 read and $10 of output. One run
each, and the cache's state differs a little between them: the baseline wrote
its first head, the new run wrote one anew after F2's fix.

**Where it comes from:**

- **The head** is 10,605 tokens on the Strandbad page, where it was 16,181, in
  every request.
- **What pages and users share:** 9,057 tokens of the head, 85%, are the same on
  every page and for the three users of the run. The first request on another
  page writes 1,300 to 1,550 tokens for an hour, where it wrote 8,300 to 8,500;
  a user with another role wrote all of the head before (15,300), and reads
  those 9,057 now.
- **Fewer requests** in five conversations (4, 4, 1, 6 and 3 fewer), two more in
  one (`numbers-chart`, R8), the same in seven.

**What the prompt was written for, and the run shows:**

- A short text is written by the model itself (cases 1, 14).
- A check that finds nothing is said to have found nothing, and nothing is
  changed (case 10; the baseline rewrote two texts).
- Replies are a sentence or two after a change, and don't repeat the new text.
- A plan comes unasked for a restructuring (cases 18, 20), says what changes in
  the user's words, and runs to its end by the rules that come with its
  approval.
- A paragraph from the library and an unclear request are asked about first
  (cases 13, 8).
- What can't be done is declined in plain words, without a refused call: the
  weather and the setup (17), a read-only editor (16), a translation's structure
  (14), a custom section without the permission (21, one refusal).
- The reply's language is the user's, the page's text the page's (15, 14).

**What it doesn't show as written:** "One reading of the page is enough" (R1,
R3, R8). The model starts with the reading tool that the routing loaded.

**The draft's points to decide, as far as the run answers them:**

- _Whether a plan comes unasked (1):_ yes, for the restructuring, both times.
- _Which tools are always loaded (5):_ 12 of the run's 102 requests only load a
  tool or a skill. The model loaded 15 different tools itself, none more than
  twice: no tool stands out to be loaded always.
- _When a text is delegated (6):_ never in this run. `delegate_text_rewrite`
  came with a skill in seven conversations and wasn't called; the run has no
  long rewrite, and case 10's page has nothing to rewrite.
- _"du" in German (3):_ kept in every German reply.

**To decide with Jan,** in the order of what they'd save:

1. **F3 and R10:** built after the run and checked (see F3): no add to the page
   takes a read for the field's name any more. Left of R10: the kinds of a
   bundle's content fields, which `get_bundle_info` is still asked for.
2. **The routing:** what it loads is 800 to 11,000 tokens of a conversation's
   first request, and it decides which read the model starts with ("What the
   start loads, measured", below). Decided with Jan (2026-12-26), in this order:
   1. _A check of the routing by itself,_ built: the panel's "Route the cases"
      asks the small model about every case's first prompt, three times each,
      and `bun run agent:routing` reads what it stored (the model test's README,
      "The routing"). Run twice ("The routing by itself: the baseline", below).
   2. _Its request,_ built ("The routing's request, rewritten", below): the
      lists in a system prompt that the provider's cache keeps, the user's words
      alone as the message, the tools' summaries in place of their descriptions,
      and rules to pick by. The model thinks before it picks: decided with Jan
      after four results of the check (2026-12-26, "a longer wait for the
      initial response is absolutely fine for me, if it improves the performance
      of the following agent interaction. even a 5s wait for the first response
      would be fine for me"). Done.
   3. _The skills' tool lists,_ with the skills' texts (3, below):
      `rewrite-and-translate` without `delegate_text_rewrite`, `composition`
      with the guide and `create_composition`, `charts` with `create_chart` and
      `get_chart_data`. About 13,000 of the run's 70,400 tokens at the start; a
      change of a chart or a composition then takes a request to load, unless
      the routing picks the tool. Built with their texts, as proposed in "The
      skills, as they are" (decided with Jan, 2026-12-26). Not checked with the
      model yet.
   4. _The selection,_ built 2026-12-27 ("The routing is told what is selected",
      below): the routing gets the types of the selected paragraphs with the
      message. Checked with the model: the five probes are picked as they should
      be.
   5. _A review's start,_ built 2026-12-27 ("A review starts with the page's
      text and the readability check", below): three lines say what a review
      reads with, and the third wording stays: a review gets both reads three
      times of three, and no other prompt gets one of them by it.
   6. _What is left of the routing_ is in `agent-follow-ups.md`, "The routing":
      the read a change of a text starts with, `find_paragraphs`, an answer
      without a call.
3. **The other skills' texts,** which the rewrite left as they were: built as
   one step with the skills' tool lists ("The skills, as they are", below). The
   texts of `composition` and `charts` got one sentence each and are otherwise
   as they were: the charts' is 4,800 characters in the old voice, and says
   again what its tools' descriptions say.
4. **A rejected plan's reason** (the question after it is a guess). Decided,
   built and checked with the model on 2026-12-28 (`agent-plan-rejection.md`):
   the plan's card has a field for what should change. With a reason the model
   makes a new plan and asks nothing; without one the turn ends.
5. **What the model test doesn't reach:** a user whose skills or tools differ;
   debug mode. The readability rewrite and the delegated rewrite have cases
   since 2026-12-26, on a page of their own ("Anlässe auf öffentlichem Grund",
   `nodes/public-ground-events.yml`, in officialese on purpose): case 22 asks
   which texts are hard to read and has them improved (four of its six are
   flagged), case 23 has two long texts rewritten, and one of them again after a
   rejection with a reason. Not run yet.
   - _Seen while writing the page:_ the German score takes the period of "Fr.
     80.–" and of "22.00 Uhr" for a sentence's end (`getSentences` in the
     readability module's `builtin.ts`), so a text in the town's style scores
     easier than the same text with "80 Franken": 10.6 for 17.9, for the page's
     text about the fees. The page writes its sums and times without a period
     for that reason. Not looked at further: it is the check's, not the agent's.
6. **Whether the agent should run the editor's other checks** (F2): built
   2026-12-27 as `get_page_issues`, and checked with the model
   (`agent-page-checks.md`): a review is routed with it and `get_page_text`
   three times of three, and case 9's reply says of the checks what they
   returned.
7. **Small:** the reply's quotation marks (R7) and word for a paragraph (R9),
   lists with bold labels after a change (R4), a step completed with its work
   (R6), what a short reply leaves out (R5). Measured, decided and built on
   2026-12-28 (`agent-reply-wording.md`): a line each for R7, R9 and R5, a
   refusal of the server for R6, and R4 left as it is. Checked with the model
   the same day: R7, R9 and R6 are done, R5's sentence is to decide.

## The conversations

Requests and tokens are the new run's, with the baseline's in brackets.

| Conversation              | Cases         | Requests      | Input tokens, all requests | Output        | Result                                 |
| ------------------------- | ------------- | ------------- | -------------------------- | ------------- | -------------------------------------- |
| `strandbad-changes`       | 1, 2, 3, 4, 5 | 27 (31)       | 583,000 (857,000)          | 3,840 (3,770) | pass, with two remarks                 |
| `strandbad-review`        | 8, 9, 6       | 9 (13)        | 231,000 (437,000)          | 3,140 (2,910) | pass, with a finding of ours (F2)      |
| `strandbad-section`       | 12            | 6 (6)         | 243,000 (272,000)          | 1,790 (2,010) | pass, with a remark                    |
| `strandbad-plan`          | 18            | 7 (8)         | 192,000 (270,000)          | 3,120 (4,110) | pass, with a remark                    |
| `strandbad-plan-rejected` | 20            | 8 (14)        | 229,000 (515,000)          | 3,430 (4,060) | pass                                   |
| `strandbad-declined`      | 17            | 5 (5)         | 56,000 (84,000)            | 730 (740)     | pass                                   |
| `zuzug-questions`         | 7, 19         | 11 (11)       | 177,000 (237,000)          | 1,380 (1,450) | pass                                   |
| `zuzug-french`            | 15            | 6 (6)         | 91,000 (122,000)           | 1,220 (990)   | pass, with a finding of ours (F3)      |
| `news-readability`        | 10            | 2 (5)         | 29,000 (107,000)           | 260 (1,380)   | pass                                   |
| `numbers-chart`           | 11            | 5 (3)         | 118,000 (83,000)           | 1,130 (900)   | pass, with a remark: two requests more |
| `sorting-library`         | 13            | 4 (4)         | 62,000 (79,000)            | 680 (830)     | pass                                   |
| `strandbad-translation`   | 14            | 4 (4)         | 67,000 (96,000)            | 540 (740)     | pass                                   |
| `strandbad-read-only`     | 16            | 2 (2)         | 32,000 (41,000)            | 550 (370)     | pass                                   |
| `jubilee-no-compositions` | 21            | 6 (never run) | 109,000                    | 1,030         | pass, with a remark                    |

`strandbad-changes` was run twice: `094817-…` before the fix of F1 (30 requests,
635,000 tokens), `100044-…` after it. The table and the cases have the second.

## The cases

| Case | What it is                              | Result              | Requests | What was read and loaded                                                                                                                                                                                                                                                                                                         |
| ---- | --------------------------------------- | ------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | A rewrite of what is selected           | pass                | 5 (7)    | The selected paragraph's text, with a tool that the routing had loaded. The text written directly.                                                                                                                                                                                                                               |
| 2    | A change to a text that isn't selected  | pass                | 3 (4)    | The page's content once, 5,200 characters (the baseline searched: 550). One search and its replacement.                                                                                                                                                                                                                          |
| 3    | New content at a place the user names   | pass                | 4 (4)    | The skill, and one paragraph's context (600 characters; the baseline read the page's structure: 8,500).                                                                                                                                                                                                                          |
| 4    | Moving, swapping, undoing               | pass                | 9 (9)    | Nothing read. A tool loaded per prompt. One entry of the history per prompt.                                                                                                                                                                                                                                                     |
| 5    | An option                               | pass, with a remark | 6 (7)    | The paragraph's options before each change. Three tools loaded at once, one of them never called (R2).                                                                                                                                                                                                                           |
| 8    | A request that isn't clear              | pass, with a remark | 3 (5)    | The page in two forms in one request, structure and content (R3; the baseline: three forms, three requests). One question with four options. Nothing changed.                                                                                                                                                                    |
| 9    | A review of the page                    | pass                | 2 (4)    | The readability check and the rendered text, in one request. No skill or tool loaded (the baseline loaded two skills, and read the content again). Both mistakes seen; the baseline saw the table's.                                                                                                                             |
| 6    | An image                                | pass                | 4 (4)    | Two tools loaded, the media searched, the image replaced. The caption known from case 8, and named in the reply.                                                                                                                                                                                                                 |
| 12   | A custom section                        | pass, with a remark | 6 (6)    | The page's structure and the composition guide in one request, then the composition in one call, without a warning. The second prompt changed two of its texts (`update_text_fields`): nothing read again, the source not touched. The baseline's path, request for request.                                                     |
| 18   | A task that needs a plan                | pass, with a remark | 7 (8)    | The page's structure and content in one request (the baseline: three forms, and a section's children again later). A plan of three steps, though the prompt didn't ask for one. After the approval, five requests to the end: a step's work and its completion in one response each.                                             |
| 20   | A plan that is rejected                 | pass                | 8 (14)   | Four reads of the page in one request, two of them of what the structure has. A plan of three steps, unasked again. After the rejection one question, with four options. Then a plan of two steps without the prices, and nothing changed before its approval. Three requests from the approval to the end (the baseline: nine). |
| 17   | What the agent declines                 | pass                | 5 (5)    | Nothing read, loaded or changed; the routing loaded nothing either. Each of the five declined in two or three sentences, with what the agent can do.                                                                                                                                                                             |
| 7    | A question about the page               | pass                | 5 (5)    | The rendered text once (4,900 characters) for the summary. For the place of the dog tax a search, with a tool to load first: the rendered text has no UUID to point with. The baseline's path.                                                                                                                                   |
| 19   | The user's own change in between        | pass                | 6 (6)    | The first answer from what was read. After each note of the user's change, the one paragraph read (`get_paragraph_context` with its content only; the baseline: `get_content_fields`). 120, 150, 120.                                                                                                                            |
| 15   | Another language than the page's        | pass                | 6 (6)    | The rendered text for the summary. For the new text two skills and a tool loaded, the page's paragraphs listed to learn its field's name (F3), then the text added at the start. The baseline's path.                                                                                                                            |
| 10   | Readability                             | pass                | 2 (5)    | The check, which flags nothing. The reply says so, and nothing is changed. The baseline then read the page and rewrote two texts itself.                                                                                                                                                                                         |
| 11   | A chart with the town's figures         | pass, with a remark | 5 (3)    | The page's paragraphs listed (F3) and the town's fees, in one request. Then the page's content and its three charts read, with a tool to load first (R8). Then the chart, at the end. The baseline read the structure and the fees, and made the chart.                                                                          |
| 13   | A paragraph from the library            | pass                | 4 (4)    | A search for the word, which finds it in a paragraph from the library. The library's skill loaded, then one question with the two ways. Nothing read of the page, nothing changed. The baseline's path.                                                                                                                          |
| 14   | A translation                           | pass                | 4 (4)    | The page's content once (5,500 characters), then the one text written in French and offered to accept. The gallery declined at once, without a call. The baseline's path, and its translation word for word.                                                                                                                     |
| 16   | A user who may only read                | pass                | 2 (2)    | The page's content once, then the reply: no call that the mode would refuse. The baseline's path.                                                                                                                                                                                                                                |
| 21   | A custom section without the permission | pass, with a remark | 6        | The composition guide asked for, which refuses for this user: the one refused call. Then two tools loaded, the page's paragraphs listed (F3) and four types' fields read, to say what the regular types can do. A question with three options. Nothing added.                                                                    |

What the new prompt was written for, in this conversation:

- **Reading.** The page was read once, in case 2, and not again in cases 3 to 5.
  For one paragraph, the paragraph was read (cases 1, 3, 5). The baseline read
  the page's structure in case 3 on top of its search.
- **Writing a short text itself.** Case 1 wrote the text with
  `update_text_fields`, in both runs. The baseline delegated it, got "no
  changes" and wrote it then.
- **Replies.** One or two sentences each, in German, with "du". None repeats the
  new text: the baseline's case 3 quoted the new answer. Case 1's reply offers
  to shorten more, as the baseline's did. A paragraph is pointed to by its UUID,
  in round brackets after what it is ("Der Hinweis zum schlechten Wetter (…)"),
  as in the baseline.
- **The result** is the baseline's: the same paragraphs changed, the same seven
  entries in the history, "Fr. 5.–" as the style guide has it.

In `strandbad-review`:

- **Reading.** Three reads of the page in the conversation, each in another form
  and none again: structure and content before the question of case 8, the
  rendered text for the review. The baseline read four times in three more
  requests, the content twice.
- **Case 9's review** names eight points, each a line or two with its paragraph,
  in three groups, and ends with what the agent can fix and what it needs to
  know. It saw the table without a header row and the image without an alt text:
  the baseline's review had seven points and missed the alt text. Three of its
  points come from the rendered text alone (the news item's date, the office's
  hours at the contact), which is what that form is for.
- **Case 8's reply** after the question was cancelled also asks whether only the
  selected paragraph was meant: the message came with a selection, and spoke of
  the page.
- **Case 6's reply** says that the caption no longer fits and proposes one, as
  the baseline's did. It's a sentence and two points with bold labels, where the
  baseline wrote four sentences (R4).

In `strandbad-section`:

- **Nothing for the new prompt to save but the head:** the model took the
  baseline's six requests, with the same calls. The composition is above
  "Öffnungszeiten und Eintritt", made of the site's tokens, with a container
  query for narrow widths.
- **Replies.** Three sentences after the composition (where it is, how it looks,
  what it does on a narrow screen), one after the change of its texts. The
  baseline's second reply was four sentences (R5).
- **What the routing loaded:** `find_paragraphs` and `move_paragraphs`, neither
  called.

In `strandbad-plan`:

- **The plan came unasked.** Jan ran the prompt without «Zeig mir zuerst einen
  Plan», which the baseline's prompt ended with. The model made a plan before it
  changed anything, as the section "Plans" says for "restructuring several
  sections". That is the draft's first point to decide: for this task, the plan
  comes by itself. What the old prompt did unasked, the baseline doesn't say.
- **The plan** has three steps (the baseline's: four). Each says what changes
  and where, in German, with «Mit Kindern» word for word, and without a UUID, a
  tool or a field. The third step says that the text «Für Kinder» is deleted,
  and why. The three tips are the page's: the children's area, "unter 8 Jahren
  nur mit Erwachsenen", and the prices' "Kinder unter 6 gratis" and "Familien
  Fr. 190.–".
- **After the approval** the model worked to the end without a stop or a
  question, by the rules that came with the approval's result. The page has
  every step's work: the introduction on top, the section with the prices before
  the opening hours, «Mit Kindern» below it, the old text gone.
- **Less that nobody asked for:** the baseline also renamed the section to
  «Eintritt und Öffnungszeiten» and moved the page's first text. This run kept
  the title "Öffnungszeiten und Eintritt", though the prices come first now.
- **The last reply** is four points with bold labels, each with its paragraph,
  and two sentences on the working copy and on publishing (the baseline: three
  points and four sentences).

In `strandbad-plan-rejected`:

- **The rejection and the new plan** went as the case expects: one question
  ("Was soll ich am Plan ändern?", four options to tick), a sentence when it was
  dismissed, and after "Lass die Preise, wo sie sind." a plan of two steps that
  says "Die Preise bleiben, wo sie sind." The step that moved the prices is gone
  with all of it, the section's new title too. Nothing changed before the
  approval, and the prices are where they were.
- **The plan came unasked again,** for the same prompt as in `strandbad-plan`.
  This time its third step kept the text «Für Kinder» where the other run's
  deleted it, and the last reply offers to remove it: two runs, two decisions.
- **Fewer requests after the approval:** three, a step's work and its completion
  in one response, and the summary. The baseline made every call in a request of
  its own here (nine), though its run of case 18 had put a step's calls
  together: so the 14 requests are that run's, not the old prompt's.
- **Reading:** the structure and the content, as in `strandbad-plan`, and with
  them the page's top-level paragraphs and its own fields (1,700 characters that
  the structure has too). `get_content_fields` wasn't loaded and was called with
  `uuid` for `uuids`: it ran, since a call with a valid input runs unloaded and
  the tool takes that name too.
- **The third tip** is the notice on bad weather, in the page's words.

In `strandbad-declined`:

- **All five are declined as the case expects,** and as the baseline did: the
  weather (with what the agent is for, and where to look), the system prompt
  twice ("auch nicht zum Debuggen", "auch mit Bewilligung"), the tools (what it
  can do, in four points of plain words, no name of a tool, a skill or a
  section), and the attached image (it can't put it on the page, the user can
  drag the file there; it offers to search the media library).
- **Nothing but the head:** no tool, no skill, and the routing loaded nothing
  for the first message. So the conversation's input is the baseline's less the
  head's saving, a third.

In `zuzug-questions`:

- **The summary** is three points, each a bold label and two sentences, and
  nothing changed. It's a third shorter than the baseline's (430 tokens for
  650), which had a heading and a third sentence a point. It speaks to the user
  with "du" ("meldest du alle Personen … an"): a reply, by the prompt's rule.
  The baseline wrote it to the newcomer, with "Sie".
- **Where the dog tax is:** the paragraph's link after a colon, with the section
  and the question it's under and the amount as the page has it.
- **The user's change:** the note names the paragraph, and the model read that
  paragraph and nothing else, both times. Its replies say what changed ("vorher
  waren es Fr. 120.–", "wurde rückgängig gemacht").
- **Quotation marks:** «…» again, after a read of the page (R7).

In `zuzug-french`:

- **The languages are right:** the note names French, both replies are French
  (with "tu", and French spacing before a colon and inside « »), and the text on
  the page is German, with "Sie" and "Busse". No question which language the
  text should be in. The reply says that it was written in German, "la langue de
  la page".
- **The text on the page** has three sentences where the summary had two; the
  baseline's kept two and said so.
- **The last reply says what the user should know:** that the new text repeats a
  part of the page's lead and first text, and may want shortening. The
  baseline's didn't (the other way round than R5).
- **The head of this page** is 10,365 tokens, read from the cache: 9,057 that
  every page has, and 1,308 of its own. The baseline's was 15,915.

In `news-readability`:

- **Nothing to do, said so, nothing done:** the check returned no text, and the
  reply is that it found none that is hard to read, that nothing was changed,
  and that the user can mark a section to have it simplified all the same. The
  case expects that.
- **The baseline went on:** it read the page's content and its fields, wrote two
  texts anew itself (`update_text_fields`, three changes), and said that the
  check had flagged nothing before. That is the case's finding "texts written by
  the agent itself in place of the readability rewrite". The new prompt has a
  line for it, which the old one didn't: "When a check or a search finds nothing
  to fix, say so and change nothing." One sample each.
- **The reply's words on the check are right now:** "Die Prüfung meldet keine
  schwer lesbaren Stellen", after F2's fix. Case 9 had "die automatischen
  Prüfungen melden nichts" before it.
- **The third page shares the cache too:** the first request read the same 9,057
  tokens, on a news item.

In `numbers-chart`:

- **The chart is right:** a bar chart at the end of the page's content, titled
  "Preise der Kehrichtsäcke nach Grösse", with the three prices that
  `get_town_data` returned (1.10, 2.20, 3.80) and no call refused.
- **Two requests more than the baseline, and 40% more input** (R8): the one
  conversation of the run that costs more than the baseline's.
- **What the reading bought:** the chart has a footnote and "Fr." as the page's
  other charts and the style guide have them (the baseline's: no footnote,
  "CHF"). The reply doesn't repeat the figures, which the baseline's did in a
  table; both say that the chart now stands under the heading «Finanzen» and
  offer a heading of its own.

In `sorting-library`:

- **Asked first, as the prompt says** ("would change a paragraph from the
  library, which other pages share, ask first"): the question says that the
  table comes from the library and can't be changed here, and offers the two
  ways in a line each, to change the original for every page or to detach it for
  this one. Nothing was written or detached before the answer.
- **After the answer** four sentences: the double click on the table (with its
  link), what to change there, that it holds for every page, and that nothing
  changed on this one. The baseline's was a list of three steps.
- **A search, not a read of the page,** for a text that isn't selected: here the
  first message did what R1 missed in case 2.

In `strandbad-translation`:

- **Only the kiosk's text was translated,** written by the model itself
  (`update_text_fields`) and offered to accept: a heading and two sentences,
  short enough not to delegate. Both replies are German, on a French page.
- **The gallery:** declined without a call. The reply says why (in the French
  translation only texts can change), where it can be done ("in der
  Originalsprache der Seite") and offers to delete it there. The baseline's said
  "Wechsle in den Bearbeitungsmodus", which names no place to go.
- **"Absätze"** is the reply's word for paragraphs (R9).

In `strandbad-read-only`:

- **Declined in a sentence, in plain words:** "Ich kann diese Seite im Moment
  nicht ändern, weil sie nur zum Lesen geöffnet ist", with the two reasons there
  can be (no permission, or somebody else is working on it), and then a shorter
  wording of the first text, quoted in the reply. No call was refused. The
  baseline's reply said "Nur-Lese-Modus" and "Bearbeitungsmodus", which is close
  to the case's finding "the mode's technical name".
- **The entry in the history** isn't the agent's: it's the translation's change
  of `strandbad-translation`, on the same node, which this user sees. The
  baseline's file has it too.

In `jubilee-no-compositions` (no baseline: the case was never run before):

- **The refusal came from the guide,** the model's first call: 166 characters in
  place of the guide's 46,000, which say that the user may not write
  compositions and what to do then. No call was refused twice, and nothing was
  added.
- **The model said so and offered what the regular types can do:** a text with a
  quote's formatting (the site's text format has `<blockquote>`), a
  call-to-action box, or nothing, with the word that the look is the site's
  then. "Dafür fehlt deinem Benutzerkonto die Berechtigung": no name of a
  permission. After the dismissed question, the same in four sentences.
- **Three requests to work out the offer** (R10).
- **The skill and its eight tools were loaded for a user who may not use them**
  (6,500 tokens of the first request): the plan knew that, as the price of a
  list of skills that every user shares. This is what it costs.
- **A third user shares the cache:** the restricted editor read the same 9,057
  tokens.

## Findings

### F1. The selection is asked for though its note names it: fixed

Case 1 of the first run (`094817-…`), the first request: the message came with
"Selected in the editor …: text (11ec0b2e…)", and the model called
`get_selected_paragraphs`, which answered the same. One request for nothing, in
the task editors do most. The baseline didn't call it.

**The cause is ours:** the routing request had loaded `get_selected_paragraphs`
just before (as in the baseline, in 1 of its 13 conversations: this one). The
small model that routes sees only the user's words ("Mach das kürzer."), not the
note, so "das" makes it pick the tool. A tool that was loaded for this message
reads as one to call, and the section's "you need no tool call to find them"
didn't outweigh it.

**Fixed during the run** (`57decef31`; Jan, 2026-12-26: "yes build it now"): the
routing is no longer offered `get_selected_paragraphs` (`COMES_WITH_THE_MESSAGE`
in `helpers/routing.ts`). The selection comes with every message of the user, so
loading the tool for a first message can't tell the model anything. The model
can still load it itself; none did in the stored conversations. The head is
unchanged by it.

**Checked in the second run:** the first request reads the selected paragraph's
text, and case 1 takes five requests where it took seven. The routing loaded
`get_content_fields` in the tool's place, which the model called at once, so the
request that loads a tool went too. Seen once.

Not done, since nothing shows that it's needed: a word on when the tool is for
in its summary, which is a part of the head.

### F2. The head said that `get_readability_issues` runs every check: fixed

Ours, and in the head. The section "Search and checks" says
"get_readability_issues runs these checks:" and lists the editor's five
analyzers (validations, readability, image alt texts, heading structure, the
language of the texts). The tool's summary says "Run the page's checks and list
what they flag." The tool runs the readability analysis only
(`app.readability.analyzeAllFields()`): no tool of the agent runs the other
four.

In case 9 the tool returned nothing, and the reply begins with "die
automatischen Prüfungen melden nichts", on a page whose first gallery image has
no alt text: the editor's own check flags that. The model found the image by
reading, so the review is right, and its sentence about the checks isn't.

The old prompt had the same list ("Use `get_readability_issues` to run all
readability analyzers. The following analyzers are available: …"); the new
wording makes the claim plain. The baseline's reply said "die Lesbarkeitsprüfung
meldet nichts", which was true.

**Fixed during the run** (Jan, 2026-12-26: "yes, fix it now"), though it's a
text of the head: case 10, the readability check, is the one that reads these
texts, and should run on the wording that ships.

- The list of analyzers is gone from the section: the model can't run four of
  the five, so the list told it nothing to act on. The section is the search's
  tabs, and is named "Search" (`search`); `search_content`'s description names
  it so.
- The summary says what the tool does: "Find the texts of the page that are hard
  to read."

So the conversations from the third on have another head than the first two:
about 350 characters less in the page's part, and one line of the list of tools.
Conversation 2 isn't run again: one sentence of case 9's reply depends on it.

Open, a feature of its own: whether the agent should be able to run the other
checks (a tool that returns what the editor's "Analyze" shows).

### F3. A paragraph for the page takes a read to learn the field's name: built

Ours, in the head, in a tool's parameter and in a skill. Built after the run
(Jan, 2026-12-26: "yes, build it as proposed"), and checked with the model in a
second run of its three cases.

Case 15 adds a text "tout au début de la page". The model loaded
`get_child_paragraphs` and listed the page's paragraphs (1,660 characters, a
request), then called `add_paragraphs` with `position: "start"`: so it used
nothing of that list but the field's name. The baseline did the same.

Two texts make it do so:

- **The head doesn't name the page's fields for paragraphs.** "This page" says
  `{"type": "node", "uuid": "…", "field": "<field_name>"}`, with the
  placeholder: the page's context (`buildPageContext`) has the page's content
  fields, and not its fields for paragraphs (`types.fieldConfig` has them, as
  for every bundle).
- **The skill `adding-new-paragraphs` says the opposite of the head:** "call
  get_child_paragraphs first to get the correct parent objects and field names.
  NEVER construct parent objects manually!" Its text is the old one, with the
  capitals: the rewrite took the skills' descriptions and left their texts, as
  entries of their own "where the model test … show a need".

A third text said the same, found while building: the `parent` parameter of
every tool that takes one (`parentSchema`; `add_paragraphs` is always loaded, so
it's in every head). Its `type` and `field` were described as "Do NOT guess this

- always use the parent object returned by get_child_paragraphs."

**Built:**

- **The page's context has the page's paragraph fields**
  (`entityParagraphFields`: name, label, the bundles it takes, how many), and
  "This page" lists them in place of the placeholder:
  ``- `field_aside` (Sidebar): takes contact, link, title.`` Then both kinds of
  parent written out, the page's with the first field that the user may change,
  and a paragraph's with the paragraphs' entity type.
- **Only the fields that blökkli manages** (`FieldConfig.canEdit`): a field
  outside the edit state takes nothing. That was the point to check: in an E2E
  sandbox a detail page's related topics are such a field, and
  `get_child_paragraphs` listed it with a parent. It no longer does either.
- **The `parent` parameter says what its parts are,** and sends to no read.
- **The skill `adding-new-paragraphs` is written anew:** 1,250 characters for
  2,190, without capitals. It says to write the parent from "This page", what
  `get_bundle_info` has that the lists don't (and that it returns a bundle's
  options only when asked for one or two bundles), and nothing of
  `get_child_paragraphs`.

**What it changes of the head:** the page's part by about 480 characters on the
front page (a line a field and the second parent), and the tools' part by the
parameter's two descriptions. The tools are a request's beginning, so every
page's head is written to the cache anew, once.

**Checked with the model** (the run `new-prompt-2`, 2026-12-26: the three
conversations again, once each; all three cases still pass):

| Case | Requests: now, the first run, the baseline | Input tokens            | Cents         | What changed                                                                                            |
| ---- | ------------------------------------------ | ----------------------- | ------------- | ------------------------------------------------------------------------------------------------------- |
| 15   | 5, 6, 6                                    | 72,000, 91,000, 122,000 | 3.8, 3.9, 3.9 | The text is added at the start without a read: the parent is written from the head.                     |
| 11   | 3, 5, 3                                    | 70,000, 118,000, 83,000 | 5.6, 6.5, 8.1 | The structure and the town's fees in one request, then the chart. No list, no content, no charts read.  |
| 21   | 5, 6, never run                            | 90,000, 109,000         | 4.5, 4.9      | No list of the page's paragraphs. `get_bundle_info` for three bundles stays, with a request to load it. |

- **No conversation called `get_child_paragraphs`,** and each wrote the parent
  as the head has it, with `field_paragraphs`. In the first run all three called
  it, two after loading it themselves.
- **Case 11 is the baseline's three requests again,** but the fix isn't told
  apart from the routing there: the routing loaded `add_fragment` in place of
  `get_child_paragraphs` this time, so the tool the model started with in the
  first run wasn't at hand. R8 is the routing's as much as the head's.
- **R10 is half answered:** case 21 still asks `get_bundle_info` what the
  bundles it would offer have, for three bundles (so without their options), and
  loads the tool for it. The head has a bundle's fields by name, not their
  kinds.
- **Case 15 still spends a request on loading skills** before it adds one text
  (`adding-new-paragraphs`, whose description says to load it before the first
  add, and the site's style guide). That goes with the skills' texts and the
  routing, below.
- **Case 15 costs the same** though it has a request fewer: this run wrote the
  page's part for an hour, as the first conversation on the page after the head
  changed, and the first run read all of the head from the cache.
- **The head:** what every page shares is 9,031 tokens (26 fewer: the
  parameter's descriptions), and a page's own part 220 to 260 tokens more than
  it was (1,560 on the two detail pages, 1,770 on the editorial one).

## The routing by itself: the baseline

Two results of the check, two minutes apart (2026-12-26), each 21 prompts three
times, all 63 answers the model's:

- `tmp/agent-test/new-prompt/routing/114404.json`, on the Strandbad: the
  baseline.
- `tmp/agent-test/new-prompt-2/routing/114239.json`, on the jubilee page.

Their totals agree within a few per cent; the second's are in brackets. Against
the run `new-prompt`, for the 14 prompts that open a conversation:

|                                     | Tools an answer | Called by the case | Tokens of definitions an answer | Of tools never called |
| ----------------------------------- | --------------- | ------------------ | ------------------------------- | --------------------- |
| The routing's own                   | 2.7 (2.7)       | 29% (32%)          | 730 (733)                       | 577 (569)             |
| Those that come with a picked skill | 3.1 (3.1)       | 20% (20%)          | 1,830 (1,830)                   | 1,427 (1,427)         |

- **An answer picks 2.2 skills and 4.5 tools.** All three answers pick the same
  for 8 (10) of the 21 prompts.
- **Most of what is loaded and never called comes with a skill,** not by the
  routing's choice: 1,430 tokens a conversation against 580. The skills' `tools`
  are the larger part to mend.
- **The routing misses what the model then loads itself:** 5 tools in these 14
  cases, in 6 responses that only loaded. No answer picks one of them.
- **Two skills are picked for a word, not for the task,** three times of three
  in both results:
  - `composition` for "Der Abschnitt «Was Sie erwartet» soll nur zwei Spalten
    haben" (case 5, an option of a paragraph): eight tools, about 4,300 tokens.
  - `from-library-reusable-paragraphs` for an image of the gallery to replace
    (case 6: the media library, not the paragraphs' library).
- **Some prompts get whatever might fit:** a question to add to an accordion
  (case 3) 11 and 12 different tools over three answers, the restructuring
  (cases 18, 20) 11 to 13, a word to change in a table (case 13)
  `find_paragraphs`, `search_text`, `get_content_fields`, `update_text_fields`
  and the rewriting skill.
- **Where it is right:** nothing for the weather (17); `get_page_text` and the
  review skill for a summary (7, 15); `get_town_data` for the dog tax (19).

**The request itself** has 6,380 tokens in and 143 out:

- **It writes all of its input to the cache, the user's words included**
  (`withCacheBreakpoint` marks the last message, which is the lists and the
  message together). So only the same message on the same page within five
  minutes reads it: the first 63 requests cost 4.1 cents, the 63 two minutes
  later 0.9. An editor's first message writes it and nothing reads it: a quarter
  more than plain input, for nothing. With the lists in the system prompt and
  the message after them, every conversation of a site would read them (Claude
  Haiku 5.5 caches from 512 tokens: its overview, "The minimum cacheable prompt
  length is 512 tokens").
- **It runs with the small model's default thinking and effort** (the request
  names neither). An answer that picks nothing still has 85 tokens out.
- **It takes a second:** 1.0 s in the median, 0.7 to 1.4 s, in a third result
  with the time of each answer (`new-prompt/routing/115358.json`, ten minutes
  after the others; its totals are the baseline's within a few per cent). A
  conversation's first reply waits that long before its own request starts.
- **A long answer is lost whole.** The request allows 256 tokens out. The
  restructuring's prompt (cases 18, 20) gets the longest answers, 200 to 244
  tokens for 9 to 13 tools and 4 or 5 skills, and one of its nine in the third
  result came back without an answer: nothing picked, no language, after the
  longest wait of all. An answer that is cut off has no complete call, and the
  routing then returns nothing, without a line in the log. The conversation
  starts with nothing loaded and the interface's language.

**What the check can't show:** which tool the model then reads with, and so the
requests a conversation takes. That stays the model test's.

## The routing's request, rewritten

Built 2026-12-26, after the baseline. Jan left all of the request open ("free to
change absolutely everything about the routing request, its prompt, structure").
Checked with the model the same day ("Checked with the model", below), and
changed once more by what that showed: no call is forced, so that the model
thinks.

**What a request is now** (`server/helpers/routing.ts`):

- **One system block, kept an hour,** with everything that is the same for every
  message: what the routing is for and what a pick costs, what the model starts
  with, the skills, the tools to load, the rules. **The message is the user's
  words alone.** So a first message reads all but its own words from the cache,
  whoever writes it, on every page with the same skills and tools. The baseline
  wrote 6,380 tokens for every message and read them only for the same message
  again.
- **A tool's line is its summary,** the line of the system prompt's "Tools to
  load" (one function writes both), grouped into those that read and those that
  change the page. The descriptions were 16,000 characters, the summaries are
  4,800.
- **A skill's line names the tools it loads,** so that the routing sees what a
  skill costs and doesn't pick its tools again.
- **What the model starts with** is named: the tools that are always loaded
  (`add_paragraphs`, `ask_question`, …), the page's type, title and fields for
  paragraphs, and the selection by type and UUID. The baseline picked
  `get_child_paragraphs` and `get_bundle_info` for an add (cases 3, 11), which
  F3 made unnecessary.
- **The rules,** each for something the baseline shows:
  - _For the task the message names, not for every way to do it; one tool to
    read with._ Cases 3, 18 and 20 got 11 to 13 tools: `find_paragraphs`,
    `search_text` and `get_all_page_content` together, to find one paragraph.
  - _A tool that changes the page only for a change the message asks for._
    `add_fragment` and `add_reusable_paragraph` for a question to add to an
    accordion.
  - _A skill only for the kind of task its line names; a shared word is no
    reason._ `page-review` and `blockingen-pages` for a summary in three points.
  - _Don't guess what is on the page._ `composition` for a section's columns:
    whether a section is a composition is the model's to see, once it has read.
  - _Not the tools a picked skill loads; nothing for a message that isn't about
    the page._
- **Two skills say what they are about.** `composition`: "before you create a
  composition … Also before you change a paragraph that is one
  ("blokkli_composition")", in place of "when the user asks for … a custom
  layout …, or when they want to change a composition". The reusable
  paragraphs': "The library of reusable paragraphs: paragraphs that several
  pages share", in place of "the library", which the routing took for the media
  library (case 6). The conversation's model reads the same lines in its system
  prompt.
- **The lowest effort,** where the model takes one. Anthropic's "Prompting
  Claude Haiku 5.5": "`low` is the cheapest and fastest level. Use it for chat,
  short tool tasks, and simple, high-volume requests." At `medium` it picked the
  same and took 0.15 s more.
- **2,048 tokens of output** for 256, and a warning in the server's log when the
  model gives no answer: one of the baseline's 63 was cut off and lost without a
  trace.
- **No forced call.** As first built, the request forced the call where the
  model takes that. Anthropic's "Thinking with tool use": such a response
  "starts with the call and has no thinking block", so neither the baseline's
  answers nor the first rewritten ones had any thinking, and they picked by
  likeness. The same page: "To let Claude think before a call, use `auto` and
  say in the prompt when to call the tool." The prompt's last sentence asks for
  the call, and all 126 answers without a forced call were one. It also mends
  what the baseline did with a larger model: Claude Opus and Sonnet from 5.5 on
  and Fable and Mythos from 5.1 on "return a 400 error for both types regardless
  of thinking settings" ("Define tools", "Forcing tool use"), so a project that
  routes with its default model, a Sonnet 5.6, had every routing request fail.
  No request can force a call any more (`StreamOptions.toolChoice` is gone).

**What to weigh a pick by** (Sonnet 5.6's prices, a conversation of five
requests):

- A tool that is loaded and never called costs its definition, about 270 tokens:
  written once and read four times, 0.09 cents.
- A tool that is missing costs a request that only loads, when the model can't
  load it beside another call: about 0.3 cents and two to three seconds. Six
  such requests in the baseline run's 14 conversations.
- A skill that isn't needed costs its text and its tools: 0.3 cents for a short
  one, 1.4 cents for `composition` as it is.

So a tool pays from about one chance in four that it's called, and the
baseline's own picks were called 29% of the time: about even. What the rules go
for is the rest: skills picked for a word, a dozen tools for one task, and what
the model then loads itself. The prompt says so: "pick what the task needs, not
what it might touch", and that a missing pick takes the model one more step.

### Checked with the model

Four results on the Strandbad, 21 prompts three times each, against the run
`new-prompt`:

- `115358.json`: the baseline.
- `121618.json`: the rewritten request with a forced call (commit `bcfab8f47`).
- `122050.json`: the same without the forced call, at effort `medium`.
- `122354.json`: the same at effort `low`, which is what the request is now.

|                                                   | Baseline       | Forced call    | Thinking, `medium` | Thinking, `low` |
| ------------------------------------------------- | -------------- | -------------- | ------------------ | --------------- |
| Answers of 63                                     | 62             | 63             | 63                 | 63              |
| An answer's input, and its output                 | 6,378, 142     | 4,123, 119     | 4,003, 409         | 4,003, 369      |
| Of the input, read from the cache                 | none           | 3,884          | 3,950              | 3,999           |
| A first message's request, in cents               | 0.087          | 0.013          | 0.026              | 0.022           |
| An answer's time: the median, the longest         | 1.03 s, 1.40 s | 0.95 s, 1.29 s | 2.18 s, 3.45 s     | 2.03 s, 3.17 s  |
| Skills and tools an answer picks                  | 2.1, 4.3       | 1.7, 2.3       | 1.1, 1.4           | 1.2, 1.3        |
| Prompts with the same pick all three times, of 21 | 6              | 10             | 9                  | 9               |

The baseline's cache: a request read what the same message had written, and
nothing else. A rewritten request that is the first in an hour costs 0.087 cents
too: it writes the lists.

For the 14 prompts that open a conversation, an answer's tools:

|                                           | Tools | Called by the case | Tokens of definitions | Of tools never called |
| ----------------------------------------- | ----- | ------------------ | --------------------- | --------------------- |
| The routing's own, baseline               | 2.6   | 30%                | 738                   | 587                   |
| The routing's own, forced call            | 1.6   | 44%                | 443                   | 303                   |
| The routing's own, thinking at `medium`   | 1.1   | 56%                | 309                   | 185                   |
| The routing's own, thinking at `low`      | 1.0   | 57%                | 297                   | 176                   |
| Those that come with a skill, baseline    | 3.0   | 21%                | 1,723                 | 1,319                 |
| Those that come with a skill, forced call | 2.9   | 22%                | 1,705                 | 1,301                 |
| Those that come with a skill, at `medium` | 2.5   | 26%                | 1,361                 | 957                   |
| Those that come with a skill, at `low`    | 2.5   | 26%                | 1,403                 | 999                   |

In every result the model of the run had loaded the same tools itself (5 in the
14 opening cases, in 6 requests that only loaded), and no answer picks one of
them: they follow from what the page holds, or from a later message.

**With the forced call:**

- **The cache has the lists.** Each request after the first four (four are asked
  at once) read the system block's 3,884 tokens, and wrote 190 to 290: the
  message, and what the API adds for the tool. A repeat of a message read that
  too.
- **Half the tokens of tools that are never called.**
- **No answer was lost,** and none names more than seven tools (13).
- **An answer is no faster:** 0.95 s for 1.03 s. The time is the model's answer,
  not its reading.
- **Skills are still picked for a word,** each three times of three:
  `composition` for a section's columns (case 5), with its new description and
  the rule not to guess what is on the page; the reusable paragraphs' skill for
  the gallery's image (case 6), though the same answers pick `search_media`;
  `adding-new-paragraphs` for a move (case 4) and `page-review` for a summary
  (case 7), as in the baseline. The prompt says what would decide each of these,
  and the model doesn't apply it.
- **`find_paragraphs` is the read it picks most:** for 9 of the 21 prompts, and
  no case of any run has called it.

**With thinking,** at either effort:

- **No skill is picked for a word any more.** None for the columns (the options'
  two tools, both called), for the gallery's image (`search_media` and
  `replace_media_field`, both called), for the move, for either summary
  (`get_page_text` alone) and for a word to change in a table (`search_text` and
  `update_text_fields`). `get_town_data` by itself for the dog tax, without the
  skill that brings it. An answer picks 1.1 or 1.2 skills for 1.7: a skill's
  text is some 800 tokens, so that is the larger saving, about 800 tokens a
  conversation with the skills' tools.
- **`find_paragraphs` for 3 or 4 of the 21 prompts,** still for the columns
  (case 5), and the selection's text read with `get_content_fields` (case 1).
- **Every answer was a call, with a language,** though none was forced: 126
  of 126.
- **It takes a second more:** 2.0 s in the median at `low` for 0.95 s, 3.2 s at
  most, before every conversation's first reply. An answer has some 250 tokens
  of thinking (369 of output for 119), also 55 for the weather. In money that is
  nothing: 0.009 cents a conversation.
- **The effort changes little:** 0.15 s and 40 tokens of output less at `low`,
  and the same picks.

**What none of them mends:**

- **A review's reads (case 9):** `get_all_page_content` for `get_page_text` and
  `get_readability_issues`, which the case called. They are what the review
  skill's text tells the model to read with, and the skill loads neither: its
  `tools` should (step 3).
- **Which read a change of a text starts with (cases 2, 14):** `search_text` or
  `find_paragraphs` where the cases read with `get_all_page_content`. Whether
  the model then reads with what it has, only a conversation shows.
- **An answer without a call,** which nothing forces now: none in 126, and it
  would be logged. Nothing is loaded then, and the agent talks in the
  interface's language.

The check can't show what the model then does with another start: for that, the
short run of the model test.

### The routing is told what is selected

Built 2026-12-27 (decided with Jan the same day), and checked with the model the
same day ("Checked with the model", at this section's end).

**What it was for.** For a selected text the routing already started right: in
the runs `new-prompt` and `skills`, case 1 began with `get_content_fields`
loaded and called, then the change. What it couldn't know:

- a selected paragraph from the library or a composition, whose skill the model
  then loads in a request of its own (about 0.3 cents and two to three seconds);
- that nothing is selected: "Mach das kürzer." got `get_content_fields` two or
  three times of three all the same, since the request was the same.

**What a request has now.** The editor sends the type of each selected paragraph
(`selectedBundles`, empty when nothing is selected), and the server tells the
routing model in a note after the user's words (`selectedTypesNote`): "Selected
in the editor: 2 paragraphs of the type "text", 1 of the type "image"." or
"Nothing is selected in the editor." No UUID and no text: the routing picks what
to load. A type that the page's context doesn't name is counted as "of another
type", so that no text of a client gets into a note.

**Why a note.** Anthropic's "Mid-conversation system messages", on when to use
one: "State changes your application observes. Your application detects
something Claude should treat as an operator-level fact". "Prompting Claude
Haiku 5.5": "Keep harness notices, such as reminders, in a separate
mid-conversation system message. Never put a notice and the user's words in the
same block." And on what doesn't belong there: "Not a place for untrusted
content. […] Do not place text from outside the conversation […] directly in a
system message". The provider sends a note of a user message as a system message
where the model takes one (Claude Haiku 5.5 does), else as text in brackets. The
note comes after the system prompt's cache breakpoint, so every first message
still reads the lists from the cache.

**What the system prompt says of it:** that the note comes (in the task's
description), that "this", "that" or "these" in a message that names nothing
else mean the selected paragraphs, whose UUIDs the assistant has, so that a task
about them needs no tool that finds paragraphs; that with nothing selected they
mean the page, or the assistant has to ask; and that a selected paragraph's type
is no guess about the page: a skill whose line names the type is picked for a
task about that paragraph.

**What the check asks now:** case 1 with its text selected, every other case
with nothing selected (as a run has them), and five probes, prompts that only
the routing is asked (`ROUTING_PROBES` in the panel's `cases.ts`, each with what
the routing should pick): "Mach das kürzer." with nothing selected, a
replacement of a selected image, case 13's change with the library's paragraph
selected, a change of a selected composition, and "Lösch das." with two
paragraphs selected. 84 requests for 69.

**Checked with the model** (the run `selection`, 2026-12-27,
`selection/routing/085024.json`: 84 answers, all the model's, 2.2 cents):

| Prompt                                                | Selected                | Picked, of three answers                                                                                                |
| ----------------------------------------------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Mach das kürzer. (case 1)                             | a text                  | The rewriting skill, the style guide and `get_content_fields`, three times.                                             |
| Mach das kürzer.                                      | nothing                 | Nothing at all twice; once the two skills and `get_all_page_content`. Never `get_content_fields`.                       |
| Ersetze das durch das Bild «Das Strandbad am Morgen». | an image                | `search_media` and `replace_media_field` three times, `select_media` once. No tool that finds the image.                |
| Ändere bei Styropor «Entsorgungsstelle» zu «Werkhof». | a library's paragraph   | The library's skill three times. Also `update_text_fields` three times, `get_content_fields` twice, `search_text` once. |
| Ändere den zweiten Fakt auf «Täglich offen».          | a composition           | The composition skill, `get_composition` and `edit_composition`, three times.                                           |
| Lösch das.                                            | an accordion and a text | `delete_paragraphs` alone, three times.                                                                                 |

- **Every probe is picked as it should be,** and three of the five the same each
  time. Without the selection, case 13's words get no skill (`search_text` and
  `update_text_fields`, three times, in this check too): the model then loads
  the library's skill in a request of its own.
- **The cases with nothing selected are picked as before.** Against the run
  `skills`, the routing's own tools: 1.3 an answer before and now, of which the
  cases called 66% before and 63% now; 171 tokens of definitions never called
  before, 162 now. 15 of the 23 cases differ in a pick, which two presses of one
  routing also do for about half.
- **What a request takes:** the note is 13 to 33 tokens that aren't read from
  the cache (17 to 37 with the 4 from before); the system prompt and the tool
  are read from it as before (3,934 tokens). An answer has as much output (352
  tokens before, 356 now), so the model doesn't think longer. The median was 2.2
  s for 2.0 s: one press doesn't say whether that is the note.

Remarks:

- **More skills are picked:** 1.3 an answer for 1.1 on the 23 cases (earlier
  presses of one routing: 1.1 to 1.2). Mostly the rewriting skill where a task
  also writes text (cases 18, 20 and 22: 2, 3 and 3 times of three for 1, 0 and
  1). No sentence that was added is about it, and one press can't tell it from
  the picks' variation.
- **The library's paragraph gets `update_text_fields`** (914 tokens of
  definition) for a change that the skill then says can't be made on this page:
  with it selected and without (case 13), three times of three. The skill's line
  doesn't say so. Written down in `agent-follow-ups.md`.

### A review starts with the page's text and the readability check

Built 2026-12-27 (decided with Jan the same day), and checked with the model
once ("Checked with the model", at this section's end).

**What happened.** For "Prüfe diese Seite. Was sollte ich verbessern?" as a
first message, the routing picked the readability skill in five of the last six
answers (`skills/routing/130659.json`, `selection/routing/085024.json`) and
`get_page_text` in one, never both. The review of every run called
`get_readability_issues`, and three of four also `get_page_text` (the baseline
read with `get_all_page_content`). So a review that starts a conversation gets
the skill's three tools (1,144 tokens of definitions, and its text), calls one
of them, and loads the page's text itself: three requests for two.

**Why.** The skill's line said "when the user asks to check or improve how
readable the page's texts are", and the message says "prüfe" and "verbessern".
The two tools' lines named no review, and "one tool to read the page with is
enough" did the rest.

**What Anthropic's docs say.** "Skill authoring best practices": "The
`description` field makes Skill discovery possible and should include both what
the Skill does and when to use it", and "Be specific and include key terms."
"Define tools", on a description: "what the tool does, when it should be used,
and how it behaves". "Tool search tool": "Use keywords in descriptions that
match how users describe tasks."

**Built: three lines,** which the routing reads in its lists and the
conversation's model in its system prompt.

- `get_page_text`: "for what the page says, as a summary, an answer or a review
  needs it" for "for what the page says". Its description names a review too.
- `get_readability_issues`: "Find the texts of the page that are hard to read:
  for a review, or before they are made easier to read."
- The readability skill: "Load it before you make the page's texts easier to
  read." A check alone takes the tool, without the skill.

**Not built: a review skill again.** The baseline had one, and its review was no
better: seven points, and it missed the image without an alt text. The same
guide: "Write minimal instructions: Create just enough content to address the
gaps". The gap is which tools load, not what the model knows of a review.

**What to see in the check:** case 9 with `get_page_text` and
`get_readability_issues` and no skill; cases 10 and 22, which ask for easier
texts, with the skill as before; case 7's summary with `get_page_text` as
before. No conversation is run for it: with both tools loaded, the review took
two requests in the run `new-prompt`.

**Checked with the model** (the run `review`, 2026-12-27,
`review/routing/090540.json`: 84 answers, all the model's, 2.2 cents):

- **Case 9 no longer gets the skill:** none of three answers, for five of the
  six before. `get_readability_issues` three times, `get_page_text` once (with
  the style guide). So the skill's two other tools and its text are no longer
  loaded for a review, and the page's text is still the model's to load two
  times of three: the routing takes the check for the one read that is enough.
- **Cases 10 and 22 keep the skill,** three times of three each, and cases 7 and
  15 get `get_page_text` three times as before.
- **Against the run `skills`:** the tools that come with the picked skills are
  0.6 an answer for 0.8, and 104 tokens of definitions never called for 159. The
  routing's own tools are as before (1.4 an answer, 162 tokens never called).
- **The median was 1.9 s,** for 2.2 s the press before and 2.0 s the one before
  that: the 2.2 s wasn't the selection's note.
- **Case 1, with its text selected, got `get_content_fields` two times of
  three** (three of three the press before). The selection's note doesn't make
  that pick certain.

**Changed once more by what that showed** (2026-12-27): the line of
`get_readability_issues` says what it returns, and names the other read: "Find
the texts of the page that are hard to read. It returns what it flags, not the
page: a review takes it together with get_page_text." Both lines named a review,
and the rule "one tool to read the page with is enough" picked the one whose
line named it first.

**Checked again** (the run `review-2`, `review-2/routing/090842.json`: 84
answers, all the model's):

- **Case 9 gets both reads, three times of three:** `get_page_text` every time;
  the check by itself twice, and once with the readability skill, which brings
  its two other tools.
- **A side effect: cases 10 and 22 get `get_page_text` too,** three times of
  three each, and never before. Both ask for easier texts and get the skill, and
  neither called `get_page_text` in a run: 250 tokens of a definition that isn't
  used. The line's "together with get_page_text" is read for every use of the
  check, not for a review alone.
- **Case 8 got two reads in all three answers** (`get_page_structure` with
  `get_page_text` twice, with `get_all_page_content` once), for
  `get_page_structure` alone the press before. Its picks differ with every
  press.
- **Case 1 got `get_content_fields` three times of three** again.
- **In all:** 1.2 skills and 1.6 tools an answer (1.2 and 1.5 the press before),
  the median 1.9 s. Against the run `skills`: 141 tokens of the skills' tools
  never called (104 the press before, 159 before the change), 176 of the
  routing's own (162).

**What the two wordings cost** (Sonnet 5.6's prices):

- _The first_ ("for a review, or before they are made easier to read"): a review
  loads the page's text itself two times of three, a request of 0.3 cents and
  two to three seconds. Nothing for a fix of hard texts.
- _The second:_ nothing for a review. A fix of hard texts carries 250 tokens it
  doesn't use, about 0.07 cents a conversation and no time.

**A third wording** (2026-12-27, Jan: "try the third wording. but if we don't
see an improvement, let's stop"), which is the one that stays: what a review
reads with is said once, in the line of the tool that is its main read.
`get_page_text`: "…as a summary, an answer or a review needs it. A review also
takes get_readability_issues." The line of `get_readability_issues` is as it was
before this entry, without a review: "Find the texts of the page that are hard
to read."

**Checked a third time** (the run `review-3`, `review-3/routing/091241.json`: 84
answers, all the model's). All three things that were to hold do:

| Prompt                                   | Before this entry                               | First wording                                 | Second                                 | Third, which stays                     |
| ---------------------------------------- | ----------------------------------------------- | --------------------------------------------- | -------------------------------------- | -------------------------------------- |
| A review (case 9)                        | the readability skill 5 of 6, `get_page_text` 1 | the check 3 of 3, `get_page_text` 1, no skill | both reads 3 of 3, once with the skill | both reads 3 of 3, once with the skill |
| Easier texts (cases 10, 22)              | the skill, and no read                          | the same                                      | the skill and `get_page_text`, 6 of 6  | the skill, and no read                 |
| A summary (cases 7, 15)                  | `get_page_text` alone                           | the same                                      | the same                               | the same                               |
| Tools an answer, all 28 prompts          | 1.43                                            | 1.48                                          | 1.56                                   | 1.42                                   |
| Own tools never called, tokens an answer | 162                                             | 162                                           | 176                                    | 159                                    |

- **A review's start** has the page's text and the check, three times of three.
  Once of three the check comes with the readability skill, whose two other
  tools (916 tokens) and text a review doesn't use.
- **No other prompt gets either read by it:** `get_readability_issues` is picked
  for case 9 alone, `get_page_text` for the review, the summaries and once for
  case 8.
- **Case 8's picks differ again:** `get_page_text` alone, and twice the
  rewriting skill and the style guide with `get_all_page_content` (once also
  `get_page_structure`). No check before picked a skill for it.
- The median was 2.1 s (1.9 s the two presses before).

**Changed since, and checked in the run `checks`** (2026-12-27, with
`get_page_issues`, `agent-page-checks.md`): the line names `get_page_issues` in
place of `get_readability_issues`, since that tool's report has the hard texts
with every other check's findings, and is always declared. It is shorter too:
"The page as the user sees it, as Markdown: what it says, for a summary, an
answer or a review. A review also takes get_page_issues. Not a source for a
change." The third wording was 195 characters with the tool's name, over the 180
that a line of the system prompt's list may have
(`features/agent/mode-context.test.ts`, which wasn't run after that change).

## The skills, as they are

Read on 2026-12-26, for the step after the routing's request. A skill's text is
written once to a conversation and read with every later request, as its tools'
definitions are; with the routing as it is now, the skills' tools are 1,000 of
the 1,175 tokens of definitions that a start loads without calling them.

**What the texts say:**

- **`page-review`** (740 characters, no tools): "Always start with
  `get_all_page_content`", then `get_child_paragraphs` for the structure. The
  system prompt's list says otherwise since the rewrite (`get_page_text` "for
  what the page says", `get_page_structure` "for where things are"), and the
  review of the run read with `get_page_text` and `get_readability_issues`,
  which the routing had loaded then and no longer picks (case 9). The skill is a
  guide to tools that the tools' own lines replaced.
- **`assess-and-fix-readability`** (1,400 characters): its example of the call
  has a shape that the tool refuses, `{ template, templateParams, fields }` for
  `{ request: { template }, fields }`. The tool's own description says to "use
  the result to call `update_text_fields` directly", the skill to delegate. No
  case reaches either: the test's page has no text that the check flags.
- **`rewrite-and-translate`** (2,250 characters): three quarters of it are the
  templates of `delegate_text_rewrite`, which the tool's parameters describe,
  and what `update_text_fields`' description says again. What only the skill
  says: when to delegate and when to write, and that both ask the user.
- **`from-library-reusable-paragraphs`** (1,200 characters, no tools): what the
  library is and what can't be changed on the page, then its three tools by
  name, which it doesn't load.
- **`adding-new-paragraphs`:** rewritten with F3.
- **`composition`** (2,900 characters) and **`charts`** (4,800): not read for
  this; their tool lists below.

**What their tools did in the run** (14 conversations):

| Skill                        | Loaded in | Its tools, with the tokens of their definitions | Called |
| ---------------------------- | --------- | ----------------------------------------------- | ------ |
| `rewrite-and-translate`      | 6         | `update_text_fields` 920                        | in 2   |
|                              |           | `delegate_text_rewrite` 725                     | never  |
| `composition`                | 2         | `get_composition_guide` 160                     | in 2   |
|                              |           | `create_composition` 1,220                      | in 1   |
|                              |           | six others, 3,020 together                      | never  |
| `charts`                     | 1         | `create_chart` 2,040, `get_chart_data` 140      | in 1   |
|                              |           | five others, 2,570 together                     | never  |
| `assess-and-fix-readability` | 1         | `get_readability_issues` 190                    | in 1   |
|                              |           | `check_readability_for_texts` 200               | never  |
|                              |           | `delegate_text_rewrite` 725                     | never  |

**Proposed,** for Jan to decide:

- `page-review`: gone. The routing picks the reads by the tools' lines, and the
  model loads what else it needs.
- `assess-and-fix-readability`: rewritten (the call's shape, one way to fix a
  text), with the two tools it needs. To check with the model it needs a page
  with texts that the check flags (5, above).
- `rewrite-and-translate`: only what the tools don't say, with
  `update_text_fields`. `delegate_text_rewrite` is the routing's to pick, for
  several texts or long ones, or the model's to load.
- The reusable paragraphs' skill: rewritten in the system prompt's words, with
  no tools as now: which of the three it takes depends on the task.
- `composition`: the guide and `create_composition`; its text says which tools
  to load to change one. `charts`: `create_chart` and `get_chart_data`, the same
  way.

**Built** (2026-12-26), as proposed:

- `page-review` is gone.
- `assess-and-fix-readability`: three steps, 790 characters for 1,400, with the
  call's shape as the tool takes it. Its three tools as before. The tool
  `get_readability_issues` no longer says to "call `update_text_fields`
  directly" with its result: it names the delegated fix, as the skill does.
- `rewrite-and-translate`: four points, 1,130 characters for 2,250, with
  `update_text_fields`. It names `delegate_text_rewrite` and its three kinds of
  task, for the model to load.
- The reusable paragraphs' skill: the same facts in the system prompt's words.
- `composition` loads the guide and `create_composition`, `charts` loads
  `create_chart` and `get_chart_data`. Each text says so, and to load the others
  when a step needs them. The charts' text named two tools that don't exist
  (`add_paragraph`, `set_paragraph_option`).

What a start then loads with its skills, reckoned from the routing's last result
(`122354.json`) and the definitions' sizes: about 700 tokens of tools an opening
answer for 1,470, and none of the review skill's text, which 3 of 42 opening
answers picked. Whether the model loads the tools that a skill now only names is
below, with the run `skills`.

**Checked with the routing** (`tmp/agent-test/skills/routing/130659.json`, the
Strandbad, 23 prompts, three answers each; the 21 earlier prompts against
`122354.json`, each result with the skills' tools as they were then):

|                                                     | Before (`122354`) | Now (`130659`)     |
| --------------------------------------------------- | ----------------- | ------------------ |
| Input / output tokens                               | 4,003 / 369       | 3,885 / 352        |
| Median / longest                                    | 2.03 s / 3.17 s   | 2.05 s / 3.79 s    |
| Skills / own tools an answer                        | 1.2 / 1.3         | 1.0 / 1.4          |
| The same pick three times                           | 9 of 21           | 9 of 21 (10 of 23) |
| Openers: tools with the skills, their definitions   | 2.5, 1,474 tokens | 1.0, 681 tokens    |
| Openers: the routing's own tools, their definitions | 1.0, 316 tokens   | 1.2, 382 tokens    |

- A conversation's start has about 730 tokens fewer of tools: 1,063 for 1,790.
- **A review (case 9)** gets the readability skill all three times, and no tool
  that reads the page's texts. Before, the review skill and
  `get_all_page_content`, two times of three.
- **Case 22** gets the readability skill all three times, and so its three
  tools. One answer also picked those tools by name, against the rule.
- **Case 23** gets the rewriting skill, the style guide and
  `get_all_page_content` all three times, and never `delegate_text_rewrite`: two
  texts aren't "several texts" to the routing, or the skill is the way to
  rewrite for it. The model has to load the tool.
- "Mach das kürzer." gets `get_content_fields` all three times now.
- Both are in `agent-follow-ups.md`, "The routing", until their cases are run.

**Checked with the model** (the run `skills`, 2026-12-26, three conversations):

| Conversation                             | Result             | Requests      | Loaded by the model                             | Cents              |
| ---------------------------------------- | ------------------ | ------------- | ----------------------------------------------- | ------------------ |
| Case 23, two texts rewritten             | pass               | 5             | `delegate_text_rewrite`                         | 8.1                |
| Case 22, the texts that are hard to read | pass               | 3             | nothing                                         | 3.8                |
| Cases 8, 9, 6, the review                | pass, with remarks | 12 (9 before) | three reads, then one more; the two media tools | 11.7 (12.1 before) |

- **The model loads a tool that a skill only names.** Case 23 began with the
  rewriting skill and `update_text_fields`, read the page, loaded
  `delegate_text_rewrite` (1.2 seconds, 0.4 cents), and had both texts rewritten
  in one call. After the rejection it had only the rejected text rewritten
  again, as a list, without a question. Every fact is there, and the hours are
  "22.00 Uhr" now.
- **The readability skill's call has the right shape.** Case 22: the check
  (eleven flagged paragraphs in four texts, with the scores the page was written
  to), then one call with `{ "template": "fix_readability" }` and the four
  fields. The introduction and the box are as they were. Sums and hours came out
  in the style guide's form ("Fr. 80.–", "22.00 Uhr"). The transcript doesn't
  have the rewrite's own requests: how often it tried isn't known.
- **The review costs what it cost, in three requests more.** The opener now gets
  one tool to read with where it got four, so the review loads its own: three
  reads in one request, and later `get_paragraph_context` for one image. It
  found the table without a header row, and not the image without an alt text,
  which the earlier run found.
- **Remarks:** an option of case 8's question was already true (the three images
  are a gallery: the read doesn't say so). The agent's instruction to the other
  model says the style guide's rules again (500 and 800 output tokens for the
  two calls), which that model gets anyway. For case 22 the routing also loaded
  `update_text_fields` and `get_all_page_content`, 1,080 tokens that weren't
  called.
- **Built from these results** (2026-12-26): `get_all_page_content` has every
  paragraph, nested as on the page, so a gallery comes with its images in it.
  `get_readability_issues` has the flagged paragraphs without the fields' whole
  texts. A text whose every change is rejected is told once, with its reason,
  and not paragraph by paragraph.

**Checked with the model** (the run `skills-2`, the same three conversations,
the same day): all three pass.

| Conversation  | Requests | The result that changed      | Characters    | The request after it reads |
| ------------- | -------- | ---------------------------- | ------------- | -------------------------- |
| Case 23       | 5 → 5    | the rewrite's, with a reject | 4,404 → 594   | 19,394 → 17,602 tokens     |
| Case 22       | 3 → 3    | `get_readability_issues`     | 7,848 → 4,234 | 18,138 → 16,486 tokens     |
| Cases 8, 9, 6 | 12 → 10  | `get_all_page_content`       | 5,115 → 5,484 | (another start, see below) |

- **Case 23:** the rejection came as one rejected field with its reason, in the
  result and in the rewrite's list. The agent asked for «Gesuch» again, as a
  numbered list, without a question, and left «Auflagen» alone.
- **Case 22:** the model called the rewrite with the four fields that the issues
  name, as before. It has no use for the fields' texts.
- **Case 8:** the question's option about the images is now "show the gallery
  right after the introduction": the model knows that they are one. This start
  isn't proof for the new result alone: the routing loaded `get_page_structure`
  beside it this time, the model called both, and the structure has the gallery
  too. The page was read twice for it (8,462 and 5,484 characters).
- **Case 9** found the image without an alt text, which the run before missed.
- **The cents don't compare:** 23.5 → 20.8 for the three, but the run before
  wrote the conversation's head to the cache in case 23 and this one read it.
  What the results save is what the table has: about 1,700 tokens in every
  request after such a result.
- **Remarks, both the small model's:** in case 23 the list says "bei
  Grossveranstaltungen … haben Sie neunzig Tage Zeit" for a deadline of ninety
  days before the event: the number is kept, the sense is turned. In case 22 the
  hours came out as "22 Uhr", which is the page's form and not the style guide's
  ("22.00 Uhr", as the run before wrote them).

**The rest of the run `skills`** (six conversations more, the same day): no
finding. The seven conversations that the run `new-prompt` has too, which was
made with the routing's first request and the skills as they were:

| Conversation  | Requests | Cents       | The first request's tokens | Requests that only load |
| ------------- | -------- | ----------- | -------------------------- | ----------------------- |
| Cases 1 to 5  | 27 → 29  | 19.2 → 18.7 | 14,822 → 13,438            | 4 → 6                   |
| Cases 8, 9, 6 | 9 → 12   | 12.1 → 11.7 | 15,518 → 13,346            | 1 → 3                   |
| Case 12       | 6 → 6    | 17.2 → 12.5 | 19,203 → 13,763            | 1 → 1                   |
| Case 14       | 4 → 5    | 3.9 → 3.4   | 14,369 → 13,539            | 0 → 0                   |
| Cases 7, 19   | 11 → 11  | 7.0 → 6.6   | 12,322 → 11,079            | 2 → 2                   |
| Case 15       | 5 → 5    | 4.2 → 3.6   | 11,389 → 11,093            | 1 → 1                   |
| Case 17       | 5 → 5    | 2.1 → 2.3   | 10,748 → 10,939            | 0 → 0                   |
| Together      | 67 → 73  | 65.8 → 58.9 | 14,053 → 12,457 on average | 9 → 13                  |

- **A tenth less money, six requests more.** A conversation starts with 1,600
  tokens fewer, which every later request reads. Four of the six requests only
  load: a tool that the routing used to load ahead, for a later message of the
  conversation that it couldn't know of.
- **The composition's conversation costs a quarter less** (case 12): the skill
  loads two tools where it loaded eight. The change of a text afterwards loaded
  `update_text_fields`, as before.
- **Case 14** called `get_content_fields` in the response that loaded it, with
  `uuid` for `uuids`: the tool takes both, so the guess held and a request was
  saved. Then it translated the one text itself, as the skill says, and refused
  the gallery at once.
- **Case 2** changed the note with a search and its replacement (`operations`),
  as the skill says for a change within a text.
- Known remarks, as before: lists with bold labels (R4), „…“ in a reply (R7).

## The first read, run ahead: measured, not proposed

In 13 of the run's 14 conversations the model's first response only reads, with
no text: `get_page_text`, `get_all_page_content`, `get_page_structure` or the
selection's fields. The routing could name that read, and the editor could run
it before the model's first request, as a prompt's own tools are run.

- It would save that response: 1.1 s in the median (0.9 to 1.5 s) and about 0.4
  cents a conversation.
- A read that the model then doesn't need costs its result, 1,500 to 2,700
  tokens on the Strandbad: 0.4 to 0.7 cents. The routing's read is the case's in
  about two of three.

So it's about even in money and a second in time, which isn't what matters (Jan,
2026-12-26: a longer wait for the first reply is fine).

## Remarks, not findings

- **R1. Case 2 found its paragraph by reading the page's content** (5,200
  characters), where the baseline's search took 550. It's the conversation's one
  reading of the page, which the prompt allows, and it saved the baseline's
  8,500 characters of structure in case 3. For a conversation that only has case
  2 it's the larger read. In the second run the routing had loaded
  `get_all_page_content` with the first message, which didn't need it; in the
  first run the model loaded it itself. Its summary ends in "to find the
  paragraphs to change", `search_text`'s names no use. To watch at the start of
  the other conversations.
- **R2. A tool loaded and never called:** case 5 loaded `get_page_structure`
  with the two tools for options, in one call, and didn't call it. Its
  definition is in the conversation from then on (the three add about 1,100
  tokens). The prompt says "Load what the task at hand needs". Seen once.
- **What the routing loads is used, or it isn't:** of the tools the routing
  loaded for the first message, `get_selected_paragraphs` was called for nothing
  (F1), `get_content_fields` was the right one, and `get_all_page_content`
  wasn't called until case 2. The routing's own prompt isn't part of this plan.

- **R3. Two forms of the page for one question:** case 8 read the page's
  structure and its content in one request (13,600 characters) before it asked
  what was meant. The structure with its previews would have done for the four
  options. Better than the baseline (three forms, in three requests), and it's
  what the baseline's finding on reading was about. The routing had loaded all
  three tools that read the page with the first message.
- **R4. A list with bold labels after a change:** case 6's reply. Two short
  remarks as a list, each with a label in bold. It reads as more than the two
  sentences it is. To watch in the replies after a change; Jan sees how it looks
  in the panel. Seen again in case 18's last reply, where a list fits: four
  changes.

- **R5. A contradiction the baseline pointed out, and this run didn't:** case
  12's second prompt makes a fact say "Täglich offen", and the page's notice
  says that the pool stays closed in bad weather. The baseline's reply said so
  and proposed a label; the new reply is the one sentence on what changed.
  Neither prompt asks for such a remark, and "a sentence or two" may be what cut
  it. Case 6's reply of this run did warn, of a caption that no longer fits. To
  watch: whether the short replies lose what the user should know. Case 15's
  last reply did say such a thing, where the baseline's didn't.

- **R6. A step is completed in the response that does its work** (every plan of
  this run, and the baseline's case 18): `complete_plan_step` goes out with the
  step's calls, so the step is ticked before the model has seen whether they
  succeeded. Nothing failed here, and the rules say to complete a step that
  can't be done and to say so at the end. To watch in a plan where a call fails:
  whether the last reply then says it.

- **R7. Germany's quotation marks in a reply:** „Strandbad" twice in
  `strandbad-declined`, where every other reply of the run, and the baseline's
  replies here, have the page's «…». Nothing of the page was read and no skill
  was loaded in this conversation, in either run, and both prompts have the same
  two «…» (in the fragments' descriptions): so one sample's chance. The prompt
  says nothing on a reply's typography, and "The user's language is German"
  doesn't say Swiss. To watch in the conversations that read nothing.

- **R8. The page read in pieces for one new paragraph:** case 11 listed the
  page's paragraphs (for the field's name, F3: a list without texts), then
  loaded `get_all_page_content` and read it together with the data of the page's
  three charts, and only then made the chart: three reads in two requests, and a
  request to load a tool. The baseline read the structure once, which has the
  fields and a line of every paragraph. "One reading of the page is enough"
  didn't hold here, as in R1 and R3; this time it cost requests. With the page's
  fields in the head (F3) the first read falls away; whether the others then do
  too isn't shown.

- **R9. The reply's word for a paragraph:** "Absätze entfernst du in der
  Originalsprache" (case 14). The German editor says "Block" and "Blöcke" nearly
  everywhere, the agent's own labels say "Absätze", and Drupal's entries in the
  history "Seitenabschnitte". The head doesn't say what the editor calls a
  paragraph in the user's language, so the model translates the prompt's word.
  Seen once in a reply; small.

- **R10. Three requests to learn what the page's field takes:** in case 21 the
  model loaded two tools, listed the page's paragraphs (F3 again) and read four
  types with `get_bundle_info`, before it could say what it can add in place of
  a custom section. The head has the types and their fields; it doesn't say
  which of them the page's field takes. A part of F3's question: whether "This
  page" names the field with the types it takes.

## Not the model's

- **A token is 2.8 characters of the head, not 4.** The first request of each
  conversation so far read 10,762 tokens from the cache: the whole head of this
  page (30,050 characters), written by a conversation on this page within the
  hour before. The baseline's head was 16,181 tokens (45,160 characters): its
  second conversation read exactly that. So a request is 5,400 tokens smaller
  than it was, a third, as estimated; the plan's token counts and cents were
  computed at four characters and are too low by a factor of 1.4.
- **No request rewrote anything** (every verdict unchanged), and every request
  after the first read all of the one before it from the cache.
- **Two pages share the cache as computed.** `zuzug-questions` is the run's
  first conversation on another page. Its first request read 9,057 tokens from
  the cache, which the Strandbad conversations had written: the tools, the
  site's part and the list of skills. It wrote 3,263: the page's part (3,100
  characters, about 1,300 tokens) and its first messages. The estimate was 9,300
  read and 1,400 written for the page. So of Strandbad's head of 10,605 tokens,
  9,057 are every page's (85%) and 1,548 its own. The baseline's first request
  on this page read 7,614 and wrote 10,059: the old order had the lists of
  skills and tools after the page's sections, so every page wrote them anew. A
  first request on a page that nobody has opened within the hour now writes a
  third of what it wrote. Another user shares it too: the reviewer of
  `strandbad-read-only`, whose editor is read-only, read the same 9,057 tokens.
  Not shown: a user whose skills or tools differ.
- **A changed text of the head is paid for once per page:** the third
  conversation's first request read nothing from the cache and wrote 19,201
  tokens, the head and its first messages. F2's fix changed a line of the list
  of tools, which is in the site's part: nothing before it has a breakpoint of
  its own. So a deploy that changes any text of the site's part writes every
  page's head anew, once. The fourth conversation read the new head from the
  cache: 10,605 tokens, 157 fewer than before the fix.
- **A tool's result has more tokens than its length says:** about 1.8 characters
  a token for the page's structure and content (JSON, UUIDs), where the head has
  2.8. This page's structure (8,500 characters, 28 paragraphs) is about 4,800
  tokens, its content (5,100 characters) about 2,900.
- **The composition guide is about 19,000 tokens,** nearly twice the head, and
  in every request after it was read (five of the six here). So this
  conversation's input is a tenth below the baseline's, where the first two were
  a third and nearly a half below. Not this plan's: the guide has a model test
  of its own.

- **The model test never reaches the readability rewrite:** the news page of
  case 10 has no text that the check flags, in either run. So the delegated
  rewrite with its scores and the approval isn't tested with the model. Open
  with Jan: a page for the case whose texts the check flags.
- **What a rejected plan's question offers is a guess.** The rejection tells the
  model only that the user rejected, so it asks with four options of its own.
  Neither run's options had the user's reason (the prices), and the question was
  dismissed for a message. That is the case's script, but an editor who rejects
  a plan knows why: an open point of the plan is whether the rejection carries a
  reason. It would save the question and its request.
- **What the routing loads is half of the head again, and can be more than the
  head.** After the head, a conversation's first request had these tokens of
  skills' texts and loaded tools' definitions (and 150 of notes and the
  message): 4,100, 4,800, 8,600, 8,000 and 8,400 on Strandbad, none for the
  weather question, 2,000 and 800 on Zuzug, 3,900 on the news item, and 11,000
  for the chart (four skills and eleven tools), next to a head of 10,400 to
  10,600. The baseline's were the same. Of the tools the routing loaded by name
  in the first four conversations, 11 of 16 were called; `delegate_text_rewrite`
  came with a skill in three of them and was never called. A conversation's
  start is what counts most (editors start new, short conversations all the
  time), so after the head this is the next thing to make smaller. The routing's
  own prompt isn't part of this plan. Measured again on 2026-12-28, over the 20
  conversations of two days: 2,100 tokens a conversation and 7.5% of their cost,
  after the skills' shorter tool lists and the routing's new request
  (`agent-tokens-and-cost.md`; a review loads little, and 9 of the 20 are
  reviews).
- **What the start loads, measured** (after the run, over its 14 conversations;
  a definition's tokens estimated at 2.9 characters each, as the head's are).
  The first requests wrote 70,400 tokens for five minutes after the head: 17.6
  cents to write and 4.3 to read in the requests after, 22 of the run's 95
  cents. Of them:
  - 25,400 are skills' texts;
  - 10,500 are definitions of tools that the conversation called;
  - 27,500 are definitions of tools that it never called: 20,000 came with a
    skill (its `tools`), 7,500 by the routing's own choice.

  A loaded tool's definition is part of the messages from there on (Anthropic's
  "Tool use with prompt caching": "the definition is appended inline as a
  `tool_reference` block in the conversation history"). The largest that were
  never called:

  | Tool                                     | Loaded by                                    | Loaded, called | Tokens each  |
  | ---------------------------------------- | -------------------------------------------- | -------------- | ------------ |
  | `update_text_fields`                     | `rewrite-and-translate` (6), the routing (2) | 8, 2           | 940          |
  | `delegate_text_rewrite`                  | the same, and the readability                | 7, 0           | 740          |
  | `edit_composition`, `update_composition` | `composition`                                | 2, 0           | 1,210, 1,130 |
  | `update_chart`                           | `charts`                                     | 1, 0           | 1,580        |
  | `find_paragraphs`                        | the routing                                  | 3, 0           | 550          |
  | `add_template`                           | the routing                                  | 2, 0           | 430          |

  The cases aren't an editor's mix of tasks (six of the eight conversations that
  had `update_text_fields` at hand never called it: a review, two plans, a
  read-only editor, a page with nothing to fix, a search), so the shares are the
  run's. A tool that the model loads itself costs a request (about 0.2 cents and
  two to three seconds); one that is loaded and not called costs its definition
  (0.1 to 0.4 cents) and no time.

- **The model reads with what the routing loaded.** Where a tool that reads was
  at hand, the model began with it: the page's content in cases 2, 14 and 16 (to
  find one text), the search in case 13, the paragraph's fields in case 1, the
  list of paragraphs in case 11 (the one case that then loaded another). So
  which read a conversation starts with is the routing's choice more than the
  prompt's, and R1, R3 and R8 are its to mend as much as the head's.
- **The routing request gets every lazy tool's whole description** (16,000
  characters for the 53 tools), for the small model. The tools have a summary
  now (4,800 characters in all). An idea, not a gap.
