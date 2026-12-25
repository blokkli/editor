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
  gap. The list of tools to load is a third of the system prompt and the tools
  (16,000 characters, 53 entries). With Anthropic's tool
  (`tool_search_tool_bm25_20251119` or `tool_search_tool_regex_20251119`, on
  Claude from 4.5 on) the model searches the names and descriptions of the
  deferred tools on Anthropic's server, and the list could go, for a few lines
  on what kinds of tools there are (the docs: "Add a system prompt section
  describing available tool categories"). What it takes: its calls and results
  are block types of their own (`server_tool_use`, `tool_search_tool_result`),
  through the provider, the log, the guard and the transcript; OpenAI keeps
  `load_tools`, so there are two ways then; and a model test of whether the
  model finds the right tools by searching ("up to 5 by default") in place of
  reading a list. Shorter entries in the list come first (the system prompt's
  plan, point 8).
- **The system prompt:** its model, its order, what conversations share of it in
  the cache and its wording are a plan of their own, `agent-system-prompt.md`.
- **A delegated rewrite that changes nothing says the same for three different
  ends** ("The rewriting produced no changes to any fields."), and the model
  that asked can't tell them apart: the small model left the field out (what its
  prompt says to do with a field that needs no change), or its response wasn't
  in the stream's format (no field marker, a marker with a space, a field number
  that wasn't asked for: `ofFields` and the parser drop these without a word),
  or its search text isn't in the field (`applyInOrder`: "skip silently"). The
  last two are failures. Seen once, in case 1 of the baseline of the model test
  (2026-12-25), the only delegated rewrite of that run and the first one with
  Claude Haiku 5.5: the response was complete, nothing was logged, and which of
  the three it was can't be read from anything that is stored. A code fence
  around the response would be worse: its closing line becomes part of the
  field's text. Proposed, not decided: the stream's `done` says when the
  response had text that belonged to no field, an edit that finds nothing is
  counted on its field, a rewrite in which nothing could be used is an error
  result that says which, and the dev server logs such a response.

Never tried, only read in the docs or covered by unit specs: reasoning sent back
to OpenAI (no key here), a response with an empty text block before a reasoning
block, `redacted_thinking` blocks, and `edits` in a `retry_tool_call` of the
model.

Dropped: strict tool use (`strict: true`), which would keep the model from
sending an input of the wrong shape. It wants every key of an object listed, and
the tools it's for (the composition's, `add_paragraphs`) take objects whose keys
aren't known ahead. A request also takes only 20 strict tools. Worth another
look if the transcripts show calls refused for their shape.
