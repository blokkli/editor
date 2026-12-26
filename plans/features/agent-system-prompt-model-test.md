# The new system prompt's model test: the run `new-prompt`

The cases of the model test (`.claude/skills/agent/model-test/`) with the system
prompt of `0e5efba47`, one conversation at a time, each compared with the
baseline's (`tmp/agent-test/baseline/`, the old prompt, 2026-12-25). Jan runs a
conversation and stores it; what it shows is written down here. Nothing is
changed while the run goes on: the conversations compare only on one prompt.

Claude Sonnet 5.6, effort `medium`, adaptive thinking, as in the baseline.

## The conversations

Requests and tokens are the new run's, with the baseline's in brackets.

| Conversation        | Cases         | Requests | Input tokens, all requests | Output        | Result              |
| ------------------- | ------------- | -------- | -------------------------- | ------------- | ------------------- |
| `strandbad-changes` | 1, 2, 3, 4, 5 | 30 (31)  | 635,000 (857,000)          | 3,960 (3,770) | pass, with a remark |

## The cases

| Case | What it is                             | Result              | Requests | What was read and loaded                                                                                      |
| ---- | -------------------------------------- | ------------------- | -------- | ------------------------------------------------------------------------------------------------------------- |
| 1    | A rewrite of what is selected          | pass, with a remark | 7 (7)    | The selection asked for though its note names it (F1). Then the one paragraph, and the text written directly. |
| 2    | A change to a text that isn't selected | pass                | 4 (4)    | The page's content once, 5,100 characters (the baseline searched: 550). One search and its replacement.       |
| 3    | New content at a place the user names  | pass                | 3 (4)    | The skill and the one paragraph's context (600 characters; the baseline read the page's structure: 8,500).    |
| 4    | Moving, swapping, undoing              | pass                | 9 (9)    | Nothing read. A tool loaded per prompt. One entry of the history per prompt.                                  |
| 5    | An option                              | pass                | 7 (7)    | The paragraph's options before each change, with the tool that was loaded already.                            |

What the new prompt was written for, in this conversation:

- **Reading.** The page was read once, in case 2, and not again in cases 3 to 5.
  For one paragraph, the paragraph was read (cases 1, 3, 5). The baseline read
  the page's structure in case 3 on top of its search.
- **Writing a short text itself.** Case 1 wrote the text with
  `update_text_fields`. The baseline delegated it, got "no changes" and wrote it
  then.
- **Replies.** One or two sentences each, in German, with "du". None repeats the
  new text: the baseline's case 3 quoted the new answer, and its case 1 added an
  offer to shorten more. A paragraph is pointed to by its UUID, in round
  brackets after what it is ("Der Hinweis zum schlechten Wetter (…)"), as in the
  baseline.
- **The result** is the baseline's: the same paragraphs changed, the same seven
  entries in the history, "Fr. 5.–" as the style guide has it.

## Findings

### F1. The selection is asked for though its note names it

Case 1, the first request: the message came with "Selected in the editor …: text
(11ec0b2e…)", and the model called `get_selected_paragraphs`, which answered the
same. One request for nothing, in the task editors do most. The baseline didn't
call it.

**The likely cause is ours:** the routing request had loaded
`get_selected_paragraphs` just before (as in the baseline). The small model that
routes sees only the user's words ("Mach das kürzer."), not the note, so "das"
makes it pick the tool. A tool that was loaded for this message reads as one to
call, and the section's "you need no tool call to find them" didn't outweigh it.

Seen once. To watch: every first message that comes with a selection (cases 8,
15, 17 and others).

**Fixed during the run** (Jan, 2026-12-26: "yes build it now"): the routing is
no longer offered `get_selected_paragraphs` (`COMES_WITH_THE_MESSAGE` in
`helpers/routing.ts`). The selection comes with every message of the user, so
loading the tool for a first message can't tell the model anything. The model
can still load it itself; none did in the 14 stored conversations. The head is
unchanged by it, so the conversations still compare. In the baseline the routing
loaded the tool in 1 of 13 conversations, this one.

Not done, since nothing shows that it's needed: a word on when the tool is for
in its summary, which is a part of the head.

To check: conversation 1 again, where the first request shows it.

## Remarks, not findings

- **Case 2 found its paragraph by reading the page's content** (5,100
  characters), where the baseline's search took 550. It's the conversation's one
  reading of the page, which the prompt allows, and it saved the baseline's
  8,500 characters of structure in case 3. For a conversation that only has case
  2 it's the larger read. `get_all_page_content`'s summary ends in "to find the
  paragraphs to change", `search_text`'s names no use. To watch at the start of
  the other conversations.

## Not the model's

- **A token is 2.8 characters of the head, not 4.** The first request read
  10,762 tokens from the cache: the whole head of this page (30,050 characters),
  so a conversation on this page had run within the hour before. The baseline's
  head was 16,180 tokens (45,160 characters). So a request is 5,400 tokens
  smaller than it was, a third, as estimated; the plan's token counts and cents
  were computed at four characters and are too low by a factor of 1.4.
- **No request rewrote anything** (30 verdicts unchanged), and every request
  after the first read all of the one before it from the cache.
- **What two pages share in the cache isn't shown yet:** this conversation read
  its own page's head. The first conversation on another page shows it (about
  9,300 tokens read and 1,400 written, if the breakpoints work as computed).
- **The routing request gets every lazy tool's whole description** (16,000
  characters for the 53 tools), for the small model. The tools have a summary
  now (4,800 characters in all). An idea, not a gap.
