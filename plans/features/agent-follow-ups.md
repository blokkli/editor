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
  the media library. Proposed in `plans/features/agent-attached-image-upload.md`
  (the editor's upload dialog from a tool, a label per image for the model to
  name it by, the media placed with the tools there are). Left for later,
  undecided (Jan, 2026-12-28): not important enough now.
- **A conversation deleted in the conversations admin** while a panel shows it:
  the panel isn't told, and its next save stores it again.
- **A turn that a closed connection cut off** isn't recovered. The user gets
  their message back in the input.
- **A conversation that can't be continued** isn't shown read-only.
- **A stored user message that fails its schema** gets a new id when it's read
  (`app/helpers/parseConversationData.ts`) and would count as lost.
- **The charts module doesn't label its charts by itself.** A chart is read by
  its label, by a screen reader and by the agent (`role="img"` with an
  `aria-label`, `agent-chart-labels.md`). ECharts writes one when its `aria`
  option is on, and only the site's transform turns it on: the sandbox does,
  with a description of its own (`chartTransform.ts`). A site that doesn't has
  charts without a name, and the agent has their caption and footnotes only.
  Left for later (Jan, 2026-12-27). To decide: whether the module turns it on,
  and with which words: ECharts' own description is English unless the chart has
  a locale, and garbles stacked charts (the sandbox's comment).
- **axe doesn't test what is hidden:** a composition's closed dialog and
  inactive tab, and a slide or a section that a field in proxy mode renders out
  of sight. The read, the alt texts and the heading order have them. Proposed in
  `plans/features/axe-hidden-content.md` (measured: the agent is told of a faint
  text in the first tab and not of the same one in the second tab or in a
  dialog). Left for later, undecided (Jan, 2026-12-28): compositions aren't
  released.
- **A toast lies over the panel's buttons** for the six seconds it's shown.
- **A response that was stopped because it was bad** can't be rated.
- **Every change of the agent applies at once:** no built-in tool sets
  `requiresApproval`. Tools with a component of their own (text changes,
  translations) ask in it.
- **The user switches languages in the middle of a conversation:** the agent
  keeps to the language of the first message until it's asked for another.
- **A stopped response's output tokens** aren't counted, only its input: the API
  reports them with a response's end, and an estimate from the text would leave
  out the thinking (`agent-tokens-and-cost.md`).
- **`retry_tool_call`** has no path for a property name with a "." (its parent
  is replaced as a whole), and no handle for a server tool's refusal.
- **No other model is asked after a request that the provider declines.** The
  turn ends with a notice, and a declined rewrite fails
  (`plans/features/agent-refusals.md`, built). Left for later (Jan, 2026-12-28):
  Anthropic's fallback (`fallbacks: "default"`), which also needs the calls of a
  response to wait for its end, and OpenAI's refusals, which aren't recognised.
  To decide when the server's log shows declined requests ("The provider
  declined a request").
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
  - **A rewrite of several texts starts without the tool for it.** For case 23
    (two texts by their titles) the routing picks the rewriting skill, the style
    guide and `get_all_page_content` all three times, and never
    `delegate_text_rewrite`, which that skill no longer loads. The model loaded
    it itself in case 23, in a request that only loads: 1.2 seconds and 0.4
    cents. Left as it is (Jan, 2026-12-26): the skill's description doesn't say
    to load the tool with it, which would cost its 725 tokens wherever the
    routing then picked it for one short text.
  - **A start with two reads of the same page.** For "Mach die Seite
    attraktiver." the routing loaded `get_page_structure` and
    `get_all_page_content` in the run `skills-2`, and the model called both in
    its first response: 8,500 and 5,500 characters about the same 28 paragraphs.
    In the run before it got the second alone. The two lines of the tools' list
    don't say that one read is enough. In the routing's checks of 2026-12-27 it
    got one read, then two in all three answers, then one read once and the
    rewriting skill with the style guide twice: its picks differ with every
    press. (A review's second read, for the UUIDs, is gone: the content read has
    what the page shows since 2026-12-27, `agent-page-text-paragraphs.md`. Two
    reads of the whole page are left, this entry's.) In the check after that
    change (`content-read`), the routing picked `get_all_page_content` alone in
    all three answers. One press. In the check of 2026-12-28
    (`routing-leftovers`) one answer of three got both again, and the section
    above the opening hours (case 12) got the structure with `search_text` in
    two of three, where it got `find_paragraphs` before.
  - **A fix of hard texts gets tools beside its skill.** For "Welche Texte
    dieser Seite sind schwer zu lesen? Verbessere sie." one answer of three
    picked `get_readability_issues`, `check_readability_for_texts`,
    `delegate_text_rewrite` and `get_all_page_content` with the readability
    skill, in the check of 2026-12-27 after the content read's line changed
    (`content-read`). In the check before, none of the three did. To watch:
    whether the line's "to find those to change" draws the read where the
    skill's own tool is enough.
  - **`find_paragraphs` is declared and called in no conversation** of any run
    of the model test. Kept (Jan, 2026-12-28); the routing is no longer offered
    it (`agent-routing-leftovers.md`). To look at again when the production
    project's conversations show whether anything uses it.
  - **An answer without a call:** nothing forces one any more. None in 126
    answers, then one in 87 (2026-12-28, `routing-leftovers`): the response
    ended with `tool_use`, and its call's input wasn't a JSON object. It is
    logged. Nothing is loaded then, the agent talks in the interface's language,
    and the request's tokens aren't counted: the route returns no usage without
    an answer.
  - **A change to a selected paragraph from the library gets the tool to write a
    text:** `update_text_fields` (about 920 tokens) in 3 of 3 answers, also
    after the library skill's line said that such a text is changed in the
    library (`agent-routing-leftovers.md`, the check). The sentence stays (Jan,
    2026-12-28). Left as it is: a rare case.
  - **What the model loads after it has read the page** the routing can't know:
    the library's skill for a table that turns out to come from it, a
    paragraph's context. Six requests that only load in the run's 14
    conversations, as before.
  - **The report takes a skill's tools from the run's loads.** After a change of
    a skill's `tools`, its "tools that came with the skills" are the old lists'
    until a run of the model test has the new ones.
  - **A read that the editor runs before the model's first request** was
    measured and not proposed: a second saved, and about nothing in money.
- **A rewrite can add what the text didn't say.** "Etwas lockerer im Ton." made
  "einen Steg in den See" into "springen Sie vom Steg in den See", on a page
  whose rules say not to jump from it (2026-12-28, run `reply-wording`, case 1).
  The model flagged its sentence in the reply and changed it two requests later,
  after it had read the rules. Neither the rewriting skill nor the system prompt
  says that a rewrite keeps to the text's facts; the user sees the new text in
  its approval. Seen once in six runs of the prompt.
- **A code fence around a rewrite's response** would put its closing line into
  the last field's text. Not seen: Claude Haiku 5.5 kept to the format in the
  one response that was read (2026-12-25).
- **The notice of an editor that another tab locks** shows the icon
  `bk_mdi_select_window`. Jan asked for a better one than the first; whether
  this is it was never said.

- **Two E2E specs time out when the whole suite runs, and pass alone**
  (2026-12-26): "clicking a nested field rect activates it, not the enclosing
  block rect" (`diff-approval-grouping.test.ts`: in both runs with other files
  beside it, in none of four alone) and "with Ctrl held, a double click opens
  the block's form" (`features/editable-field/open.test.ts`: in the one full
  run). Both end at the test's 15 seconds, at no assertion. Not looked into. A
  third on 2026-12-28, in a run of the agent's folder: the setup of
  `features/agent/tools/get_all_page_content.test.ts`, which opens seven pages
  at once, at its 30 seconds; it passed alone.

Never tried, only read in the docs or covered by unit specs: reasoning sent back
to OpenAI (no key here), the routing with an OpenAI model now that no call is
forced, a response with an empty text block before a reasoning block,
`redacted_thinking` blocks, and `edits` in a `retry_tool_call` of the model.

Dropped: strict tool use (`strict: true`), which would keep the model from
sending an input of the wrong shape. It wants every key of an object listed, and
the tools it's for (the composition's, `add_paragraphs`) take objects whose keys
aren't known ahead. A request also takes only 20 strict tools. Worth another
look if the transcripts show calls refused for their shape.
