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

## The conversations

Requests and tokens are the new run's, with the baseline's in brackets.

| Conversation        | Cases         | Requests | Input tokens, all requests | Output        | Result                            |
| ------------------- | ------------- | -------- | -------------------------- | ------------- | --------------------------------- |
| `strandbad-changes` | 1, 2, 3, 4, 5 | 27 (31)  | 583,000 (857,000)          | 3,840 (3,770) | pass, with two remarks            |
| `strandbad-review`  | 8, 9, 6       | 9 (13)   | 231,000 (437,000)          | 3,140 (2,910) | pass, with a finding of ours (F2) |

`strandbad-changes` was run twice: `094817-…` before the fix of F1 (30 requests,
635,000 tokens), `100044-…` after it. The table and the cases have the second.

## The cases

| Case | What it is                             | Result              | Requests | What was read and loaded                                                                                                                                                                             |
| ---- | -------------------------------------- | ------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | A rewrite of what is selected          | pass                | 5 (7)    | The selected paragraph's text, with a tool that the routing had loaded. The text written directly.                                                                                                   |
| 2    | A change to a text that isn't selected | pass                | 3 (4)    | The page's content once, 5,200 characters (the baseline searched: 550). One search and its replacement.                                                                                              |
| 3    | New content at a place the user names  | pass                | 4 (4)    | The skill, and one paragraph's context (600 characters; the baseline read the page's structure: 8,500).                                                                                              |
| 4    | Moving, swapping, undoing              | pass                | 9 (9)    | Nothing read. A tool loaded per prompt. One entry of the history per prompt.                                                                                                                         |
| 5    | An option                              | pass, with a remark | 6 (7)    | The paragraph's options before each change. Three tools loaded at once, one of them never called (R2).                                                                                               |
| 8    | A request that isn't clear             | pass, with a remark | 3 (5)    | The page in two forms in one request, structure and content (R3; the baseline: three forms, three requests). One question with four options. Nothing changed.                                        |
| 9    | A review of the page                   | pass                | 2 (4)    | The readability check and the rendered text, in one request. No skill or tool loaded (the baseline loaded two skills, and read the content again). Both mistakes seen; the baseline saw the table's. |
| 6    | An image                               | pass                | 4 (4)    | Two tools loaded, the media searched, the image replaced. The caption known from case 8, and named in the reply.                                                                                     |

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
  in the panel.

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
- **What two pages share in the cache isn't shown yet:** this conversation read
  its own page's head. The first conversation on another page shows it (about
  9,300 tokens read and 1,400 written, if the breakpoints work as computed).
- **The routing request gets every lazy tool's whole description** (16,000
  characters for the 53 tools), for the small model. The tools have a summary
  now (4,800 characters in all). An idea, not a gap.
