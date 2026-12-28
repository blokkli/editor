# Tokens and cost: what the three open entries are worth

**State: measured, proposed and decided on 2026-12-28: the three entries are
closed without a change (Jan: "yes, close them"). Nothing open.** Jan picked
"Tokens and cost" as the next entry: the cache that a delegated rewrite's
request writes and nothing reads, the output tokens of a stopped response, and
what the routing loads at a conversation's start (`agent-follow-ups.md`,
`agent-system-prompt-model-test.md`).

In short: none of the three is worth a change. Two are about requests to the
small model, which cost hundredths of a cent, one can't be measured at all, and
the start's loads have halved since they were measured. Where a conversation's
money goes is below, with what is large in it.

## Measured

The 20 conversations stored on 2026-12-27 and 2026-12-28 (11 runs of the model
test, 106 requests to Claude Sonnet 5.6), priced as the sandbox's config has it
($2 a million tokens of input, $2.50 written for five minutes, $4 written for an
hour, $0.10 read, $10 of output). Their cases aren't a usual day's: 9 of the 20
are reviews, and 8 started with a head that had just changed.

| Part of the requests                             | Tokens    | Cents | Share |
| ------------------------------------------------ | --------- | ----- | ----- |
| Written for five minutes, a conversation's start | 42,180    | 10.5  | 7.5%  |
| Written for five minutes, in the turns after     | 173,484   | 43.4  | 30.8% |
| The head, written for an hour (8 conversations)  | 83,920    | 33.6  | 23.9% |
| Read from the cache                              | 1,818,055 | 18.2  | 12.9% |
| Output, with the thinking                        | 34,783    | 34.8  | 24.7% |
| Input that was neither read nor written          | 803       | 0.2   | 0.1%  |
| All                                              |           | 140.6 |       |

- **A conversation cost 7.0 cents,** and 5.4 without the head's write: what one
  costs while the head is in the cache. The head is 10,850 tokens, 9,060 to
  9,100 of them the same on every page.
- **The head's writes are the tests':** every change of a tool or of the system
  prompt writes it anew. In use, the part that every page has is written once an
  hour, and 1,560 to 1,770 tokens more where a page's own part isn't cached.
- **What the turns write** is mostly tool results (267,000 characters of the
  messages' 469,000): the page's content (`get_all_page_content`, 15 calls of
  6,850 characters, about 58,000 tokens at the 1.76 characters a token that was
  measured for it), the composition guide (2 calls of 46,000 characters, about
  19,000 tokens each), the page's structure (3 calls of 8,500).
- **The last request of a turn writes a cache that only a next message within
  five minutes reads:** 47,000 tokens in these conversations. Written, they cost
  2.4 cents more than as plain input (1.7% of the sum). Which request is a
  turn's last isn't known when it's sent.

## The three entries

### 1. A request that nothing follows writes a cache

The provider marks the last message of every request. The rewrite's stream and
the routing are single requests: nothing reads what they write.

- The rewrite's request (case 1, 2026-12-25): 1,910 tokens written, on Claude
  Haiku 5.5 at $0.125 a million in place of $0.10: 0.005 cents more.
- The routing's request: 190 to 290 tokens of its message, 0.0007 cents more.
  Its system prompt has a mark of its own, which the next routing request reads:
  that one stays.

**Recommended: left as it is, and the entry goes.** A thousand rewrites are 5
cents. The other way is an option of the provider's request that leaves the mark
out (about ten lines and a spec), for a transcript without writes that nobody
reads.

### 2. The small model thinks before it rewrites

The same request had 643 output tokens for a text of about 95, in 2.9 seconds.
The stream sets no thinking and takes the model's effort from the config, which
has none for the small model. Anthropic's "Thinking configuration": Claude Haiku
5.5 with no `thinking` field is "Adaptive", `"disabled"` is "Off, at `high` or
lower", and "Lower cost or latency: Lower effort. It scales down the whole
response, thinking included."

- In money: 0.03 cents a request.
- In time: about two seconds before a rewrite's first text, for a short text.
  One request was measured; a rewrite of long texts wasn't.
- Only `delegate_text_rewrite` uses the stream: called twice in the 20
  conversations, both in case 23's. A change of a short text is the main model's
  own (`update_text_fields`).

**Recommended: left as it is.** It is seconds on the rare path, and what the
thinking is good for isn't known: a rewrite that misses the readability the
check asks for costs a whole request more. The other way: `low` for the stream,
as the routing has it, and cases 22 and 23 once with each setting, to compare
the rewrites and their retries. Worth it if delegated rewrites feel slow in use.

### 3. A stopped response's output tokens

The API reports a response's output tokens with its end, and a stopped request
has none: the provider gets the input's count at `message_start` and the
output's with the final message. What was written until the stop is billed. An
estimate from the text that was shown would leave out the thinking, which isn't
shown: for the 643 tokens above it would have counted 95.

**Recommended: left as it is,** in the list of what is known. The panel's count
and the admin's cost are short by a stopped response's output: some hundred
tokens, a few tenths of a cent each.

### What the routing loads at the start

Measured again: 2,100 tokens a conversation (7.5% of the cost), where the run of
2026-12-26 had 5,000 (22 of 95 cents). The skills' shorter tool lists and the
routing's rewritten request did that, and so did the cases: a review loads
little.

- The restructuring (cases 18 and 20) still starts with 5,200 to 5,400: four
  skills' texts (7,200 characters, 5,000 of them the sandbox's own two) and five
  tools' definitions (6,500 characters, `update_text_fields` 2,800 of them).
- Nothing proposed: what is left is the project's own skills and the routing's
  picks, which the routing's entry watches.

## What is large instead

Named for the record, none proposed here:

- **The composition guide,** 19,000 tokens for every conversation that writes a
  composition: 4.75 cents to write, and read in every request after. Known
  (`agent-system-prompt-model-test.md`), and the composition's own: it isn't
  released, and has a model test of its own.
- **The page's content read,** a tenth of the sum. Its format was the subject of
  `agent-page-text-paragraphs.md`.
- **Output,** a quarter: the main model at `medium`, as decided.
- **A request that only completes a plan's step** reads the whole conversation
  once more (about 20,000 tokens, 0.2 cents, one to two seconds): 2 of the 8
  requests of case 20's last run. It is R6 of the small remarks.

## Decided

Jan, 2026-12-28: "yes, close them". The three entries are closed without a
change, as recommended.

- The entry of the rewrite's cache and the small model's thinking is gone from
  `agent-follow-ups.md`: its numbers are here (1 and 2). To take up again if
  delegated rewrites feel slow in use: `low` for the stream, checked with cases
  22 and 23.
- The stopped response's tokens stay in that file's list of what is known, with
  the reason.
- The start's loads: the model test's plan has the new numbers.

## Not known

- How often the head is written in the production project: its conversations
  aren't here.
- How long the small model thinks before a rewrite of long texts, and whether
  its rewrites are worse without: one request was measured.
- Whether the API sends a count of the output before a response's end. The docs
  list "one or more `message_delta` events"; the provider reads the final one.
