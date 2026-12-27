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
- **axe flags what only developers can change.** On the Strandbad its one result
  is "color-contrast, incomplete" for eight elements: four links of the
  breadcrumb, the page's title, lead and hero image's label, and the label of an
  image in the gallery. On "Anlässe auf öffentlichem Grund" there are ten. axe
  has no violation on either page. They are reported on every page, in the
  "Analyze" panel and in the agent's `get_page_issues` (about 2,000 of its
  result's 2,500 characters, in the run `checks`). Jan (2026-12-27): leave them
  out where they are found, in the axe analyzer, as a feature of its own.
  Proposed the same day, to decide:
  - _What axe offers_ (its `doc/API.md` and `doc/context.md`). A run can be of
    some elements: "axe will test only the elements that match those selectors,
    along with any content inside those elements". A rule about the page as a
    whole then doesn't run (`pageLevel`: "this rule is only applied when the
    entire page is tested"). "All rules have a `cat.*` tag, which indicates what
    type of content it is part of". `incomplete` is what "could neither be
    determined to definitively pass or definitively fail".
  - _By place:_ only the page's content, its paragraphs and its own fields. That
    takes four of the Strandbad's eight.
  - _By kind:_ only the categories whose result depends on what an editor enters
    (`cat.text-alternatives`, `cat.name-role-value`, `cat.tables`,
    `cat.structure`, `cat.semantics`, `cat.language`, `cat.time-and-media`), not
    the design's and the components' (`cat.color`, `cat.aria`, `cat.keyboard`,
    `cat.forms`, `cat.parsing`, `cat.sensory-and-visual-cues`). On the Strandbad
    47 of axe's 91 results are of the first kind, all of them passed or not
    applicable.
  - _Measured on all 80 pages of the German content_ (2026-12-27, the editor's
    analyzers in a throwaway sandbox): axe flags four rules, 741 elements, 729
    of them "incomplete".
    - `color-contrast`, incomplete: every page, 727 elements. 444 outside
      paragraphs and fields (the navigation, the breadcrumb, the header), 283
      inside (the title 79, the lead 78, chart labels 80, image labels 38,
      teasers' dates 6, a composition 2). No page has a contrast violation.
    - `heading-order`, violation: 7 pages, 7 headings, 2 of them in the events
      overview's list, which the template renders. The same 7 pages have
      blökkli's own "skipped levels".
    - `empty-heading`, violation: 3 pages, 5 headings, all of teaser lists
      without a title. Only axe reports them.
    - `frame-tested`, incomplete: 2 pages, an embed's iframe.
  - _What the two filters take of that:_ the 727 contrast elements and the 2
    headings in the template's list. Nothing an editor can change. They leave
    `frame-tested`, which isn't content: to turn off by its id.
  - _What they would take that is content,_ on other pages (from the rules, not
    tested): a contrast violation where the colours are the content's (a
    composition's CSS, which the agent writes; a colour option), and the
    `cat.aria` rules for a missing name (`aria-tab-name`, `aria-dialog-name`, …)
    where the name is an editor's text (a tab of the story, a composition's
    `<Tabs>` or `<Dialog>`).
  - _Recommended:_ both filters, as the analyzer's default, with the
    missing-name rules of `cat.aria` kept and `frame-tested` off, and an option
    for the whole audit (`axeAnalyzer({ scope: 'page' })`). Contrast inside a
    composition stays unchecked: an entry of its own if it turns out to matter.
    The analyzer already takes `exclude` and `runOptions`, so a project can
    narrow it today.
- **The description of `get_page_issues` is long:** about 480 tokens of
  definition when loaded, twice that of `get_readability_issues`.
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
  - **A start with two reads of the same page.** For "Mach die Seite
    attraktiver." the routing loaded `get_page_structure` and
    `get_all_page_content` in the run `skills-2`, and the model called both in
    its first response: 8,500 and 5,500 characters about the same 28 paragraphs.
    In the run before it got the second alone. The two lines of the tools' list
    don't say that one read is enough. In the routing's checks of 2026-12-27 it
    got one read, then two in all three answers (`get_page_structure` with
    `get_page_text` twice), then one read once and the rewriting skill with the
    style guide twice: its picks differ with every press.
  - **A change to a text from the library gets the tool to write it.** For
    "Ändere in der Tabelle bei Styropor …" the routing picks
    `update_text_fields` (914 tokens of definition) three times of three, with
    the library's paragraph selected and without (the check of 2026-12-27). The
    text can't be changed on that page, which the library's skill says in its
    text and not in the line the routing reads.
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
