---
description:
  blökkli agent E2E tests — mock-provider scripts, tool-bypass tests, support
  helpers, data-test hooks. Use when writing or debugging tests under
  `test/e2e-drupal/features/agent/`.
---

# Agent E2E Testing Skill

How to test the agent module end to end. Two distinct test styles live under
`test/e2e-drupal/features/agent/`:

```
test/e2e-drupal/features/agent/
├── tools/         # individual tool tests — bypass the LLM
└── *.test.ts      # full-flow tests — drive the LLM via the mock provider
```

Pick the right one for the question you're answering. Pair this skill with
`/e2e-testing` (which covers the shared-page pattern, the `data-test` contract,
and the general support helpers).

## When to use which

**`tools/` — call one tool directly.** Use this when you're testing what a
single tool produces, given known inputs and a known page state. No LLM
involved, no WebSocket, no scripting. Asserts the tool's return shape and any
side effects on the page state.

```ts
import { runAgentTool } from '../../../support/agent'

const result = await runAgentTool(page, 'get_all_page_content', {})
expect(result.page).toMatchInlineSnapshot(...)
```

`runAgentTool` calls into `window.__BLOKKLI__.test.runAgentTool(name, params)` —
registered by the app's `test-cases` feature. The sidebar must be opened first
with `openSidebar(page, 'test-cases')` for the global to exist.

**The full-flow specs — exercise the whole loop.** Use these when you're testing
that the conversation flow works end to end — UI state transitions on submit,
tool calls firing from an LLM response, multi-turn behaviour, error paths. The
mock LLM provider replays a scripted sequence of agent turns; real tools fire
for real and produce real tool relays.

**The script comes with `openEditor`** (`test/e2e-drupal/support/session.ts`):
its `mockScript` option installs it before the page loads, and every page gets
one (`[]` by default), so no spec reaches the model.

**Default to the page "Empty"** (`editorPath('/en/empty', 'empty')`) when the
agent builds the state it needs; use a seeded page whose content fits when the
test needs paragraphs to rewrite or delete (find them with
`seedUuid('paragraph', key)`). For the read-only mode, another user opens the
page first: `claimEditState(sandbox, 'Anna Keller', path)`, then open it as Lea.

```ts
import {
  openAgentPanel,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
import { editorPath, openEditor } from '../../support/session'

const page = await openEditor(
  sandbox,
  'Anna Keller',
  editorPath('/en/empty', 'empty'),
  {
    mockScript: [
      { type: 'user', content: 'hello' },
      {
        type: 'agent',
        content: [{ type: 'text', text: 'Hi! How can I help?' }],
      },
    ],
  },
)
await openAgentPanel(page)
await submitAgentPrompt(page, 'hello')
await waitForAgentReply(page, 'Hi! How can I help?')
```

## The mock-script grammar

`MockScript` is **the same JSON shape as the "Copy conversation JSON" action**
in the Transcript panel. To reproduce a bug from a real conversation, copy the
transcript and paste it verbatim — no translation needed.

```ts
type MockScript = Array<
  | {
      type: 'user' | 'agent'
      content: string | GenericContentBlock[]
      // The tokens an agent entry's response reports.
      usage?: {
        inputTokens: number
        outputTokens: number
        cacheCreationInputTokens?: number
        cacheReadInputTokens?: number
      }
      // The server wrote the entry itself: the mock skips it.
      harness?: true
    }
  // Optional entries, each described below:
  | { type: 'routing' | 'stream' | 'restore' | 'summary' | 'ceiling'; … }
>
```

The schema is `mockScriptSchema` in `runtime/shared/types.ts`.

The mock provider **ignores user entries** at replay time. They serve only as
readable scaffolding so a pasted transcript stays self-documenting. The mock
plays the `agent` entries in order — one per response. The session tells it
which one (`StreamOptions.turn`: how many responses the model has given in the
conversation), so the mock keeps no state and goes on after a reconnect and a
restore.

The calls the server makes itself (a prompt's pre-seeded results and
auto-executed tools) aren't responses: they don't move the turn. A transcript
has them, marked `harness: true`, and the mock skips those entries, so a pasted
transcript still plays.

A scripted response reports no tokens unless its entry has a `usage`. With one,
it reports what the request took before the response's content, as Anthropic's
provider does (`message_start`), and all of it at the end: a response that a
test stops has the first only (`features/agent/stop.test.ts`). The session logs
every request (`transcript.requests`: the prefix guard's verdict, the stop
reason, the tokens); `features/agent/request-log.test.ts` checks it.

With the mock enabled, a request that doesn't begin with the one before it (a
changed system prompt, tool or earlier message) is an error: the conversation
stops with it, and the spec fails. The mock claims what the newest models can do
(deferred tools, system messages, thinking), so the specs run that path. A
script has no reasoning blocks: the loop's handling of them is covered by
`server/classes/Session/index.spec.ts`.

### What a transcript's rows are

`transcript.messages` has one row per entry of the conversation's log, as it was
recorded. The first row is the editor's state that the first message comes with
(`harness: true`, two `note` blocks: the state, and the page's title with
`data: true`); the user's message is the second. Later notes of the server are
rows of their own too (a changed state, the user's changes of the page, a
stopped response), except the selection, which is a `note` block in the user's
message. Use `afterOpening()`, `withoutNoteRows()` and `transcriptNotes()`
instead of counting rows.

### How a script maps to behaviour

Each `agent` entry becomes one streamed response (`server/providers/mock.ts`):

- Its `text` (and `skill`) blocks are joined into one text, which comes first: a
  `text_delta`, then the complete `block`.
- Each `tool_use` block → `tool_use_start`, then the complete `block`. The
  client then executes the tool for real; its real result flows back to the
  server as a real tool relay.
- Blocks of other types are ignored.
- An entry with tool calls ends with `stop_reason: 'tool_use'`; text-only ends
  with `end_turn`. Session's loop continues iff any tool was called.

When the script runs out of agent entries, the mock yields a single `end_turn`
and the conversation stops.

### Optional `routing` entry — preload skills/tools

Prepend
`{ type: 'routing', skills?: string[], tools?: string[], language?: string }` to
test the first-message routing preprocess. The client extracts the entry, sends
it as `mockRouting` in the routing request body, and the server's `route.ts`
short-circuits to it (no real LLM call). The Session then loads the listed
skills and lazy tools for the model the way the model would: it writes calls of
`load_skills` and `load_tools` after the user's message, with their results
(`harness: true` rows; a result's `references` are the tools it loaded, a
`skill` block the skill's text). `language` is the language the routing finds
the message written in (a code, `'fr'`): the conversation's opening then names
it ("The user's language is French."); without it, the opening names the
language of the user's interface. Verify with `getAgentTranscript(page)`;
`features/agent/routing-autoload.test.ts` does.

The routing can also be asked without a message:
`window.__BLOKKLI_AGENT_TEST_ROUTE__(prompt)` (the agent's test seam, like the
transcript's) makes the request a first message would make and returns its
answer, here the script's entry. It sends and loads nothing. The sandbox's model
test asks it about each of its cases.

```ts
const script: MockScript = [
  { type: 'routing', tools: ['search_text'] },
  { type: 'user', content: 'find "blökkli"' },
  {
    type: 'agent',
    content: [
      { type: 'text', text: 'Searching now.' },
      {
        type: 'tool_use',
        id: 'tu_search',
        name: 'search_text',
        input: { query: 'blökkli', limit: 20 },
      },
    ],
  },
  { type: 'agent', content: [{ type: 'text', text: 'Search complete.' }] },
]
// …drive the conversation, then:
const transcript = await getAgentTranscript(page)
const loads = withoutNoteRows(transcript).filter((row) => row.harness)
expect(loads[0]!.seen[0]).toMatchObject({ name: 'load_tools' })
expect(loads[1]!.seen[0]).toMatchObject({ references: ['search_text'] })
```

`transcript.tools` doesn't show what is loaded: every tool is declared from a
conversation's first request, whatever the edit mode and whatever is loaded, the
lazy ones with `deferred: true`. `transcript.system` and `transcript.tools` are
the same for every request of a conversation.

The `routing` entry is additive — transcripts don't contain it, so a pasted
conversation snapshot still works unchanged (no routing entry → routing returns
empty, nothing is preloaded).

### Optional `stream` entry — field edit streams

`delegate_text_rewrite` streams its edits from a separate route
(`/api/blokkli/agent/stream`), not over the WebSocket. Add
`{ type: 'stream', content: string }` to script them: the client sends the
content as `mockStream`, and the server feeds it through the mock provider
instead of the configured LLM. `content` is the stream's raw output, in
`FieldStreamParser`'s format; field indexes are the order of the tool's
`fields`:

```ts
{
  type: 'stream',
  content: '[[[FIELD:0]]]\n[[[FULL]]]\nThe new text.',
}
// or a patch:
// '[[[FIELD:0]]]\n[[[SEARCH]]]\nold words\n[[[REPLACE]]]\nnew words'
```

Every stream of the conversation replays the same entry. Without one, a mocked
stream returns no edits.

With several `stream` entries, the requests of one rewrite get them in their
order: its first request the first entry, a readability retry (`fix_readability`
asks again for the fields that are still hard to read) the next, and the last
entry from then on. Every rewrite starts with the first entry again.
`features/agent/rewrite-retry.test.ts` scripts a first request and its retry,
with texts that the English analyzer finds hard and easy to read.

With `cutOff: true` the stream ends at its output limit: the field its `content`
ends in isn't complete, and the fields after it never came. With
`error: '<message>'` the request fails after the `content`, as when the provider
reports an error. With `refused: true` the provider's safeguards decline it
after the `content`. `features/agent/rewrite-unfinished.test.ts` uses all three,
and breaks the stream on its way to the page (`breakStream`: a wrapped `fetch`).

Give the entry `usage: { inputTokens, outputTokens }` and each stream reports
them when it ends, so a test can check the conversation's usage (the menu "Show
more", `agent-token-usage`, read with `expectAgentTokenUsage`);
`features/agent/stream-usage.test.ts` does.

### Optional `cutOff` on an agent entry — a response at its output limit

`cutOff: true` on an `agent` entry ends the response with
`stop_reason: 'max_tokens'`: a text ends there, and the last of the entry's tool
calls is never complete (the server gets its start and no block, so the call
isn't made). Give such an entry a text too: a response without a block isn't
recorded, and the next request would play the same entry again.
`features/agent/turn-end.test.ts` stages a cut-off reply and a turn that the
server ends with it.

`error: '<message>'` on an `agent` entry ends the response with the provider's
`error` event after the entry's content, in place of its end. The loop sends a
request that failed in transit again, and the mock fails it the same way: the
panel gets both responses, then the error. With `cutOff: true` as well, the
request fails while the model writes the entry's last tool call, so no tool has
run. `features/agent/response-text.test.ts` uses both; the loop's unit spec
covers a request that succeeds the second time.

`refused: true` on an `agent` entry ends the response with
`stop_reason: 'refusal'` after the entry's content: the provider's safeguards
declined the request. The server records nothing of it and removes the turn, so
the mock's turn doesn't move: every message after it gets the same entry, and is
declined too. A script can't have a conversation go on after a declined request
(the loop's unit spec does, with `play()`). A call of the entry runs before the
response is declined, and so runs again with every such message.
`features/agent/refusal.test.ts` has both, with the notice
`[data-test-notice="refused"]`.

### Optional `restore` entry — restore the latest conversation

A session with a script skips the auto-restore (see below). Add
`{ type: 'restore' }` to test the restore itself: the agent then loads the
entity's latest conversation when it connects, as a session without a script
does. The page keeps a script, so nothing on it can reach the configured LLM
(the Drupal suite's pages always have one).

A restored conversation goes on at the turn where it stopped: give the page that
restores it the script of the page that wrote it, after the `restore` entry
(`[{ type: 'restore' }, ...script]`). `conversation-restore.test.ts` does, for a
plan that runs across a reload.

### Optional `ceiling` and `summary` entries — the context ceiling

A conversation whose last request took more of the model's context than the
ceiling starts again from a summary of itself (the `agent` skill, "The Head and
the Log"). To reach that in a test:

- `{ type: 'ceiling', tokens: 1000 }` sets the ceiling of this connection's
  conversations, in place of the module's `contextCeiling`.
- `usage: { inputTokens, outputTokens }` on an `agent` entry is what its request
  reports. The first entry's must stay below half of the one that goes over: the
  server only summarises a conversation that has also doubled since its first
  request.
- `{ type: 'summary', content, usage? }` is what the mock answers when the
  server asks for the summary. It's no turn: the `agent` entries are counted
  without it, and the count goes on after the summary. Without the entry the
  mock answers with a fixed sentence.

```ts
const script: MockScript = [
  { type: 'ceiling', tokens: 1000 },
  { type: 'summary', content: 'The user sent two messages.' },
  { type: 'agent', content: [...], usage: { inputTokens: 300, outputTokens: 5 } },
  { type: 'agent', content: [...], usage: { inputTokens: 1100, outputTokens: 5 } },
  // Sent after the summary: the third message is recorded behind it.
  { type: 'agent', content: [...] },
]
```

In the transcript, the request for the summary has `purpose: 'summary'`, and the
request after it the baseline `cut`. Its first row is then the summary
(`harness: true`, text and the editor's state as notes), not the opening. In the
panel, the place is marked by `[data-test-notice="conversation_summarised"]`,
and the messages above it offer no retry.
`features/agent/context-ceiling.test.ts` has all of it.

### Multi-turn example (with a real tool call)

```ts
const script: MockScript = [
  { type: 'user', content: 'find Drupal' },
  {
    type: 'agent',
    content: [
      { type: 'text', text: 'Searching…' },
      {
        type: 'tool_use',
        id: 'toolu_1',
        name: 'search_text',
        input: { query: 'Drupal', limit: 20 },
      },
    ],
  },
  // The tool_result on the user side is purely informative — the real tool
  // runs at replay time and produces the real relay. Including it here lets a
  // future maintainer paste the full transcript verbatim.
  {
    type: 'user',
    content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: '...' }],
  },
  { type: 'agent', content: [{ type: 'text', text: 'Found 6 matches.' }] },
]
```

The first `agent` turn streams text + fires `search_text` against the live page.
After the real tool relay lands, the mock plays the second `agent` turn.

### A refused call and its retry (`retry_tool_call`)

A call that a tool refuses, with an input over 2,000 characters, gets a handle
in its error; a scripted `retry_tool_call` names it. Handles are numbered
through the conversation as it is (`r1` is its first such call), so a script
knows them:

```ts
{
  type: 'agent',
  content: [
    {
      type: 'tool_use',
      id: 'tu_retry',
      name: 'retry_tool_call',
      input: { call: 'r1', set: { 'paragraphs.0.contentFields': { … } } },
    },
  ],
}
```

The editor then runs the tool itself with the changed input (an `agent-tool`
line of that tool), and the result's block in the transcript is the retry's.
`features/agent/retry-tool-call.test.ts` has it; the loop's cases (a retry of a
retry, the checks a retried call gets) are in the `Session` spec.

## How the opt-in works (architecture)

- **Module config**: `enableMock?: boolean` in `AgentModuleOptions`. The sandbox
  frontend turns it on for the dev server and the E2E build (`testSeams` in its
  `nuxt.config.ts`), so the hosted build has it off; a project's production
  build leaves it off (default).
- **Build templates** emit `export const enableMock` for both the server
  (`agent-server`) and the client (`agent-client`). When off,
  `createMockProvider` isn't imported.
- **Client**: `agentProvider.sendInit()` reads
  `window.__BLOKKLI_AGENT_MOCK_SCRIPT__` and attaches it as `mockScript` on the
  `init` WebSocket message — only when `enableMock` is true at build time.
- **Server**: the WS handler calls `session.useMockProvider(script)` only when
  `enableMock && data.mockScript`. The session's provider is swapped for that
  connection; the configured provider (Anthropic/OpenAI) is untouched.
- **`start` precondition**: the apiKey check is skipped when
  `enableMock && session.isMocked` (defense in depth — both must agree). Mock
  tests run without `NUXT_BLOKKLI_AGENT_API_KEY` set.
- **Routing preprocess (`/api/blokkli/agent/route`)**: in mock mode the route
  handler honours `body.mockRouting` (extracted by the client from the script's
  `routing` entry) and never calls `preprocessPrompt` — defense in depth, so a
  populated `.env` doesn't cause real LLM calls on the routing path either.
- **Field edit streams (`/api/blokkli/agent/stream`)**: likewise, in mock mode
  the handler honours `body.mockStream` (the script's `stream` entry, or empty)
  and replays it through `createMockProvider`, without the API key.
- **Auto-restore is skipped in mock mode.** `agentProvider.sendInit()` only
  calls `loadLatestFromAdapter` when no mock script is present, or when the
  script has a `restore` entry. This both guarantees a clean turn-0 history for
  the mock provider AND lets parallel mock tests against the same entity run
  without trampling each other's conversation (Drupal keeps conversations per
  host entity).

## Support helpers (`test/e2e-drupal/support/agent.ts`)

| Helper                                     | What it does                                                                                                                                                                                                          |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `runAgentTool(page, name, params)`         | Invoke one tool client-side (no LLM). Returns the tool's `result`. Requires `openSidebar(page, 'test-cases')`.                                                                                                        |
| `agentToolImages(page)`                    | The pictures that the last `runAgentTool` call returned beside its result: each with its name, its size and the brightness of 8 × 8 cells of it (to compare two pictures, or to tell one from a blank one).           |
| `keptImages(page, change?)`                | The images in the browser's database (id and when kept). `'clear'` empties it, `'age'` makes them older than they may get.                                                                                            |
| `openAgentPanel(page)`                     | Open the agent sidebar and clear the conversation of an earlier test on the page. Idempotent.                                                                                                                         |
| `submitAgentPrompt(page, prompt)`          | Fill the input and click submit.                                                                                                                                                                                      |
| `attachText(page, content)`                | Paste a text into the input that is long enough (500 characters) to become an attachment.                                                                                                                             |
| `answerAgentQuestion(page, position)`      | Pick the option at `position` (0 is the first) in the `ask_question` tool UI, then click Confirm. A list of positions answers a call's questions in their order.                                                      |
| `waitForAgentReply(page, contains, opts?)` | Poll the most recent assistant bubble until its text contains `contains`. Default 10s timeout.                                                                                                                        |
| `getAgentTranscript(page)`                 | Round-trip `get_transcript` and return the response; the transcript's dialog stays closed. Its rows are the log's entries: a `note` block is what the server told the model (`page-changes.test.ts`, `stop.test.ts`). |
| `getAgentStreams(page)`                    | The records of the conversation's field edit streams: each request's system prompt and message, and the response's text (`stream-record.test.ts`).                                                                    |
| `expectAgentTokenUsage(page, expected)`    | The conversation's input and output tokens in the menu "Show more".                                                                                                                                                   |
| `transcriptText(message)`                  | The text of a transcript's row (`seen` is always a list of blocks): the user's words or a reply, without notes.                                                                                                       |
| `transcriptNotes(message)`                 | The texts of a row's `note` blocks: what the editor told the model.                                                                                                                                                   |
| `afterOpening(transcript)`                 | The rows after the editor's state that the first message comes with.                                                                                                                                                  |
| `provideImages(page, images, options?)`    | Pastes or drops images that it draws in the page (`{ color, width?, height? }`; `as: 'drop'`), with `html` beside them if given. Waits for nothing.                                                                   |
| `withoutNoteRows(transcript)`              | The rows without those that hold only notes: what the user, the model and the tools said.                                                                                                                             |
| `shownConversation(page)`                  | The panel's messages and notices in their order: `user`, `assistant`, or a notice's name.                                                                                                                             |

To assert the post-mutation page state, prefer `pageStructure(page)` (from
`support/blocks`) + `toMatchInlineSnapshot` over multiple manual `expect`s. It
returns the host entity's block tree (bundle + content props + nested fields) in
a JSON-serialisable shape designed for snapshots — one assertion captures the
whole structure the agent built.

## `data-test` hooks on the agent UI

Add new ones following `data-test="agent-<thing>"`:

| Selector                                      | Element                                                                                                                                                                                                               |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `[data-test="agent-input"]`                   | Input wrapper: the attachments, a plan's card, the textarea and the row of buttons.                                                                                                                                   |
| `[data-test="agent-input-text"]`              | The textarea of the conversation's input. Not `agent-input textarea`: a waiting plan's card has a textarea too.                                                                                                       |
| `[data-test="agent-submit"]`                  | The send button.                                                                                                                                                                                                      |
| `[data-test="agent-new-conversation"]`        | "Start new conversation" button — only visible with a conversation and an empty input. Like the row's other buttons (`agent-submit`, `agent-cancel`, `agent-more`), not in the DOM while a plan waits for its answer. |
| `[data-test="agent-assistant-message"]`       | Each assistant message bubble. Use `.last()` to grab the most recent.                                                                                                                                                 |
| `[data-test="agent-user-message"]`            | Each user message bubble.                                                                                                                                                                                             |
| `[data-test="agent-message-text"]`            | The words of a user message, without its attachments and actions.                                                                                                                                                     |
| `[data-test="agent-ask-question"]`            | The `ask_question` tool card wrapper. Wait for it to know the UI rendered.                                                                                                                                            |
| `[data-test="agent-ask-question-confirm"]`    | The Confirm button inside the `ask_question` card: at the last question, where a call has several.                                                                                                                    |
| `[data-test="agent-ask-question-back"]`       | "Back" and, as `agent-ask-question-next`, "Next": only where a call has several questions.                                                                                                                            |
| `[data-test="agent-ask-question-position"]`   | The place of the question in view, "2 / 3": only where a call has several.                                                                                                                                            |
| `[data-test="agent-ask-question-text"]`       | The question's text. Its header is the card's title, `tool-card-title`; the button that rejects a card is `tool-card-cancel`.                                                                                         |
| `[data-test="agent-ask-question-own-answer"]` | The field for an answer of the user's own, once "None of the above" is picked. The card's options are the shared form inputs (`form-radio-input`, `form-checkbox-input`), a description `form-option-description`.    |
| `[data-test="agent-cancel"]`                  | The stop button, shown while the agent works: also after a stop, until the server has recorded the response.                                                                                                          |
| `[data-test="agent-message-retry"]`           | The retry action of a user message (hover the message first).                                                                                                                                                         |
| `[data-test="agent-message-edit"]`            | Its edit action; then `agent-message-edit-input` and `agent-message-edit-save`.                                                                                                                                       |
| `[data-test="agent-more"]`                    | The toggle of the menu "Show more".                                                                                                                                                                                   |
| `[data-test="agent-token-usage"]`             | The token counts in that menu: `data-test-input-tokens`, `-output-tokens`.                                                                                                                                            |
| `[data-test="agent-show-conversations"]`      | "Past conversations" in that menu: opens the list.                                                                                                                                                                    |
| `[data-test="agent-conversation"]`            | A stored conversation in the list: `data-test-uuid` is its id. A click opens it.                                                                                                                                      |
| `[data-test="agent-conversation-delete"]`     | Its delete action. The list's sheet closes with `panel-sheet-close`.                                                                                                                                                  |
| `[data-test="agent-welcome"]`                 | The welcome screen: the panel has no conversation.                                                                                                                                                                    |
| `[data-test="agent-attachment"]`              | An attachment: in the input (scope it with `agent-input`), and in a message.                                                                                                                                          |
| `[data-test="agent-attachment-remove"]`       | The button that removes it from the input.                                                                                                                                                                            |
| `[data-test="agent-image"]`                   | The image of an attachment, also of a tool's row (a screenshot); a click opens it large.                                                                                                                              |
| `[data-test="agent-image-missing"]`           | An image whose bytes are no longer there.                                                                                                                                                                             |
| `[data-test="agent-error"]`                   | An error's row in the conversation.                                                                                                                                                                                   |
| `[data-test-server-tool="<name>"]`            | A line of a server tool (`load_skills`, `create_plan`, …).                                                                                                                                                            |
| `[data-test="agent-feedback"]`                | "How was this response?", after a finished reply.                                                                                                                                                                     |
| `[data-test="agent-notice"]`                  | A notice, the panel's own line; `data-test-notice` names it (`stopped`, `plan_rejected`, `reply_cut_off`, …).                                                                                                         |
| `[data-test="agent-row-text"]`                | The text of a tool's row: a line per question for an answered `ask_question`.                                                                                                                                         |
| `[data-test="agent-row-detail"]`              | The second line of a row: the reason of a `plan_rejected` notice.                                                                                                                                                     |
| `[data-test="agent-rewrite-cut-off"]`         | The rewrite's approval offers fewer fields than were asked for: `data-test-count` is how many it leaves out.                                                                                                          |
| `[data-test="agent-rewrite-failed"]`          | The same, since the rewrite's request failed.                                                                                                                                                                         |
| `[data-test="agent-rewrite-refused"]`         | The same, since the provider declined the rewrite's request (in place of `agent-rewrite-failed`).                                                                                                                     |
| `[data-test="agent-tool"]`                    | A line of one of the page's tools: `data-test-tool` is its name, `data-test-status` `active`, `success` or `error`.                                                                                                   |
| `[data-test="agent-plan"]`                    | The plan above the input, while one runs or waits for its approval.                                                                                                                                                   |
| `[data-test="agent-plan-step"]`               | A step of it: `data-test-status` is `pending`, `in_progress` or `completed`.                                                                                                                                          |
| `[data-test="agent-plan-step-toggle"]`        | Opens and closes a step's description while the plan runs (`aria-expanded`); none while it waits for its approval.                                                                                                    |
| `[data-test="agent-plan-step-description"]`   | The description, only while it's shown.                                                                                                                                                                               |
| `[data-test="agent-plan-approve"]`            | "Accept plan", while the plan waits for its approval.                                                                                                                                                                 |
| `[data-test="agent-plan-reason"]`             | The field for what should change, while the plan waits. Enter is a new line in it.                                                                                                                                    |
| `[data-test="agent-plan-reject"]`             | "Reject", below that field: with a reason the agent is told to make a new plan, without one its turn ends.                                                                                                            |

## Common patterns

### Reproducing a bug from a transcript

1. In the running app, hit "Copy conversation JSON" on the Transcript panel.
2. Paste the snapshot verbatim into a test file as
   `const script: MockScript = [...]`.
3. Write the test passing it as `openEditor`'s `mockScript`, then
   `openAgentPanel` + `submitAgentPrompt` with the original first user prompt +
   assertions.

No transformation step. The snapshot **is** the script.

### Why clear an earlier conversation

A file's tests share one page, and the panel keeps its conversation between
them. The mock's turn is the number of responses the conversation has, so with
an earlier test's conversation it wouldn't be `0`: the mock would play turn N+M
instead of turn N, and your script would silently misalign. `openAgentPanel`
clicks `agent-new-conversation` when it's visible, and waits for nothing when it
isn't: the button is part of the panel from when the agent is ready. Except
while a plan waits for its answer: the panel then has no such button, so a test
that leaves a plan waiting on a shared page answers it before the next one
(`agent-plan-reject`), or the next `openAgentPanel` waits in vain.

The panel appears with the conversation that a `restore` entry brings (it waits
for the server's answer), so `openAgentPanel` clears that one too. A test of the
restore opens the sidebar itself: `openSidebar(page, 'agent')`.

### The connection, and what the server answers

`interceptAgentSocket(page, hooks?)` (`support/agentSocket.ts`) puts the test
between the editor and the agent's server. Call it before the panel opens.

- `socket.close(failing?)` closes the connection as a failing network does. The
  editor connects again every 3 seconds; the first `failing` attempts fail. Wait
  for the agent to be ready again (`agent-more` is disabled until then), not for
  a time. The mock has no state, so the script goes on with the restored
  conversation (`connection-loss.test.ts`).
- `fromServer` replaces a message of the server on its way to the page: a
  refusal's reason that can't be staged otherwise
  (`conversation-refused.test.ts`).
- `fromEditor` sees each message of the editor and can send the page one, as if
  the server had sent it just then (`new-conversation.test.ts`).
- `socket.holdServer()` holds back what the server sends, and returns the
  function that lets it through: the time in which the editor waits for an
  answer (`conversation-list.test.ts`).

What the adapter answers is staged with `page.route` on
`/api/graphql_middleware/…`: a stored conversation with another signature
(`breakStoredSignatures`), a save that fails (`save-failed.test.ts`), a save or
a load that takes its time (`connection-loss.test.ts`,
`conversation-list.test.ts`).

The plan, the attachments of the input and the conversations' list leave with a
transition of up to 600 ms: wait for them to be detached before counting what
the panel shows.

### Images

`features/agent/images.test.ts` pastes and drops images, reloads the page and
empties the browser's database. The mock fails a request that names an image
whose bytes it didn't get, so every reply after an image also says that the
bytes arrived: an explicit check is only needed for what the transcript shows
(`seen` has the `image` block, or the sentence that takes a lost one's place).

- Two conversations that a reload has to tell apart must be saved in different
  seconds: Drupal stores the time of a change in whole ones.
- A browser context starts with an empty database. To have none at all, refuse
  `indexedDB.open` in an init script, so that it also holds after a reload.
- Whether a model reads the image can only be checked with the real one.

### A tool's pictures

`features/agent/tools/take_screenshot.test.ts` calls the tool by itself: the
result's text and, through `agentToolImages`, the pictures' sizes. A call takes
1.5 to 4 seconds (it loads the page's preview), so a test makes one or two. It
needs the headless browser to paint: a page that a test put in the background
(`visibilityState`) gets the tool's error, as a real background tab does.
`openEditor`'s `deviceScaleFactor` opens a page on a denser screen.

`features/agent/screenshot.test.ts` is the conversation: a scripted
`take_screenshot` call, the pictures in the tool's row (`agent-image` inside
`[data-test="agent-tool"]`), what the editor sent (`interceptAgentSocket`:
`image` messages, then the `tool_result` that names them), the transcript's
result (`images`, with `lost: true` once the browser's database was emptied) and
a reload. The mock fails a request whose result names an image that it didn't
get, so the reply after the call says that the bytes arrived.

The conversations admin needs a permission that no role has: open the editor as
`'admin'`, Drupal's administrator (`images.test.ts`).

### Authenticated state in mock mode

The mock-driven `start` path doesn't need a real API key. Tests run with
`NUXT_BLOKKLI_AGENT_API_KEY` unset. The token that opens the WebSocket is still
real, so auth code stays exercised in tests. `connection-access.test.ts` has who
gets in: it opens connections of its own from the page, with `protocolsFor()`.

### What's intentionally out of scope (today)

- **Branching scripts** based on user input. The replay is linear — if you need
  different agent responses for different inputs, write two tests.
- **Project-authored scripts via module config**. Scripts live inline in test
  files; there's no `defineBlokkliAgentMockScript()` (yet).
- **A request that fails once / partial-stream pacing / reasoning blocks**. The
  mock has no state, so a script can't make a request fail and the same request
  succeed when it's sent again. The loop's unit spec covers a failed, a cut-off
  and a stopped response (`server/classes/Session/index.spec.ts`, with `play()`:
  stream events per request); `features/agent/stop.test.ts` and `retry.test.ts`
  cover the editor's side.
- **Auth bypass**. Tests still run the real HMAC handshake — deliberately, so
  auth regressions surface here.

## Quick reference

```ts
// tools/ pattern
import { runAgentTool } from '../../../support/agent'
const result = await runAgentTool(page, 'tool_name', { ...params })

// full-flow pattern
import {
  openAgentPanel,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'

const page = await openEditor(sandbox, 'Anna Keller', path, {
  mockScript: script,
})
await openAgentPanel(page)
await submitAgentPrompt(page, 'user prompt')
await waitForAgentReply(page, 'expected substring')
```

For Playwright lifecycle (`workerSandbox`, `openEditor`, shared-page rules, the
`data-test` contract, `withApp`), see `/e2e-testing`. For agent module internals
(WebSocket protocol, tool system, providers, Session loop), see `/agent`.
