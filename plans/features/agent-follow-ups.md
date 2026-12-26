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
  config sets none for it).

Never tried, only read in the docs or covered by unit specs: reasoning sent back
to OpenAI (no key here), a response with an empty text block before a reasoning
block, `redacted_thinking` blocks, and `edits` in a `retry_tool_call` of the
model.

Dropped: strict tool use (`strict: true`), which would keep the model from
sending an input of the wrong shape. It wants every key of an object listed, and
the tools it's for (the composition's, `add_paragraphs`) take objects whose keys
aren't known ahead. A request also takes only 20 strict tools. Worth another
look if the transcripts show calls refused for their shape.
