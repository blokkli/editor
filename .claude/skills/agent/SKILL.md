---
description:
  Reference for the blökkli agent module — AI assistant integrated into the
  editor via WebSocket, MCP-style tools, and streaming LLM providers
---

# Agent Module Skill

The agent module (`src/modules/agent/`) adds an AI assistant to the blökkli
editor. It runs as a sidebar feature where users chat with an LLM that can query
and mutate page content through a tool system.

## Module Structure

```
src/modules/agent/
├── index.ts                    # Module entry: registers feature, aliases, server handlers
├── build/                      # AgentCollector, the tool strip plugin, code generation templates
├── runtime/
│   ├── app/                    # Client-side code
│   │   ├── composables/        # defineBlokkliAgentTool/Prompt, useAgent
│   │   ├── providers/          # agentProvider (the orchestrator), tools, socket, conversation, plan
│   │   ├── features/agent/     # Main feature UI (sidebar panel), the adapter's types
│   │   ├── components/         # Conversation items, markdown, attachments
│   │   ├── helpers/            # Prompts, page context and state, page changes, mock script
│   │   ├── tools/              # Built-in MCP tools
│   │   ├── prompts/            # Built-in prompts
│   │   └── types/              # Tool, conversation, prompt types
│   ├── server/                 # Server-side code
│   │   ├── agent.ts            # WebSocket handler entry point
│   │   ├── route.ts, stream.ts, fetch.ts  # Routing, field edit streams, web_fetch
│   │   ├── classes/Session/    # The agent loop, tool dispatch, the plan's flow
│   │   ├── classes/ConversationLog/  # The messages: append-only entries
│   │   ├── classes/Round/      # One response with its calls and results
│   │   ├── classes/ImageStore/ # The bytes of the conversation's images, by id
│   │   ├── classes/SessionManager/   # Per-peer session management, auth
│   │   ├── classes/FieldStreamParser/  # The format of field edit streams
│   │   ├── providers/          # LLM providers (anthropic, openai, mock)
│   │   ├── system-prompts/, default-system-prompts/  # The definition's type; the built-in sections
│   │   ├── skills/, default-skills/  # The definition's type; the built-in skills
│   │   ├── templates/          # Prompts of the field edit streams
│   │   ├── server-tools/       # In-process tools (load_tools, create_plan, retry_tool_call, …)
│   │   └── helpers/            # The request's head, notes, the prefix guard, the cut, stored state
│   └── shared/                 # WebSocket protocol types, tool results, text edits, the result's cap
└── css/                        # Agent UI styles (partials in css/partials/)
```

## Configuration

```typescript
// nuxt.config.ts
import agent from '@blokkli/editor/agent'

blokkli: {
  modules: [
    agent({
      provider: 'anthropic' | 'openai',   // Required
      models: [                           // Required, at least one
        { name, label, isDefault?, routing?, pricing?, maxOutputTokens?, effort?, images? },
      ],
      allowedFetchOrigins?: string[],     // Whitelist for web_fetch tool
      debugPrompt?: boolean,              // Dev: allow asking about internals
      defaultPrompts?: string[],          // Welcome screen suggestions
      agentName?: string,                 // Defaults to 'Superblökkli'
      enableMock?: boolean,               // E2E: replay scripted replies
      contextCeiling?: number,            // Tokens before a summary (150,000)
      routes?: { agent?, fetch?, stream?, routing? },
    }),
  ],
}
```

## Communication Flow

1. Client gets an HMAC token from the adapter (`getAuthToken('agent')`)
2. Client opens the WebSocket to `/api/blokkli/agent` with it. The server checks
   it before the connection opens (`validateAuthToken` in
   `src/runtime/server/helpers/authToken.ts`, for that purpose only)
3. Client sends page context + the names of its tools. The list is
   capability-filtered (adapter methods, `isAvailable`) but NOT mode filtered —
   every tool is declared whatever the mode, and the server refuses out-of-mode
   calls at execution time. Nor is it filtered by what the user may do: a tool
   that needs a permission checks it in `execute` (below, "Tool System"). The
   server has the definitions itself: each tool file is also built for Nitro,
   stripped to `name`, `description`, `summary`, `category`, `paramsSchema`,
   `modes`, `lazy` and `requiredAdapterMethods`
   (`build/AgentToolStripPlugin.ts`); the JSON schemas are made there
   (`server/helpers/requestHead.ts`)
4. User sends a message → server streams LLM response. Every user message
   carries the live page state (edit mode, language, published, title) plus the
   current selection; the server records them as notes (below)
5. LLM can call tools → server sends `tool_call` → client executes → sends
   `tool_result` → loop continues until final text response

## The Head and the Log

A conversation has a **head** (the system prompt and the tools,
`server/helpers/requestHead.ts`) and a **log** (the messages,
`server/classes/ConversationLog/`). The head is built once, with the
conversation's first message and after a restore; the log only grows. A request
sends both as they are, so each request begins with the one before it: the
provider's cache reads it, and the model can rely on what it saw. The whole of
it: `docs/modules/agent/architecture.md`, "The Conversation's History".

- **Never write something that changes into the head.** The context of a system
  prompt section and of a skill's `getContents` is `StablePageContext` (no
  title, language, status, edit mode); a section can't read the plan or what is
  loaded. What changes reaches the model with the messages.
- **Every tool is declared**, sorted by name. `lazy` tools are deferred where
  the provider can (`capabilities(model).deferredTools`): `load_tools` and
  `load_skills` return a result with `references` (the provider sends them as
  `tool_reference` blocks). What is loaded is read from the log
  (`log.loadedSkills`, `log.referencedTools`), never kept beside it. Each
  reference puts the tool's definition into the model's context once more, so
  neither tool refers to a loaded one again (`ctx.loadedTools`; `load_tools`
  answers `already_loaded`).
- **A server tool's definition is written from nothing of the page:**
  `inputSchema()` gets no context, and `isDeclared` is only for what the site or
  the provider decides (`load_tools`, without a tool to load). The skills are
  the page's, so `load_skills` is declared on every page and takes any name, as
  `load_tools` does: the system prompt lists what there is, and `handle` answers
  for a name that isn't there. A list of names in a definition would make the
  tools, the beginning of every request, differ between pages.
- **The routing request** (`helpers/routing.ts`, `preprocessPrompt`) has one
  system block, kept an hour (`LISTS_LIFETIME`), and the user's words as its
  only message, with a note of what is selected (below). Nothing of the message
  or of the page's state goes into the block: every first message on pages with
  the same skills and tools reads it from the provider's cache. The block has
  what the model starts with (the tools that are always loaded, by name), the
  skills (description, and the lazy tools each loads), the lazy tools
  (`formatToolGroups`, the lines of the system prompt's "Tools to load") and the
  rules to pick by. Tools are sorted by name.
  - It runs at effort `low` where the provider says the model takes one
    (`capabilities(model).effort`). The call of `route_prompt` isn't forced: the
    block's last sentence asks for it. A forced call has no thinking, and the
    model then picks by likeness (seen in the routing's check: the composition
    skill for any section); Claude Sonnet and Opus refuse a forced call from 5.5
    on. `StreamOptions` has no option to force one. Thinking makes an answer
    take about 2 s for 1 s.
  - No answer (no call, or one cut off) is logged with the stop reason and
    returns null, as an error does: nothing is loaded, and the agent talks in
    the interface's language.
  - The rules and the skills' descriptions decide what a conversation starts
    with: check a change with the routing's check ("The Model Test", below).
- **The routing is told what is selected,** as types: the editor sends the type
  of each selected paragraph (`selectedBundles` of the routing request, empty
  when nothing is selected; `agent.route(prompt, selectedBundles)`), and the
  server makes a note of it that follows the user's words (`selectedTypesNote`
  in `helpers/selectionNote.ts`: the types and how many of each, or that nothing
  is selected). No UUIDs and no texts. A provider sends a note with the system's
  authority, so a type that the page's context doesn't name is counted without
  its name. Without `selectedBundles` there is no note. The note's words and the
  block's sentences about it are the ones the model was checked with.
- **The routing loads no tool for what a message comes with**
  (`COMES_WITH_THE_MESSAGE` in `helpers/routing.ts`: `get_selected_paragraphs`).
  The conversation's model calls a tool that was loaded for its message: a
  request for the selection it already has (seen in the model test). A new tool
  that returns what a note says belongs there. `LEFT_TO_THE_ASSISTANT` beside it
  has the tools that the routing picked and the model never called
  (`find_paragraphs`), and the one that the model takes only on the user's word
  (`mark_translations_up_to_date`, picked for a message that asked for a
  translation): the model can still load them.
- **Notes** (`{ type: 'note', text, data? }`) are what the editor observed: the
  editor's state (`helpers/pageStateNote.ts`), the user's language
  (`helpers/language.ts`), the selection (`helpers/selectionNote.ts`), the
  user's changes (`helpers/pageChangesNote.ts`), a response that was stopped or
  cut off and a turn that the server ended (`helpers/notes.ts`). A provider
  sends a user message's notes as one system message after it where the model
  takes one, else as `[text]` in the message. `data: true` marks text from the
  page (the title): always text of the user message.
- **The language the agent talks in is named, in a note**, never in the system
  prompt (which is the same for every conversation) and never left to the model
  to infer: it then follows the page's texts. The routing request
  (`helpers/routing.ts`) finds the language of the conversation's first message,
  the client sends it with `start` (`userLanguage`), and the server tells it
  with the editor's state (`settledLanguage`: that one, or the settled one, or
  the interface's). `LogEntry.language` records it; `log.language` is the last
  one told. The section `talking` says to keep to it. Its words and the note's
  are the ones the model was checked with: change them only with a new check
  ("The Model Test", below).
- **The prefix guard** (`helpers/prefixGuard.ts`) compares each request with the
  one before it. With `enableMock` (the dev server, E2E builds, the unit spec) a
  rewrite throws; elsewhere it's logged. `Session/index.spec.ts` runs the loop
  without a browser and asserts that no request rewrites anything.
- **A provider says what it can do** with a model: `capabilities(model)`
  (`deferredTools`, `systemMessages`, `thinking`, `outputTokens`, and `effort`
  for a request that sets one by itself, the routing's). Anthropic reads it from
  the model's name, OpenAI can do none of it, the mock does the first three.
- **The cache's breakpoints:** a block of the system prompt with a `cacheHint`
  (a lifetime: `HEAD_LIFETIME` in `helpers/agentPrompt.ts`, an hour) and the
  last message (five minutes, `withCacheBreakpoint`). A longer lifetime can't
  follow a shorter one, and a request takes four at most. The provider writes an
  entry only where a breakpoint is, and a read finds only such entries: a part
  that conversations share is read from the cache only when a breakpoint ends it
  (Anthropic's prompt caching page, read 2026-12-30). A hint is no part of what
  the guard compares or the head's hash. A usage turn says how much was written
  for an hour (`cacheCreation1hInputTokens`); `usageCost`
  (`app/helpers/requestUsage.ts`) prices it (`pricing.cacheWrite1h`, else twice
  the input's).
- **A request's output limit** is `outputLimit(model, capabilities)`
  (`server/helpers/models.ts`): the model's `maxOutputTokens` from the config,
  else the provider's `outputTokens` (64,000 for Claude from 4.5 on), else
  16,384. The loop, the summary and the field edit streams use it. Thinking
  counts towards it, and a limit above the model's own fails the request: never
  raise the default for a model that isn't known.
- **A request's effort** (`StreamOptions.effort`) is the model's `effort` from
  the config, or nothing: then the model's own default applies, which differs by
  model. The loop and the summary send the same one (`Session.effort`: another
  level can miss the cache of the messages), a field edit stream its model's,
  the routing request always `low`. It isn't part of the head: the provider's
  check of a reasoning block compares the system prompt, the tools and the
  messages, not the request's settings.
- **The model's reasoning** is a block of its response:
  `{ type: 'reasoning', provider, block }`, where `block` is the provider's own
  block as it was received (Anthropic's `thinking` and `redacted_thinking`,
  OpenAI's reasoning item). Never read or change it: the provider checks that it
  comes back as it was, after what it was produced after. A provider sends back
  only its own, in place. `Round` leaves out reasoning that nothing follows.
  - `StreamOptions.thinking` asks a model with the `thinking` capability to
    think (`Session.thinkingFor(head)`: the same for the loop and the summary,
    since another setting misses the cache). `strict` (with `enableMock`) makes
    reasoning after a changed beginning an error on every model
    (`prefix_mismatch_behavior: "error"`, a beta header).
  - `log.forgetReasoning()` leaves the reasoning of every response so far out of
    what is sent (`log.sentBlocks(entry)`, `reasoningFrom` in the stored state);
    the entries keep it. Called when a restored conversation gets another head,
    and when the provider refuses the reasoning (`RefusedReasoningError`, which
    a provider makes of its API's errors about a reasoning block;
    `Session.dropReasoning`: then also `guard.stripped()`, and one more request
    where `enableMock` is off).
  - `providers/anthropic.ts` exports `buildRequest`, `streamEvents` and
    `streamError` for its spec, which feeds real stream events through the SDK's
    `MessageStream`.
- **A refused call can be made again with changes** (`retry_tool_call`,
  `server/server-tools/retry_tool_call/`). The loop offers it (`refusable` in
  `Session`): an error result of a call of one of the page's tools, with an
  input over 2,000 characters (`offer.ts`), gets a line that names a handle
  (`r<n>`), and its block keeps `refused: { handle, call? }`
  (`ToolResult.refusedAs`). Never for a call that the user stopped, nor for one
  that the tool denied (`ToolResult.denied`, from a tool's
  `{ error, denied: true }`): no change of the call can fix that.
  - The tool answers with a call instead of a result
    (`ServerToolAnswer = ServerToolResult | { call }`): the loop then makes that
    call with every check a call of the model gets (mode, shape, approval). No
    other server tool does that.
  - `changes.ts` (`changedInput`) applies `set` (by path) and `edits` (text
    inside a string property, through `shared/textEdits.ts`, which
    `edit_composition` uses too) to a copy: the logged input never changes.
  - The log finds the call by its handle (`log.refusedCall`): the `tool_use` the
    result answers, or `refused.call` when a retry made the call. Handles are
    numbered by `log.refusedCount` plus the round's (`round.refusals`);
    `refusedBefore` (stored) counts those from before a cut, whose calls can't
    be retried.
  - The description, the parameters' descriptions and the hint (`offer.ts`) are
    the words the model was checked with: change them only with a new check.
- **Entries leave the log in two ways only:** a retry or an edit removes the
  conversation's end (`log.truncateFrom`), and the cut replaces all of it by a
  summary (`log.cut`, `helpers/cut.ts`, `Session.summarise`). The cut comes when
  the last request took more than `contextCeiling` (the provider's count, kept
  on the response's entry as `contextTokens`) and more than twice the
  conversation's first request. It asks the model for the summary with the same
  head and one more message (the guard `compare`s it, without making it the
  request before the next), then loads again what the log had loaded. A failed
  or stopped summary leaves the log as it was. The client marks the messages
  before it (`summarised`): no retry or edit for them.
  - In the middle of a turn, the user's message that the model works on stays:
    as an entry of its own after the summary's (`log.cut(blocks, open)`), never
    as blocks of it. The summary's entry is `harness`, and the next cut of the
    turn looks for the message in `log.userPrompts`: text of the user in a
    `harness` entry is lost with the second cut. The entry has a new id that the
    client isn't told, so no retry names it.

## Images

The conversation holds references, never bytes: an `image` block
(`{ type: 'image', id, width, height }`), whose `id` is the SHA-256 of the JPEG.
The behaviour, and where an image is lost: "Images" in
`docs/modules/agent/architecture.md`.

- **In the editor,** `agent.images` (`app/providers/imagesProvider.ts`) is the
  only place that has bytes: `attach(file)` makes an attachment of a file
  (`helpers/images/prepare.ts`: scaled, always encoded again), `url(id)` is what
  a component shows (null: no longer there), `uploads()` what the server gets,
  `keep()`/`load()`/`remove()` the browser's database
  (`helpers/images/store.ts`; the conversations admin deletes from it too). A
  new way to delete a conversation deletes its images, once the backend has
  deleted it. Anything that goes wrong there counts as "not there", never as an
  error of the conversation. The bytes are read before the message is sent, so
  `runPrompt` checks after it whether the user stopped.
- **On the server,** the session's `images` (`classes/ImageStore`) has the bytes
  of what the log names. They join it when the message is recorded, not before:
  a summary in between keeps only what the log needs. A successor starts empty,
  a restored one with what came before it.
- **On their way** they are messages of their own (`image`,
  `session.receiveImage`), ahead of the `start` or the `restore_conversation`
  that names them: together they can be more than a message may have
  (`MAX_SOCKET_MESSAGE`). Both take what has come (`takeReceivedImages`), also
  when they are refused.
- **A provider** gets them as `StreamOptions.images` and puts them where the
  block is; the mock throws when one is missing. Nothing that is logged, stored
  or shown in the transcript has bytes: a new place that copies a request leaves
  them out.
- **A lost image** is recorded on its entry (`LogEntry.lostImages`), and
  `sentBlocks()` sends a sentence in its place, for good. `log.loseImages()`
  also forgets the reasoning so far. Only a restore calls it: within a session
  the bytes don't go missing. A message that comes without the bytes (the retry
  of an old one) is recorded with its images lost.
- **`takesImages(models)`** (`shared/models.ts`, read by the editor and the
  server) is whether the default model may get images (`images: false`).
- `Attachment` (`app/types`) is a text or an image. A text attachment goes into
  the message's words (`promptWithAttachments`), an image beside them.
- Limits, in `shared/types.ts`: `MAX_MESSAGE_IMAGES`, `MAX_IMAGE_DATA`,
  `MAX_CONVERSATION_IMAGES` and `MAX_CONVERSATION_IMAGE_DATA` (over these two,
  the conversation asks for a summary). They are counted as a request sends the
  images, so one that two messages have counts twice (`Session.imageRoom`). When
  the summary fails, what is over the limit is lost: the server never has more.

### A tool's result with images

A query tool returns pictures beside its result: `QueryResult.images`
(`{ source: Blob | HTMLCanvasElement, name? }[]`, `app/types`).
`take_screenshot` is the only one that does. They are images of the conversation
like the user's, so all of the above holds; what is their own:

- **The editor** (`toolsProvider`, on a call that succeeded): `attach` each
  (`MAX_RESULT_IMAGES` at most; none when `agent.images` isn't available),
  finish the tool's item with them (`images` on the item, drawn below its row
  through `Attachment`), keep them in the browser's database, then the `image`
  messages and the `tool_result` that names them, with no `await` between the
  two. A prompt's pre-seeded result has none (`runForPrompt`).
  `conversationImages()` (`app/helpers/attachments.ts`) reads the tool items'
  too, so a restore loads and sends them.
- **The block** is `GenericToolResultBlock.images` (`shared/types.ts`,
  `ToolResult.withImages` in `shared/toolResult.ts`): references, and
  `lost: true` on one whose bytes aren't sent. An error result never has images:
  a provider may refuse one, and the entry would fail every later request.
- **A provider** sends such a result as a list: per image a line `Picture N:`
  and the image (or the lost image's sentence), then the result's text
  (`server/helpers/images.ts` has the line). `references` win: a result has one
  or the other. OpenAI's shape (`function_call_output` with `input_image`) has a
  spec and was never sent to a model.
- **The room** is taken when the result arrives (`Session.withImages`): the
  bytes that `receiveImage` staged, then `imageRoom()` less what the round's
  earlier results took. A picture without room is lost, and the loop asks for a
  summary before its next request (`needsImageRoom`), which `overCeiling()`
  alone wouldn't: it looks at the bytes only when a message comes. Not when the
  log has no image outside the user's open message: a summary frees nothing
  then. A summary that was only asked for room and fails doesn't end the turn
  (the picture is recorded as lost already), and the need is the turn's: a new
  message starts without it, since the turn may have been replaced meanwhile.
- **A lost image is recorded on its entry by its id** (`Round.record`), as for a
  message. So a picture that two results of one response have is lost in both
  when only the second found no room.
- **A summary or a removed turn** leaves bytes that nothing names: `summarise`
  calls `images.retain` after the cut, as a new message does.
- A result for a call that isn't open (after a stop's timeout, after a new
  conversation) still takes what was staged, so nothing stays staged.

## Screenshots of the Page

`take_screenshot` (`app/tools/take_screenshot/`, a lazy query tool for every
mode) returns pictures of the page as a visitor sees it. What it does for the
model and the user: "Screenshots of the Page" in
`docs/modules/agent/architecture.md`. Its parts, in `app/helpers/screenshot/`:

- `sheet.ts` (pure): the devices, how many screens fit a picture (`MAX_EDGE`), a
  sheet's size and each screen's place in it.
- `resultText.ts` (pure): the result's text. Not named `describe`: the strip
  plugin would keep an import of that name in the server's build.
- `capture.ts`: the browser's part. `canTakeScreenshots()` is whether the
  browser has the API; `takeScreenshots()` loads the page's preview (the
  editor's address with `blokkliPreview` in place of `blokkliEditing`) in a
  frame and draws it.

The tool's description, its summary, the result's sentences and the composition
skill's step are the words the model was checked with ("The Model Test", the
conversation "Looking at the page").

**The capture uses "HTML in canvas"** (`<canvas layoutsubtree>` with the frame
as its child, `drawElementImage`; Chromium 157 and later). What the trial found,
and the code keeps:

- The canvas is in the document while it's drawn: fixed at 0/0, `opacity: 0`,
  behind everything, inert. An element that isn't rendered isn't painted, and
  one that is entirely outside the window (`left: -10000px`) gives a blank
  picture without an error.
- The frame is as tall as the device's window, never as the page: a `vh` in the
  page's CSS grows with the frame.
- A paint only happens in a tab in the foreground: `requestPaint()` and the
  `paint` event, with a timeout that becomes the error about the background tab.
- Never remove the canvas inside the `paint` event: the browser crashes the tab.
  It's removed later (`setTimeout` in `finally`).
- A frame of the same origin only. A frame that ends up elsewhere (a login) is
  an error. Inside it, the browser leaves out what the page may not read: an
  image of another origin without CORS, a frame of another origin. They are
  counted (`fromElsewhere`), and the result says so. The capture never sets
  `crossOrigin` on the frame's images itself: Chromium then asks for the image
  again with CORS and gets the cached answer without the header, so an image
  that the editor's page has loaded breaks (seen with Rokka's images). A site's
  images need the attribute from the start.
- A `<canvas>` of the page (a chart that ECharts draws on one) was drawn in one
  case and blank in others in the first trial. Not tried with the tool, and the
  result doesn't count them. SVG is drawn.
- The page is measured once it holds still: the preview says that it has loaded
  its state (`data-bk-preview-ready` on `BlokkliProvider`'s element, which also
  tells an empty page from one that still loads), then the height has to stay
  the same, and per screen the images, the fonts and the animations are settled
  (animations are finished, not waited for).
- The frame's scrollbar is hidden, or a desktop's picture is 15 px narrower than
  its window. The scroll is corrected after the page settled: a lazy image above
  moves everything.
- A picture has the window's CSS pixels whatever the screen's pixel ratio.
- One deadline for the whole call (20 s, below the 30 s that the server waits
  after a stop): the sheets that are done are returned, with what is missing
  named in the text.
- A device can have no picture of what was asked for while another has one: a
  paragraph that isn't rendered or takes no space at its width, a `skip` past
  the page's end there (`NotOnDevice`). The call returns the others' sheets and
  the reason (`notTaken`), and fails only when no device has a picture.
- A screen lists a paragraph by the part of it that the window has
  (`partInScreen`): not one beside the window (the next slide of a carousel),
  nor one that keeps its place and isn't drawn (`isDrawn`: `visibility: hidden`,
  or an opacity of 0 on it or on an element around it, as the images under the
  one that a slider shows). The paragraph that was asked for is listed either
  way, and its line says that it isn't drawn (`ScreenParagraph.hidden`). On the
  jubilee page, the chronicle's five unseen images were half of a sheet's text.

**A paragraph is found in the preview by `data-bk-uuid`**, which a field puts on
its blocks there, and the composition's renderer on the paragraphs it places
(`CompositionNodes`). A paragraph type that renders nested paragraphs without a
`<BlokkliItem>` doesn't mark them: such a paragraph "isn't on the page as
visitors see it" for the tool.

The tool is refused when it runs (`denied: true`) in a browser without the API
or without `crypto.subtle`; `isAvailable` is only `takesImages(models)`, which
the site decides. The composition skill reads `takesImages(models)` inside
`getContents`, never at the module's top: the build's `agent-server` imports the
skills, so `models` isn't initialised yet when a skill's file loads (the server
then fails to start).

The API: [the explainer](https://github.com/WICG/html-in-canvas). What a model
sees of a picture: Anthropic's
[vision guide](https://platform.claude.com/docs/en/build-with-claude/vision).

Tests: the helpers' specs, `build/AgentToolStripPlugin.spec.ts` (the stripped
tool imports nothing of the browser's),
`test/e2e-drupal/features/agent/tools/take_screenshot.test.ts` and
`features/agent/screenshot.test.ts` (the `agent-e2e-testing` skill).

## What a Client Can Make the Server Hold

Everybody who can reach the site can reach the WebSocket, and on a public
sandbox everybody gets a token. So nothing a client sends may grow without a
limit:

- **No token, no connection:** `upgrade` in `server/agent.ts` answers 401.
  `shared/connection.ts` has how the token travels. A browser doesn't tell a
  page why a connection didn't open, so the client then asks the same route with
  a plain request (`TOKEN_HEADER`: 401 or 426), and stops trying after a 401.
- **A message:** `MAX_SOCKET_MESSAGE`, set in `server/plugins/socketLimit.ts`
  for all of the app's WebSockets. The server refuses a larger one by its size,
  before it reads it.
- **A conversation:** its images (above), the user's text (`MAX_PROMPT_LENGTH`,
  which the editor checks first), the reason for a rejected plan
  (`MAX_PLAN_REASON`, which the panel cuts to) and all of it
  (`MAX_CONVERSATION_LENGTH`, for one whose requests always fail and that so
  never reaches its ceiling). Its stored state has to fit into one message, or
  it can't be opened again.
- **What it doesn't read:** `send()` (`server/helpers/socket.ts`) ends a
  connection that leaves more than 32 MB unread.
- **The connections** are the web server's to limit (the sandbox: 20 WebSockets
  per host, in `.ddev/nginx_full/nginx-site.conf`; the requests to the other
  routes don't count).
- **Node and Bun only:** the browser opens a connection only when the server
  answers with one of its protocols. `ws` and Bun do that by themselves, Deno
  doesn't.

A new message or a new store in the session needs its own limit.

## Field Edit Streams

`delegate_text_rewrite` streams its texts from a request of its own
(`server/stream.ts`, server-sent events), in the format of
`classes/FieldStreamParser`.

- **The request's two parts** (`server/templates/`, `resolveTemplate`): the
  system prompt has nothing of the page (the template's `system`, the writing
  rules, the format: `OUTPUT_FORMAT`), the user's message has the fields
  (`fieldsBlock`) and then the template's `task`. The rules are the text of the
  skills that name the template (`streamTemplates`), or else the template's
  `defaultInstructions`. `templates/index.spec.ts` has the rule: text from the
  page (a field, the flagged passages, a context) never goes into the system
  prompt.
- **A translation is made from the source language.** While a translation is
  edited (`translating`), a field has the translation, so for the template
  `translate` the tool loads the texts in the host's source language
  (`loadTextFieldValuesForLanguage`, as `auto_translate_paragraphs` does) and
  the request's fields have those (`ResolvedField.sourceValue`,
  `sourceTexts.ts`). The diff is against the field's own text. Both languages
  are the editor's (`sourceLanguage`, and the edited one in place of the model's
  `targetLanguage`), sent as codes and named by the template. Outside a
  translation, or without the adapter method, the field's own text is translated
  into the language the model names.
- **The translation there is goes along, and stays where it is right.** A field
  that is translated already has its translation in the request too
  (`requestField` in `sourceTexts.ts`, `FieldInput.translation`), in a block of
  its own after the fields (`translationsBlock`). Not a text that equals the
  source language's: such a field isn't translated yet. The template tells the
  writer to leave out a field whose translation still says what the text in the
  source language says, to write anew one that is outdated, incomplete or in
  another language, and to use the translations' names: a page's name is also
  where a translation can't change it (the path, a notice, another page). It was
  first told to take only the names and to write every text anew: the small
  model copied 29 of 30 right translations word for word, so the template asks
  for what it does. A wish for another wording is a `rewrite`, which the tool's
  description says. The model test's cases 29 to 31 check these words.
- **The result says how many fields the writer left as they are**
  (`unchangedFieldsMessage`): those that a complete response left out, and those
  it wrote with the text they had. The result names the fields that changed, and
  without a word about the others the model read the page again.
- **Whether a text changed is decided against what is stored**: the
  `rawOriginalValue` of the field's override (`useEditableFieldOverride`). A
  field that nothing shows while the page is edited (the caption of a slider's
  image that isn't the shown one: no element, no mapped prop) has an override
  that previews nothing and still has the stored value. It once had an empty
  one: the writer's unchanged text was offered as a change and counted as
  accepted (`rewrite-not-shown.test.ts`).
- **The conversation's model is told what the writer has** (the tool's
  description, and its `instruction`): the fields' texts and the site's writing
  rules. Before that, six of seven instructions repeated the style guide.
- The templates' texts, the format's and the tool's are the words the writing
  model (the small one) was checked with: check a change with the model test's
  cases 22 and 23, and read `streams` in their files.

- `server/helpers/fieldStream.ts` (`fieldStreamEvents`) makes the route's events
  of the model's stream, and has the spec. The route only checks the request and
  writes them.
- With `enableMock`, the route ends a request with one more event, `record`
  (`FieldStreamRecord`: the system prompt and the message as the model got them,
  and the response's text). The editor keeps them with the conversation
  (`conversation.streams()`, emptied with a new conversation, not stored), and
  the test seam returns them (`__BLOKKLI_AGENT_TEST_GET_STREAMS__`): the model
  test's files have them as `streams`. Never without `enableMock`: the record
  has the site's prompts.
- A field that was written in full ends with its whole text (`field_end`'s
  `value`), and that is what the editor keeps. The deltas are what is shown
  meanwhile: the last one still has the line break before the next marker.
- A response that ends early ends in the middle of a field, which then gets no
  `field_end`: at its output limit (`done` says `cutOff`), or since the request
  fails (`error` in place of `done`, whether the provider reports the error or
  its stream throws).
- In the editor (`useFieldRewriteStream`, `ended()`) every field of that request
  that isn't `done` becomes `cut_off` or `failed`: not offered, shown as it was.
  A stream without `done` or `error`, or one whose connection breaks, has
  failed. The approval says how many (`NoticeBubble`), the result names them to
  the model (`unfinishedNotes.ts`), and a rewrite without a complete field
  fails.
- An end of a stream that isn't the response's own must never close the field
  that was being written: its text would be offered as complete.
- A request that the provider's safeguards declined (`stop_reason: 'refusal'`)
  ends with `error` too, with `refused: true` and what it took (`usage`): the
  open field stays open, and a request declined before any output isn't "no
  changes". The editor (`refused` of `useFieldRewriteStream`) then says that the
  provider declined (`agent-rewrite-refused`), and the model is told not to make
  the call again (`refusedFieldsMessage`): the same request would be declined
  again.
- A complete response leaves out the fields that need no change, so a field
  without an event means "no change". That only holds for a response made of
  edits. Two ways it meant a change that the field doesn't get, both told to the
  model (`unfinishedNotes.ts`) and never reported as "no changes":
  - `done` says `unusedText` when the response had text that became no edit of a
    field of the request: no marker at all, a field's text without its mode, a
    search without a replacement (the parser's `unusedText`), or an edit of a
    field that wasn't asked for (`ofFields`). The fields without an edit are
    then `unread`. What a response says before its first field doesn't count.
    The dev server logs such a response's text: nothing else has it.
  - A patched field of which no edit found its text is `unmatched`
    (`applyOperationsTraced`). One with some edits that did is offered, and the
    result says how many didn't (`FieldState.unmatched`). A new way for the
    parser or the editor to drop a part of a response has to count here.
  - `update_text_fields` does the same for the model's own operations
    (`update_text_fields/operations.ts`): its result names each that found
    nothing by its place in the call (`operations.3`), and a call that changes
    nothing because of them fails.
- The readability retries (`fix_readability`, `readabilityRetryLoop`) ask again
  for the fields that are still hard to read. A field's state keeps the text of
  the attempt before (`attempt`); a retry that has no new text for it (left out,
  cut off, failed, `unmatched`) falls back to it (`keepAttempt`) and settles the
  field, so no retry asks for it again. Without `settled`, a field the model
  leaves out costs a request per retry, up to ten.

## Tool System

Tools use an MCP-inspired pattern with Zod schemas for parameters.

- **Query tools** (`category: 'query'`): Read-only, execute immediately
- **Mutation tools** (`category: 'mutation'`): Return an action that is applied
  at once, or after the user's approval with `requiresApproval: true` (no
  built-in tool sets it). The model's result is built in one place
  (`buildMutationResult` in `app/helpers/mutationResult.ts`), which the test
  cases' `runAgentTool` uses too. An action's `after` adds to the result once
  the change is saved, from the page as the change left it
- **Lazy tools**: Loaded on demand via `load_tools` (or a skill's `tools`) to
  keep context small; declared from the first request, deferred
- **Interactive tools**: Render Vue components for user interaction (e.g., diff
  UI for batch rewrites)
- **The page's checks are two tools.** `get_page_issues` is the report: it runs
  every analyzer of the editor (`app.analyze`), the on-demand ones on the raw
  page (`ui.isAnalyzing`, as "Analyze Page" does), and returns what they flag
  with the paragraph and field of each target (a field of the page itself has no
  paragraph; a node without a target is in the paragraph of its `uuid`; a target
  in a paragraph that a field in proxy mode doesn't show is in that paragraph,
  by its mark, see the read below). The run is a helper
  (`app/helpers/pageChecks`: `runPageChecks`, and `report.ts`, which makes the
  result without the DOM), since the composition's write tools use it too: they
  return what the checks flag in the composition they wrote (`issues`, by
  `after`), an edit only what it brought (`known`: the keys of the run before).
  It treats every analyzer alike: what axe leaves out (the site's template and
  design, a rule that another analyzer of the page covers: the order of
  headings, a missing alt text, and an element that the site takes out of the
  analysis with `bk-skip-analyze`, such as an empty field's that only the editor
  has) is the axe analyzer's own (`analyzers/helpers/axeScope.ts`,
  `analyzers/axe.ts`). So a finding that two analyzers have is fixed where it's
  made, not in the report. `get_readability_issues` is the start of a fix: the
  flagged texts by field, from the readability provider, for
  `delegate_text_rewrite`. A review reads the first (`get_all_page_content`'s
  line names it), the readability skill the second.
- **One read has what the page says** (`get_all_page_content`): every paragraph
  by its field, with its stored text (`text`). What it shows is `rendered`, only
  on a paragraph that shows more than that text: one with a reference field (a
  teaser's page, an image's alt text, a link's address), one without a text of
  its own, and one whose element shows a word that none of its own texts has
  (`showsMoreThan`: a teaser list below its title, a date or a notice's label
  from an option, a fragment's content, and a text whose words the backend
  changes while it renders). Words only, each text node by itself, without
  regard to case, order and soft hyphens; no image and no link's address, since
  a stored target and a rendered address differ by site. So a paragraph without
  `rendered` shows the words of its `text` and no others, which the tool's
  description tells the model. `page.rendered` is the page outside its
  paragraphs. `text` is always the stored value: what is rendered has its own
  name and never stands where a text can be copied into a field.
  `app/helpers/rendered` makes it (`renderedText`: an element as Markdown,
  without the paragraphs inside it; `markdown.ts` is the conversion, with its
  rules for tables and images: an `<img>` is its alt text, and so is an element
  with `role="img"` its `aria-label`, without what is inside it, as a screen
  reader gets it. A chart is such an element around its drawing, and the label
  has its values. A heading or a link that shows nothing to read is its
  `aria-label` as well: a list's default title that the editor draws as a
  placeholder, a link around an icon. Not a control: a button's name is no
  content). `hidden` is the editor's mark for what visitors don't see
  (`data-bk-is-muted`). A paragraph that a field in proxy mode doesn't show
  (`RegisteredField.isPager`, `pager.getShown`) has the band's page as its
  element: what it shows is what is rendered of it out of sight, found by
  `NOT_SHOWN_ATTRIBUTE` (`#blokkli/helpers/notShown`; the editor renders a
  field's other blocks, a field's slot its own), and the paragraphs inside it
  have the mark too. `notRendered` is one that nothing renders: a slot that
  renders only what it shows, or a nested slot that renders its blocks without a
  `<BlokkliItem>`. In the structure view every element is a proxy: no
  `rendered`, and a `note`. There was a second read of the rendered page as
  Markdown (`get_page_text`): it had no UUIDs, so a review read the page twice.
- **The mark of an outdated translation is the user's to clear.** The editor
  marks a paragraph's translation when its text changes in the page's source
  language, and nothing that writes a translation clears the mark (Drupal's
  `bulk_update_field_values` and `bulk_translate_field_values` only set it): a
  person says that a translation is up to date. So the agent sees the mark
  (`translationOutdated` in `get_all_page_content`), is told after a translation
  which of the request's paragraphs are still marked (`stillOutdatedMessage` in
  `app/helpers/outdatedTranslations.ts`, in the results of
  `delegate_text_rewrite` with `translate` and of `auto_translate_paragraphs`,
  not while the user rejected a text), and clears it with
  `mark_translations_up_to_date` once the user asks for it. The tool's
  description and the note say that it never does so by itself: a cleared mark
  can't be found again. The model test's cases 31 and 32 check these words.
- **An outdated translation is the writer's, not the translation service's.**
  `auto_translate_paragraphs` translates every text of the paragraphs it is
  given anew (`needsAutoTranslation`: only a text by key is left when it is up
  to date), and the writer keeps what is still right. With the mark in the read,
  the model gave the marked paragraphs to the service, whose description named
  outdated translations. The description now says what the service replaces,
  that it is for paragraphs without a translation, and that a paragraph with one
  goes to `delegate_text_rewrite` with `translate`, also when the user asks to
  translate it anew. A first wording said that the service "translates every
  text anew": asked to translate a page anew, the model gave it every paragraph.
  So the description doesn't say of the service what a user may ask for. Cases
  29 and 31 check it.
- **The source language's texts are a tool of their own**
  (`get_source_language_texts`). Every other read returns the language that is
  open, so in a translation the model couldn't say what the source says, nor
  whether a translation still says it, without having the writer translate anew.
  The tool loads both languages with the adapter, as the editor's translation
  views do, and pairs them per field (`pairTexts`, with
  `getValueTranslationState()`: a field without a text of its own in the
  language is `untranslated`). Not in the mode `editing`, where the page is open
  in its source language; a read-only editor can have either open, so the tool
  says itself when there is nothing to compare with. Its description is two
  sentences: the result's fields say what they are. The routing also picks it as
  the read of a translation that is made anew, in place of
  `get_all_page_content` and at the same size. The model test's case 33 checks
  it, cases 29 and 31 what it does to a translation.
- **A call of `ask_question` has one to four questions**, a decision each. A
  question has a `header` (two or three words: the card's title, and what stands
  for the question in the conversation's row once it's answered) and is itself
  text in the card, plain and with its line breaks: the model has no other place
  for what it found, since nothing else of its turn is shown. The card shows a
  question at a time ("Back", "Next", and "Confirm" at the last), and on the
  page the paragraphs that the question in view names (`paragraphUuids`). The
  result is `answers`, one per question in their order (`null` when the user
  rejected the card), and `label`, the row's lines. Several `ask_question` calls
  in one response also work, as cards one after the other.
- **A question's option has no id:** the model writes a label, and a description
  where the option needs one, and gets the picked label back (`selected`; a list
  where several can be picked; an answer that the user typed is `ownAnswer`,
  with `selected: null`). The card keys its inputs by position, and `execute`
  refuses two options with the same label (`ask_question/answer.ts`). The
  description is there so that the model doesn't explain the options in a text
  before the call: the tool's description says so. Its words and the option's
  parameter descriptions are the ones the model was checked with.
- **The model learns a result's fields from the tool's description and from the
  result.** A result schema's `describe()` isn't sent (the server gets the tool
  stripped): name a field so that it says what it is.
- **A permission is checked when the tool runs**, never with `isAvailable`
  (which is for what the site has): the tools are the head's beginning, and a
  list that differs by user is shared by nobody in the provider's cache. The
  tool returns `{ error, denied: true }` (`ToolError`), first thing in
  `execute`; the editor sends `denied` with the `tool_result`, and the server
  records it without a retry offer. The composition tools are the example
  (`writeDenied`); `app/helpers/index.spec.ts` has the rule for the tools the
  editor names.

After a call, the editor scrolls to what the tool read (the first of its
`affectedUuids`) or changed (which it selects), so that the user can spot it:
nothing scrolls when a fifth of it is in view (`inView: 'some'`; `ScrollInView`
in the editor's events). Every scroll of the agent's asks for that, also one
that a tool's component or the panel makes: a new `scrollIntoView` or
`scrollSelectionIntoView` in the module passes it too.

Built-in tools are in `runtime/app/tools/`. Projects can add custom tools in
`blokkli/tools/*.ts` using `defineBlokkliAgentTool()`.

## Plan System

For complex tasks, the agent creates multi-step plans with labeled steps. The
user approves or rejects the plan before execution. A step's description is what
the user approves, not a note of the model to itself: `create_plan`'s schema and
the `plans` section of the system prompt say so, in words that were checked with
the model. State is managed in `server/classes/Session/index.ts` and shown via
the Plan UI component (`Panel/Plan`; the styleguide's entry "Plan"). The plan's
tools are always declared and refuse a call that doesn't fit (a second plan, no
open step); the model reads the plan's progress from their results, not from the
system prompt.

The system prompt says when to make a plan, not how one runs: that is
`PLAN_RULES` (`server/helpers/plan.ts`), which the model reads with the plan's
approval (`PLAN_APPROVED`, `create_plan`'s result) and with a running plan after
a summary (`planProgress`). Few conversations have a plan, and every one begins
with the system prompt.

**A plan that waits** is answered on its card only (`Panel/Plan`: "Accept plan",
or "Reject" with a field for what should change). The input's row of buttons
isn't rendered meanwhile (`planAwaitsAnswer` in `Panel/index.vue`: the plan
waits and the agent works, so not while the connection is lost).

- `plan_reject` has an optional `reason` (`MAX_PLAN_REASON`);
  `waitForPlanApproval()` resolves with a `PlanAnswer`
  (`{ kind: 'approved' | 'stopped' }`, or `{ kind: 'rejected', reason }`).
- With a reason, `create_plan`'s result has it and says to make a new plan from
  it, whatever is left to do (`PLAN_CHANGES`): after "Reject", the page doesn't
  change without an approval. That is why `create_plan` takes a plan of one
  step. Without one, the result says so (`PLAN_REJECTED`) and ends the turn
  (`endsTurn`): no request follows, since the model could only ask with options
  that it guesses.
- Either way, the response's calls after the plan aren't made
  (`cancelsLaterCalls`, `PLAN_CALL_NOT_MADE`): the loop reads a response's later
  blocks only after the user's answer.
- **A step is completed after its calls succeeded.** The model sends a step's
  calls and `complete_plan_step` in one response, and the loop makes them in
  their order. The completion is refused when a call before it in that response
  failed (`ctx.callFailed`, `STEP_CALL_FAILED`), and when the step has no call
  that succeeded (`stepHasWork`, which a read sets too).
- The `plan_update` that takes the plan back has `rejected: { reason }`: the
  panel adds its notice (`plan_rejected`, with the reason) on that message, not
  on the click, which may never reach the server.

## System Prompts

Assembled once per conversation from weighted sections in
`runtime/server/default-system-prompts/`, by their `scope`: the `site` ones
first (written from nothing of the page), then the `skills` one (the list of the
page's skills), then the `pageType` ones (the page's type, not which page it
is), then the `page` one:

| Scope      | Sections, in order                                                                                                                                                                                                                      |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `site`     | `role` (who the agent is, for whom), `page-structure` (the tools' terms), `editor` (the notes, the edit modes, the history), `work`, `plans` (when to make one), `talking`, `limits`, `available-tools` (the list of the tools to load) |
| `skills`   | `available-skills`                                                                                                                                                                                                                      |
| `pageType` | `paragraph-bundles`, `fragments`, `search` (the tabs of `search_content`)                                                                                                                                                               |
| `page`     | `page-context` (the page's UUID, its fields, its source language)                                                                                                                                                                       |

- **What a text of these sections is written by:** for the model that reads it
  (plain sentences, a rule with its reason, no capitals for emphasis), each fact
  once, and in the system prompt only what every conversation needs. What some
  tasks need is in a skill, a tool's description or a tool's result (how a plan
  runs: `PLAN_RULES`).
- **The words that were checked with the model** stay as they are, or are
  checked again ("The Model Test", below): the lines on the language, on a
  paragraph's UUID, on attached images, on a German reply's form and marks and
  on what no longer fits after a change (`talking`, with a spec), the editor's
  word for a paragraph (`role`), what a plan's step is (`plans`), and what
  `create_plan` answers to a rejection (`PLAN_CHANGES`, `PLAN_REJECTED` in
  `server/helpers/plan.ts`).
- **The lists are a line an item** (`system-prompts/helpers.ts`: `formatItem`,
  `formatList`): ``- `id` (Label): what it is``. A bundle's line has its fields
  by name; `get_bundle_info` has them in full.
- **A list is of what the model can act on.** The editor's analyzers are in no
  section: a list of them under a tool's name once made the model report that
  "the automatic checks" had found nothing, when the tool had run one of them
  (the model test). `get_page_issues` names the checks it ran in its result. A
  tool's summary says what the tool does, no more.
- **What the model needs for a task's first call is in the head, not behind a
  read.** `page-context` names the page's paragraph fields (from
  `pageContext.entityParagraphFields`, the types' config, as
  `get_child_paragraphs` has them) with the bundles they take, and has both
  kinds of parent written out. No text may then send the model to a read for it:
  the `parent` parameter (`parentSchema`) and the skill `adding-new-paragraphs`
  once said to call `get_child_paragraphs` first, and every add to the page took
  a request for the field's name (the model test).
- **Whether a translation is open is read from two facts.** `page-context` names
  the page's source language (`pageContext.sourceLanguage`, only for a page that
  can have translations; it stays, whatever language is open), and the editor's
  state note the content language. The edit mode alone doesn't say: a user who
  can't edit is `readonly` in the source language and in a translation.
- **A text that names a section names its title:** `load_tools`' description
  ("Tools to load"), `search_content`'s ("Search"), the refusal of a call that
  the mode doesn't allow ("Edit modes", a heading in `editor`).
  `mode-context.test.ts` compares them. The skill `adding-new-paragraphs` takes
  its two from the sections' definitions.

- A scope's context has only what the scope is written from
  (`system-prompts/types.ts`: `tools` and `isDebugMode`; then `skills`, without
  a skill's text and with its English label; then `pageContext`, for `pageType`
  without the page's `entityUuid` and `sourceLanguage`). The types check it, and
  each scope gets an object of its own (`helpers/agentPrompt.ts`). A section
  without a scope is the page's.
- A cache hint is on the last block of `site`, `skills` and `pageType` (each if
  it has a section), for an hour; with the one on the last message that is four,
  all a request may have. So every conversation of a site shares the tools and
  the `site` sections, whatever the page and the user, and the pages of a type
  everything but `page-context`. `helpers/requestHead.spec.ts` ("what
  conversations share") has the rule: a new `site` section, or anything that
  goes into a tool's definition, must not differ between pages or users, and a
  `pageType` section not between the pages of a type.
- **The `page` sections have no hint,** and stand last: no other page reads
  them, so they are written with a conversation's first request and cached with
  its messages (five minutes). A later conversation on the same page writes them
  again. What is said about a kind of page belongs in `pageType`: a new section
  there costs nothing on the next page of the type, one in `page` is written by
  every conversation. `page-context` is one section on purpose: its words were
  checked with the model, and its part that the type decides (the fields) is
  small.
- The transcript's sections carry their scope (`TranscriptSystemPrompt`).
- A tool's `summary` is its line in the list of tools to load, in place of its
  description (`available-tools`): a sentence on what it's for. The list has two
  groups by the tool's `category` (those that read, those that change the page),
  and marks a tool that isn't for every mode. Every lazy built-in tool has a
  summary: without one, the tool's whole description is in the part of the
  system prompt that every conversation begins with (`mode-context.test.ts`
  refuses a line of 180 characters or more). The description is what the model
  gets when it loads the tool: how to call it.

Projects can add custom sections in `blokkli/system-prompts/*.ts` using
`defineBlokkliAgentSystemPrompt()`.

## Skills (Server-Side)

On-demand knowledge blocks the LLM loads via the `load_skills` server tool.
Keeps the base prompt lean. Built-in skills are in
`runtime/server/default-skills/`.

Projects can add custom skills in `blokkli/skills/*.ts` using
`defineBlokkliAgentSkill()`.

## Agent Prompts (Client-Side)

Predefined prompts shown in the dropdown of a selected block and — for prompts
that opt in via `contexts: ['item', 'welcome']` — on the welcome screen.
Projects can add them in `blokkli/prompts/*.ts` using
`defineBlokkliAgentPrompt()`. Resolving (`resolveAgentPrompts`) and running
(`runAgentPrompt`, including `preExecute`) live in `runtime/app/helpers/`.

## Conversation Persistence

Conversations are persisted via adapter methods (`agentConversations.upsert`,
`load`, `loadLatest`, `list`, `delete`). The server's state is one compressed
string with an HMAC of all of it (`server/helpers/storedState.ts`); the client
stores both unparsed. The panel's items are validated with Zod schemas on
restore.

- The state is the log (with `reasoningFrom` and `refusedBefore`) and the head's
  hash (`headHash`). The head itself is built anew with the restored
  conversation's next message (`Session.conversationHead`); another hash than
  the stored one makes the guard's baseline `rebuilt` and forgets the reasoning
  so far (`log.forgetReasoning()`).
- **The plan is recorded in the log**, not beside it: `LogEntry.plan` on the
  results of a response that changed it (`Round.appendTo(log, plan)`), and on a
  summary's entry. `Session.plan` is the working copy; it's read from `log.plan`
  after a restore and after a truncation (a retry, an edit), and the client gets
  a `plan_update` then. A new place that removes entries has to do the same.
- A tool that the log names (`log.namedTools`) and that the page no longer has
  is declared as a stub (`RequestHead.gone`, deferred): a `tool_reference` to an
  undeclared tool is an API error. A call to it is refused.
- A restore is refused with a reason (`RestoreRefusal` in `shared/types.ts`):
  `busy`, `signature`, `newer` or `unreadable`. `unpackState` decides the last
  three, in that order; the client deletes a stored conversation only for
  `unreadable`.
- **A change of the stored state's format:** while this is unreleased, the
  format changes without a new `STATE_VERSION`, and a stored conversation that
  no longer fits the schema is `unreadable` (deleted). So is one that a newer
  build wrote in the same version, after a deploy was rolled back: the two can't
  be told apart. From the release on, every change of the format raises
  `STATE_VERSION`, and an older version is either converted or `unreadable`. No
  spec enforces that yet: it comes with the release.

## A Conversation's Lifecycle

The panel and the server hold the same conversation, or the agent isn't ready.
The docs' "One Conversation per Session" has the behaviour; here is what keeps
it:

- **A `Session` is one conversation.** A new one is `session.successor()`, a
  restored one `session.successorFrom(snapshot, secret)`;
  `SessionManager.replace()` detaches the session it replaces. Never reset a
  session's fields for another conversation: a loop of the earlier one may still
  unwind on the object, and writes after each of its `await`s.
- **A detached session sends nothing.** `Session.send` is the only place that
  sends, and drops when `detached`: don't import the socket helper's `send` into
  `Session`, and give server tools `ctx.send`.
- **The ids of the calls** are `tc_<session>_<n>` (`nextCallId()`): unique
  across responses, conversations and connections.
- **The client** (`app/providers/agentProvider.ts`):
  - `isReady` is false while a stored conversation is asked for
    (`restoreStored`, the only place that sends `restore_conversation`). The
    panel applies it when `conversation_restored` arrives, never before.
  - Until `conversation_started` arrives, the conversation's messages are
    dropped (`unansweredStarts`).
  - `conversation.generation()` changes when the panel shows another
    conversation. What starts in one and ends later (a tool call, a request)
    compares it before it writes anything.
  - After a reconnect (`resume`) the panel's conversation is restored by its id;
    `interrupted` is the message the agent worked on, `draft` and
    `draftAttachments` are the panel's input (so that it can be given back).
- A new path that clears or replaces the panel's conversation goes through
  `newConversation()` or `restoreStored()`: both keep the server in step.

## The Conversation on the Server

- `classes/ConversationLog`: the conversation's entries (`prompt`, `response`,
  `results`; `harness` marks what the server wrote itself). It only grows;
  `messages()` is what a request sends, every entry as it was recorded.
- `classes/Round`: one response of the model with its calls and their results,
  appended to the log in one step. A server tool returns its result
  (`ServerToolResult`) and never writes to the log; `retry_tool_call` returns a
  call for the loop to make in its place. A result can say that the response's
  later calls aren't made (`cancelsLaterCalls`: their error) and that the turn
  ends with this response (`endsTurn`): `create_plan`'s do, for a rejected plan.
- A provider hands over each block of a response when it's complete (the `block`
  stream event). Text for the editor's user goes through `transformText`; the
  log keeps what the model wrote.
- `helpers/prefixGuard.ts` compares every request with the one before it.
- A `note` block is a fact the server tells the model (`helpers/notes.ts`): that
  the user stopped a response, that it was cut off, that it failed, that the
  server ended the turn. It's appended where it was observed, as an entry of its
  own, and sent with the message that follows it.
- The loop ends a turn whose responses get nowhere: two in a row cut off inside
  a call (`MAX_CUT_OFF_CALLS`), or five in a row without a call that succeeded
  (`MAX_FAILED_RESPONSES`, `Round.hasSuccess`). Nothing else ends such a turn
  but the user: a new way for a response to fail has to leave an error result or
  count here. There is no limit on the responses of a turn whose calls succeed.
- A server tool's result can end the turn (`ServerToolResult.endsTurn`: a plan
  rejected without a reason). The response is recorded, then `done` goes out
  without the response's text (the panel has shown it, and would add it once
  more after its notice) and without `ended`.
- **A provider's safeguards can decline a request** (`helpers/refusal.ts`): a
  response that succeeded and ends with `stop_reason: 'refusal'` (`message_end`,
  with `refusalCategory`), before any output or partway through it. No error and
  no retry catches it, so every place that asks the model checks for it and uses
  nothing of the response:
  - The loop (`Session.declineTurn`) records nothing, sends
    `response_discarded`, removes the turn from the log (`removeFrom` the user's
    last message: while a declined turn is in the history, what follows it is
    declined too), sends the plan and `done` with `ended: 'refused'`. No request
    follows, not for a plan's open step either.
  - A call runs when its block is complete, so a call of a declined response has
    run. Its change stays, and the log has no record of it: the client
    (`declined()` in `agentProvider.ts`) forgets the message's entry id (a retry
    or an edit of it then replaces nothing) and resumes the page-changes tracker
    at the message, so what changed since is reported with the next one.
  - The summary throws (it failed: the log stays). A field edit stream ends with
    `error` and `refused: true`, without closing the open field. The routing
    loads nothing.
  - Each is logged with `logRefusal` (which request, the model, the category);
    `TranscriptRequest` has `stopReason: 'refusal'` and `refusalCategory`.
  - Only Anthropic's provider reports one. No fallback to another model: left
    for later (`plans/features/agent-follow-ups.md`).
  - A new request to the model has to check for it, and log it.
- `done` says how a turn ended if not with a reply that the model finished
  (`ended: TurnEnd` in `shared/types.ts`: `calls_cut_off`, `calls_failed`,
  `reply_cut_off`, `refused`). The panel then adds a **notice**: an item of its
  own (`type: 'notice'`, `conversationNoticeSchema` in `app/types`,
  `conversation.pushNotice`, `Conversation/Item/Notice`), as for a summarised
  conversation, a lost connection, a stop by the user (`stopped`) and a plan
  that they rejected (`plan_rejected`, with the item's `reason` as the row's
  second line). The last two look like a tool's row, since the user did that
  themselves. What the panel tells the user about the conversation itself is a
  notice, never an assistant message or a server tool's row.
- The panel keeps a response's text unless the server says that it threw the
  response away: `response_discarded`, sent before the same request goes out
  again, and for a response that the provider declined. The client then removes
  every text since the last `thinking` (`conversation.discardResponse`), also
  one that a `tool_start` had made an item. Never infer from another message
  (`usage`, `thinking`) that a response is complete or lost: a provider may
  report no tokens. A new place in the loop that drops a response without
  recording it has to send it.
- The panel's items can be seen and restyled without a conversation: the
  styleguide's entry "Conversation" (`Conversation/story.ts`, mock items for
  every kind; the sandbox skill, "The styleguide"). A new kind of item gets a
  variant there. A story of a component that the panel loads lazily has to load
  it with `defineAsyncComponent` too (`Panel/Plan/story.ts`): the styleguide's
  registry is part of the editor, and a static import puts the component's
  styles before the editor's reset, which then wins in the panel as well.
- A stop (`cancel`) doesn't end the tool calls: the client returns a result for
  every `tool_call` it got, and the loop records the response before it sends
  `done`. The client stays busy until then. A change that is being saved is
  waited for (`tools.stop()`): the call returns what came of it, not that the
  user stopped before answering.
- A change whose request fails (no connection, an error of the server) is a
  result too (`AppliedMutation.requestFailed`): the model is told that nobody
  knows whether it was saved. A component's handler that throws would bring up
  the editor's fatal error page and leave the call open.
- The editor only gets calls of tools that the conversation can call
  (`Session.uncallable`, read from the head with `callableTools`): one that is
  gone, one that the page didn't name and one that doesn't exist are refused
  with that reason. The server waits for a call's result without a timeout, so
  the editor answers every `tool_call`: nothing in `toolsProvider.dispatch` may
  throw outside a `try` that sends the error as the result.
- Retry and edit name the user's message by the id the server recorded it under
  (`prompt_recorded`, then `start`'s `replaces`).
- What changes on the page without the agent reaches the model as a note: the
  client's tracker (`app/helpers/pageChanges.ts`, created in `Container.vue`)
  reads the editor's history and sends `pageChanges` with `start` and
  `tool_result`; the server words the note
  (`server/helpers/pageChangesNote.ts`). The tracker's place is `pageCursor` in
  the stored `clientState`.
- **The agent saves only through `applyMutation` of the tool context** (the
  tracker's `own()`): what is saved another way is reported to the model as the
  user's. Not in the editor's `state.applyMutationSilently`: the editor's own
  dialogs save with it too. A call's report is taken when the call ends, so what
  the user changes while it runs comes with its result.

## Adapter Extensions

The module extends the blökkli adapter with (`app/features/agent/types.ts`):

- `rearrangeBlocks({ host, uuids })` — Reorder the blocks of a field
- `agentConversations` — Conversation CRUD operations, and optionally feedback
  and the queries of the conversations admin (`manage_agent_conversations`)

The feature needs `updateFieldValue`, `addNewBlock`, `deleteBlocks` and
`moveMultipleBlocks` of blökkli's own adapter; `swap_paragraphs` uses its
`swapBlocks`.

Its token comes from blökkli's own adapter method `getAuthToken(purpose)`, with
the purpose `agent`.

## The Model Test

`model-test/`, next to this skill: how well the model does an editor's work.
Short conversations with the real model on the dev site (everyday tasks, the
skills, languages and modes, a plan), how to run them and what counts in each:
the result, the way there, the reply, the numbers. The user runs them by hand,
with the editor's panel "Model test" (the dev server's): it lists the cases with
their prompts and stores each conversation as a file under `tmp/agent-test/`,
with its pictures beside it, which is what gets judged. The full run before and
after a new default model or a rewrite of the system prompt; the short run and
the cases that fit after a change to a section, a tool's description, a skill or
a note.

The cases are data: `sandbox/frontend/blokkli/features/model-test/cases.ts`.

The routing has a check of its own there: the panel's "Route the cases" asks the
small model about every case's first prompt without a conversation
(`agent.route`, through the test seam's `__BLOKKLI_AGENT_TEST_ROUTE__`), and
`bun run agent:routing` reads what it stored. Run it before and after a change
to the routing's prompt, to what the routing is given, or to the description of
a skill or of a tool to load.

It doesn't test the server: the specs do. Words that were checked with the model
are checked again by its cases: the language rule and its note (cases 14 and
15), a paragraph's UUID as a link (cases 7 and 9), a plan's step (case 18), that
a rewrite keeps to what the text says (case 1; the skill
`rewrite-and-translate`, with a spec).

Two things no case reaches by itself, for a change to their words:

- **`retry_tool_call`:** ask for a composition with six texts, and for a refusal
  on purpose: "in your first attempt, use a text for the sixth sentence in the
  markup but leave its words out, then correct it". Expected: the write is
  refused with a handle, and the next call is `retry_tool_call` with that one
  text, not the whole source again.
- **The summary:** `contextCeiling: 50_000` (the lowest a build takes) in the
  agent's options of `sandbox/frontend/nuxt.config.ts`, `ddev nuxt restart`,
  then a conversation that reads much and changes a few things (the eight
  compositions of "800 Jahre Blockingen", `/de/800-jahre`). Expected: one
  request with the purpose "summary", and a model that still knows what it
  changed and reads again what it needs. Take the option out afterwards.

## The Head's Size

How large the head is, what each of its parts differs by (the user, the page,
its language) and how much of it two conversations share is measured, not
estimated: `test/e2e-drupal/head-map.test.ts` captures the heads of the dev
site's roles and kinds of page, and `bun run agent:head-map <file>` reads them.
It also says what a request reads from the cache: up to the last breakpoint (the
end of a scope that pages share) before the first difference. That two kinds of
page and two users with other permissions share the tools and the site's part,
and two pages of a type everything but the page's own, is a spec:
`test/e2e-drupal/features/agent/shared-head.test.ts`. The spec is skipped unless
`HEAD_MAP_OUT` names a file (its comment has the commands); it needs the English
template (`ddev bake`). Run it before and after a change to the system prompt's
sections, the tools' descriptions or the order of the head.

## E2E Testing

For Playwright E2E tests against the agent (calling tools directly, or driving
the full LLM loop via a mock provider with paste-from-transcript scripts), see
`/agent-e2e-testing`.
