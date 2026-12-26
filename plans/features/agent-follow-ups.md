# The agent's conversation: what's left

The agent's history is no longer rewritten, and the panel and the server hold
the same conversation (built 2026-12-18 to 2026-12-22;
`docs/modules/agent/architecture.md` and the commits describe it). Known and
left as it is:

- **Nothing limits a turn whose calls succeed.** The server ends a turn that
  gets nowhere, but one that makes successful calls without end goes on until
  the user stops it. Not seen: the most responses in a turn of the model test
  were 11. A limit needs a measurement first, since a large page build can take
  many times that.
- **A whole page as one screenshot** (1440 × 8000 px) is scaled to 464 px in
  width and can't be read. Split into several images it could, at about 15,000
  tokens.
- **Images come in by paste and drop only:** there's no button to choose a file,
  and none can be added while a sent message is edited.
- **The agent can't put an attached image on the page.** That needs an upload to
  the media library.
- **A conversation deleted in the conversations admin** while a panel shows it:
  the panel isn't told, and its next save stores it again.
- **A turn that a closed connection cut off** isn't recovered. The user gets
  their message back in the input.
- **A conversation that can't be continued** isn't shown read-only.
- **A stored user message that fails its schema** gets a new id when it's read
  (`app/helpers/parseConversationData.ts`) and would count as lost.
- **A toast lies over the panel's buttons** for the six seconds it's shown.
- **A response that was stopped because it was bad** can't be rated.
- **Every change of the agent applies at once:** no built-in tool sets
  `requiresApproval`. Tools with a component of their own (text changes,
  translations) ask in it.
- **The user switches languages in the middle of a conversation:** the agent
  keeps to the language of the first message until it's asked for another.
- **A stopped response's output tokens** aren't counted, only its input.
- **`retry_tool_call`** has no path for a property name with a "." (its parent
  is replaced as a whole), and no handle for a server tool's refusal.
- **A response that the provider's safety classifiers refuse** is taken for a
  finished reply. It's a successful response with `stop_reason: "refusal"`,
  without an answer or with a part of one. The loop only asks whether a response
  ended at its output limit, so the turn ends as any other: the panel shows what
  came, which can be nothing, without a notice, and the log keeps it as the
  model's reply. While a plan's step is open, the server tells the model to go
  on, twice. Anthropic's docs ("Refusals and fallback"): "discard any partial
  output and show the explanation or a message of your own", and "another one
  can usually answer" (a fallback model, set on the request, in beta). Claude
  Sonnet 5.6 can refuse what 5.5 answered, and benign work in security, life
  sciences, machine learning or math can be declined. Read in the code and the
  docs (2026-12-25), never seen. Not looked at: what a rewrite's stream does
  with one.
- **Anthropic's own tool search in place of `load_tools`** is an idea, not a
  gap. The list of tools to load is a sixth of the system prompt and the tools
  (4,800 characters, 53 entries, each a name and a sentence). With Anthropic's
  tool (`tool_search_tool_bm25_20251119` or `tool_search_tool_regex_20251119`,
  on Claude from 4.5 on) the model searches the names and descriptions of the
  deferred tools on Anthropic's server, and the list could go, for a few lines
  on what kinds of tools there are (the docs: "Add a system prompt section
  describing available tool categories"). What it takes: its calls and results
  are block types of their own (`server_tool_use`, `tool_search_tool_result`),
  through the provider, the log, the guard and the transcript; OpenAI keeps
  `load_tools`, so there are two ways then; and a model test of whether the
  model finds the right tools by searching ("up to 5 by default") in place of
  reading a list. The shorter entries came first (the system prompt's plan,
  point 8): the list was 16,000 characters.
- **The system prompt:** its model, its order, what conversations share of it in
  the cache and its wording are a plan of their own, `agent-system-prompt.md`.
  What its model test showed and what is still to decide of it:
  `agent-system-prompt-model-test.md`, "To decide with Jan".
- **The routing,** after its request was rewritten (2026-12-26; the numbers are
  in `agent-system-prompt-model-test.md`, "The routing's request, rewritten"):
  - **It doesn't know what is selected.** It's told that "this" usually means
    the selection, and with that it picks `get_content_fields` for "Mach das
    kürzer." two or three times of three. It can't tell a selected text from a
    selected image, or from nothing selected. The selection's types could come
    with the request, as a note of the message: the editor's `route()` would
    send what `start` sends, and the panel's check would select before it asks.
    Not built.
  - **A review gets the readability skill and no read.** For "Prüfe diese Seite.
    Was sollte ich verbessern?" it picks `assess-and-fix-readability` all three
    times since the review skill is gone, and no tool that reads the page's
    texts (`skills/routing/130659.json`). The case read with `get_page_text` and
    `get_readability_issues`: it has the second with the skill, and has to load
    the first. Before, it got `get_all_page_content` two times of three. Not
    seen in a conversation yet: in a run, the review is its conversation's
    second message, which isn't routed. There the model loaded its three reads
    in one request, and the conversation cost what it cost before (11.7 cents
    for 12.1, twelve requests for nine).
  - **A rewrite of several texts starts without the tool for it.** For case 23
    (two texts by their titles) the routing picks the rewriting skill, the style
    guide and `get_all_page_content` all three times, and never
    `delegate_text_rewrite`, which that skill no longer loads. The model loaded
    it itself in case 23, in a request that only loads: 1.2 seconds and 0.4
    cents. Left as it is (Jan, 2026-12-26): the skill's description doesn't say
    to load the tool with it, which would cost its 725 tokens wherever the
    routing then picked it for one short text.
  - **A change of a text starts with a search.** "Der Text zum Kiosk ist noch
    englisch" gets `search_text`, where the case read with
    `get_all_page_content` (cases 2 and 14). Whether the model then reads with
    what it has, the check can't show: the model test's short run does.
  - **`find_paragraphs` is picked and never called:** for a section's columns
    all three times, and in no conversation of any run. Either its line misleads
    the routing, or the model has a use for it that it doesn't see. Not looked
    at.
  - **An answer without a call:** nothing forces one any more. None in 126, and
    one is logged. Nothing is loaded then, the agent talks in the interface's
    language, and the request's tokens aren't counted: the route returns no
    usage without an answer.
  - **What the model loads after it has read the page** the routing can't know:
    the library's skill for a table that turns out to come from it, a
    paragraph's context. Six requests that only load in the run's 14
    conversations, as before.
  - **The report takes a skill's tools from the run's loads.** After a change of
    a skill's `tools`, its "tools that came with the skills" are the old lists'
    until a run of the model test has the new ones.
  - **A read that the editor runs before the model's first request** was
    measured and not proposed: a second saved, and about nothing in money.
- **Three results that say more than the model needs, or less,** seen in the run
  `skills` (2026-12-26). Proposed, not decided:
  - **`get_all_page_content` leaves out a container without a text.** A
    gallery's three images come as three images, so the model offered to "put
    the three images into a gallery" (case 8), and corrected itself two messages
    later. An item could name its parent's type.
  - **`get_readability_issues` has every flagged text twice:** the field's
    value, and each flagged paragraph of it again as the issue's text. 7,000 of
    7,900 characters for the page in officialese, where the model needs the
    fields and their scores to call the rewrite. The value could go.
  - **A rejection's reason comes once per rejected paragraph,** each with its
    text before and after: six times the same sentence and 4,500 characters for
    one rejected text (case 23). When every paragraph of a text is rejected for
    the same reason, the field's own reason could have it, once.
- **`update_text_fields` reports a search that isn't in the field as "the
  requested values already matched"**: an operation that finds nothing leaves
  the field as it is (its description says so), and the result then tells the
  model that no change was needed. The delegated rewrite counts such edits now
  (`applyOperationsCounted`); the model's own edits don't. Proposed, not
  decided: the same count in the tool's result, per field.
- **A code fence around a rewrite's response** would put its closing line into
  the last field's text. Not seen: Claude Haiku 5.5 kept to the format in the
  one response that was read (2026-12-25).
- **A delegated rewrite's request writes a cache that nothing reads:** the
  request of case 1's rewrite wrote 1,910 tokens for five minutes and read none,
  as every request of the stream does (the breakpoint on the last message). That
  is a quarter more for its input. And the small model thinks: 643 output tokens
  for a text of about 95, in 2.9 seconds, at its default effort (`medium`; the
  config sets none for it). The routing's request writes one too: its message,
  190 to 290 tokens with what the API adds for the tool, since the provider
  marks the last message of every request.
- **The notice of an editor that another tab locks** shows the icon
  `bk_mdi_select_window`. Jan asked for a better one than the first; whether
  this is it was never said.

- **Two E2E specs time out when the whole suite runs, and pass alone**
  (2026-12-26): "clicking a nested field rect activates it, not the enclosing
  block rect" (`diff-approval-grouping.test.ts`: in both runs with other files
  beside it, in none of four alone) and "with Ctrl held, a double click opens
  the block's form" (`features/editable-field/open.test.ts`: in the one full
  run). Both end at the test's 15 seconds, at no assertion. Not looked into.

Never tried, only read in the docs or covered by unit specs: reasoning sent back
to OpenAI (no key here), the routing with an OpenAI model now that no call is
forced, a response with an empty text block before a reasoning block,
`redacted_thinking` blocks, and `edits` in a `retry_tool_call` of the model.

Dropped: strict tool use (`strict: true`), which would keep the model from
sending an input of the wrong shape. It wants every key of an object listed, and
the tools it's for (the composition's, `add_paragraphs`) take objects whose keys
aren't known ahead. A request also takes only 20 strict tools. Worth another
look if the transcripts show calls refused for their shape.
