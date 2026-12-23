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
- **A turn that is summarised twice** loses the user's own message: the first
  summary keeps it beside itself (`helpers/cut.ts`), the second has it only as
  the summary retells it, and its images are gone.
- **More than 100 images in a conversation,** when two summaries in a row fail
  and each message has ten: a model with a context of 200,000 tokens then
  refuses every request, until the page is reloaded (the restore takes the
  latest 100).
- **A whole page as one screenshot** (1440 × 8000 px) is scaled to 360 px in
  width and can't be read. Split into several images it could, at about 15,000
  tokens.
- **Images come in by paste and drop only:** there's no button to choose a file,
  and none can be added while a sent message is edited.
- **The agent can't put an attached image on the page.** That needs an upload to
  the media library.
- **Two tabs on one conversation:** the last save wins.
- **A conversation deleted in the conversations admin** while a panel shows it:
  the panel isn't told, and its next save stores it again.
- **A turn that a closed connection cut off** isn't recovered. The user gets
  their message back in the input.
- **A conversation that can't be continued** isn't shown read-only.
- **An `unauthorized` error per attempt** while a reconnect can't authenticate.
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
- **The `interaction` section** of the system prompt is `per-page` but reads
  nothing of the page. As `static`, about 350 more tokens would be shared
  between pages, but the sections' order would change, which the language rule
  was checked in.

Never tried, only read in the docs or covered by unit specs: reasoning sent back
to OpenAI (no key here), a response with an empty text block before a reasoning
block, `redacted_thinking` blocks, and `edits` in a `retry_tool_call` of the
model.

Dropped: strict tool use (`strict: true`), which would keep the model from
sending an input of the wrong shape. It wants every key of an object listed, and
the tools it's for (the composition's, `add_paragraphs`) take objects whose keys
aren't known ahead. A request also takes only 20 strict tools. Worth another
look if the transcripts show calls refused for their shape.
