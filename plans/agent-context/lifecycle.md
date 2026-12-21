# The agent's conversation: one on both sides

The lifecycle group of `plans/agent-context/README.md` ("Can cost a user
something"), with what was found beside it. The plan before this one in this
file ("an unchanged history") is built and committed; its repo copy is
`plans/agent-context/unchanged-history.md`.

Paths under `src/modules/agent/runtime/` unless they say otherwise.

## Context

Nothing makes sure that the panel shows the conversation the server holds. Seen
on 2026-12-21:

| Case                                                               | What happens today                                                                                                                                     | Seen in      |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ |
| Stop, then "new conversation", while a tool still runs             | The new conversation's log starts with the old response, its tool result and the "user stopped" note.                                                  | a unit probe |
| "New conversation" while a response runs, then a prompt at once    | The prompt is refused: "Agent is already processing a request".                                                                                        | a unit probe |
| A restore that the server refuses                                  | The panel shows the stored conversation, then is cleared without a word. The stored one is deleted, whatever the reason. The server keeps what it had. | the code     |
| A save that fails                                                  | A `console.warn` if the adapter throws. Nothing if `upsert` returns `false`.                                                                           | the code     |
| The socket closes while a turn runs, the conversation saved before | The panel jumps back to the last saved state without a word.                                                                                           | an E2E probe |
| The socket closes in a new conversation's first turn               | The panel shows the page's older conversation, or keeps messages the server no longer has.                                                             | an E2E probe |

The probes are outside git: `tmp/scripts/connection-loss.probe.ts` (closes the
socket with `page.routeWebSocket`); the unit probes are described in
`plans/agent-context/lifecycle.md`.

## Decided with the user (2026-12-21)

1. **"New conversation" stays available while a response runs** and cuts it off:
   the session is free at once, the old response writes nothing more to the log
   or the panel. What the agent changed on the page stays.
2. **A restore the server refuses**
   - The panel shows a stored conversation only once the server accepted it. On
     a refusal both sides stay where they were, and a toast says so.
   - The stored conversation is deleted only when it can never be opened again
     (an older format, broken data). Kept: a signature that doesn't fit, a newer
     format.
3. **A save that fails:** a toast, for a throw and for `false`. No retry button,
   no automatic retry (the next turn's end saves everything again).
4. **A connection that closes**
   - After a reconnect the client asks for the conversation the panel shows, by
     its id.
   - The conversation comes back at an earlier state than the panel showed: the
     panel shows the saved state, **a line at the conversation's end** says so,
     and the lost message is back in the input field.
   - The conversation can't be brought back: a new conversation, a toast, and
     the lost message in the input field if a turn was running.
   - A cut-off turn isn't recovered.

## Found while planning

Read from the code by me and traced again by the Plan agent; none seen failing
yet. Each gets a test that is seen red before its fix; one that can't be made
red is dropped and reported.

- **The client has the same hole as the server.** After the user's "new
  conversation", `handleServerMessage` still takes what the old response sent
  before the server got the message (`text_delta`, `tool_call`, `done`). A tool
  call that ends later (`toolsProvider.dispatch`) still pushes its row and sends
  its result: with a question open, `cancelPending()` resolves the call, and its
  row lands in the new, empty panel.
- **Call ids repeat.** `tc_0`, `tc_1`, … start again with every `start`, and
  `auto_<i>` too. A result that arrives late answers the next response's call of
  the same number. The panel's tool details are keyed by the same ids.
- **A pruned session's socket stays open.** After 5 minutes without a ping (a
  closed lid) the server drops the session, not the connection. The client's
  next message (usually the ping) gets `unauthorized`, shown as an error, and
  only then the close.
- **After a reconnect, an empty panel gets the page's latest conversation.**
- **A prompt can cross the opening restore:** `sendInit` sets `isReady` before
  it loads the latest conversation.
- **`new_conversation` is answered with `done` and an empty
  `conversation_state`.** Nothing needs either. The `done` resets a prompt that
  was sent right after; the empty state would be stored as the new
  conversation's if its first prompt is already in the panel.

## The design

### Server: a session is one conversation

Today `Session` holds one conversation at a time and resets a dozen fields for
the next, while a loop of the old one may still unwind on the same object.

- **A new conversation is a new `Session`.** `session.successor()` returns one
  with what belongs to the connection: the tool definitions, the provider,
  `contextCeiling`, `toolNames`, a copy of `pageContext`. Everything else starts
  empty.
- **So is a restored one.** `session.successorFrom(snapshot, secret)` returns a
  session with the stored log, or why it can't (below). `restoreConversation`
  and its resets by hand go (they miss `lastDebugPayload`).
- **`session.detach()`** ends the old one: `detached = true`, abort, the pending
  tool calls rejected, a pending plan approval answered `stopped`, the stop
  timer cleared. Its loop unwinds on its own object: what it still records goes
  into a log nobody reads.
- **A detached session sends nothing.** `Session` no longer imports `send`: one
  private method sends, and drops when `detached` (the server tools' `ctx.send`
  goes through it). `sendConversationState` returns before it packs.
- **`SessionManager.replace(peerId, next)`** detaches the session and registers
  the next. `cleanup(peerId)` (socket closed) detaches and removes.
  `Session.newConversation` and `Session.cleanup` go.
- **`server/agent.ts`:** `new_conversation` → `replace` with the successor, then
  `{ type: 'conversation_started' }`. No `done`, no `conversation_state`.
- The two checks `signal.aborted && !this.stopRequested` (after the opening
  summary, in `runAutoTools`) read `this.detached`: they only save work now.
- **Call ids have a random part per session** (`tc_<id>_<n>`, the auto tools'
  too): none repeats, across responses, conversations or connections.
- **The idle prune closes the connection** (`SessionManager` keeps the peer):
  for the client it's a lost connection like any other.

Why not checks after each `await` of the loop: that is what failed. The loop,
the summary, `loadForModel`, the auto tools and `create_plan` all write after an
`await`, and a new one would need its check again.

### Server: why a restore is refused

`unpackState` (`server/helpers/storedState.ts`) returns the state or the reason;
`conversation_restore_failed` carries it (`reason: RestoreRefusal` in
`shared/types.ts`). Checked in this order:

| Reason       | When                                                                                             | Stored conversation |
| ------------ | ------------------------------------------------------------------------------------------------ | ------------------- |
| `busy`       | a response runs (decided in `Session`; today a generic `bad_request` from `server/agent.ts`)     | kept                |
| `signature`  | the HMAC doesn't fit, or there is no secret                                                      | kept                |
| `unreadable` | it doesn't inflate or parse                                                                      | deleted             |
| `newer`      | `version` (read from the parsed object) is above `STATE_VERSION`                                 | kept                |
| `unreadable` | a lower `version`, the schema doesn't fit, `validateMessages` finds a fault, or restoring throws | deleted             |

**A limit of this branch:** it changes the format without a new version number
(the user's rule for unreleased work). A state of the same version that doesn't
fit the schema is then `unreadable` and deleted, also when a newer build wrote
it and the server was rolled back. From the release on, every change of the
format raises `STATE_VERSION`: stated in the `agent` skill (in place of its
sentence on deleting) and in the tracker, with a spec that pins the schema to
the version as the way to enforce it then.

### The protocol

`shared/types.ts`, `docs/modules/agent/architecture.md`:

- New from the server: `conversation_started`, the answer to `new_conversation`.
- `conversation_restore_failed.reason` is one of the four above.
- `new_conversation` is no longer answered with `done` and `conversation_state`.

### Client: what belongs to a conversation that ended

- **Until `conversation_started` arrives, the client drops the conversation's
  messages** (`agentProvider.handleServerMessage`): a count of unanswered
  `new_conversation`s; while it isn't 0, only `authenticated`, `transcript` and
  `conversation_started` pass. The socket keeps the order, so a prompt sent
  right after gets its answers after the acknowledgement.
  - The count is raised only for a message that went out (`isReady`), and
    `teardown` sets it to 0. Without a ready connection `newConversation()`
    clears the panel and sends nothing: the next connection's session is new.
- **A tool call that ends after its conversation is gone does nothing more:**
  `conversationProvider` counts the conversations the panel has shown
  (`generation()`, raised by `clearAll` and `applyRestoredData`).
  `toolsProvider.dispatch` reads it before it runs the tool and returns if it
  differs afterwards: no row, no `setActive`, no details, no result, and no
  `pageChanges.skip()` (it would overwrite the place a restore just set). The
  routing's usage is kept the same way (`sendPrompt`).
- `applyRestoredData` clears `toolDetails`.
- `deleteConversation` of the shown conversation calls `newConversation()`,
  before the adapter's delete (a turn's end could store it again meanwhile).

### Client: ready means that both sides agree

`agentProvider`:

- **`isReady` is false while a restore is under way** (from before the adapter's
  load until the server's answer). Retry, edit, switch and "new conversation"
  need it, as today's guards do. The panel's submit and the input's buttons read
  it instead of `isConnected`, so a typed prompt stays in the input. Only a
  prompt definition's prompt is queued (`pendingPrompt`, as today) and goes out
  once the restore is settled.
- **`hasBeenReady` is set when the opening restore is settled:** the panel
  appears with its conversation. A connection that closes before that is
  followed by another first connection.
- **A restore has a ticket.** `teardown` and a clear of the panel take a new
  one. After the adapter's load the ticket is compared before anything is sent.
  An answer for another ticket than the current one isn't applied; if it's
  `conversation_restored`, the client sends `new_conversation`, so that the
  server is where the panel is.
- `conversation_restored`: `applyRestoredData`, `activeConversationId`, then
  what the origin needs (`open`, `switch`: close the list, `reconnect`: below).
  The server's `plan_update` follows as today.
- `conversation_restore_failed`: nothing is applied. `unreadable`: the stored
  conversation is deleted and the list refreshed. A toast (`emitMessage`,
  `#blokkli/editor/events`).
- An `error` while a restore's request is out settles it as refused, kept.
- The first connection restores the page's latest as today (not with a queued
  prompt, not with a mock script without a `restore` entry).

### Client: after a reconnect

`sendInit` knows a reconnect by `hasBeenReady`. A queued prompt doesn't skip the
restore here.

- **A panel without a conversation** (`activeConversationId`) stays as it is.
- **A panel with one** waits for a save that is still under way
  (`conversationProvider` keeps its promise), then asks for the conversation by
  its id.
  - Accepted: the panel shows the stored state. If the panel had messages of the
    user that the stored state doesn't have (by item id; pure helper
    `app/helpers/lostMessage.ts`), the line `connection_lost` is added
    (`pushServerTool`, a new name in `serverToolNameSchema`, rendered by
    `components/Conversation/Item/ServerTool`), and one goes back into the
    input: the one that was being worked on, else the first that is missing.
  - Not stored, no `agentConversations`, the load fails, or the server refuses:
    `clearAll()`, `plan.clear()`, a toast. The message that was being worked on
    goes back into the input. The server's session is new and empty already.
- **The message that was being worked on:** `teardown` keeps the item that
  `inFlight` names, before it resets the flags, and keeps it over the closes of
  failed attempts until a `sendInit` has used it.
- **Back into the input:** the item's text and attachments, if the input is
  empty. Not for a message that a prompt definition sent
  (`sendContext.promptId`): its label isn't what was sent. The panel's
  `inputValue` and `attachments` (`features/agent/Panel/index.vue`) become
  `draft` and `draftAttachments` of the orchestrator, bound with `v-model` (no
  watcher).
- With a mock script the restore by id runs whatever the script: it names the
  test's own conversation. No spec closes a socket today.

### Client: a failed save

`conversationProvider.saveToAdapter`: a throw or `false` from `upsert` shows a
toast.

### Texts

Proposed, to be translated (de, fr, it, gsw_CH; the `translations` skill):

| Where                                  | English                                                                           |
| -------------------------------------- | --------------------------------------------------------------------------------- |
| Toast, save failed                     | The conversation couldn't be saved.                                               |
| Toast, restore refused, kept           | This conversation can't be opened.                                                |
| Toast, restore refused, deleted        | This conversation can no longer be opened and was removed.                        |
| Line, back at an earlier state         | The connection was lost. The conversation continues from where it was last saved. |
| Toast, conversation can't be continued | The connection was lost and the conversation couldn't be continued.               |

## Phases

Each: its tests seen red first, then `bun run verify` and the agent's E2E specs
(`test/e2e-drupal/features/agent`, `test/e2e-drupal/agent.test.ts`,
`features/xss/agent.test.ts`), with `ddev nuxt restart` before the run when
server files changed. Commits when the user asks.

| #   | What                                                                                                                                                                                                     |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1  | A conversation that ended. Server: `successor`, `detach`, the one send, `replace`, `conversation_started`, the call ids, the prune. Client: the acknowledgement, `generation()`, `deleteConversation`.   |
| L2  | A restore. Server: `successorFrom`, the reasons, `busy`. Client: `isReady` and `hasBeenReady`, the ticket, what is deleted, the toasts, `data-test` hooks for the conversation list.                     |
| L3  | The reconnect: by id, the awaited save, the lost message, the line, the draft in the orchestrator.                                                                                                       |
| L4  | The toast for a failed save.                                                                                                                                                                             |
| L5  | Docs (`architecture.md`: messages, lifecycle, persistence; `adapter.md`: what is deleted), the `agent` and `agent-e2e-testing` skills, `plans/agent-context/README.md` and `lifecycle.md`, translations. |

## Critical files

- **Server:** `server/classes/Session/index.ts` and its spec (`setup()` closes
  over one session: it gets `newConversation()` and `restore()` that swap it;
  `session.newConversation`, `restoreConversation` and `unpackState(...)!` are
  called in it), `server/classes/SessionManager/index.ts` (+ a new spec),
  `server/agent.ts`, `server/helpers/storedState.ts` (+ spec),
  `shared/types.ts`.
- **Client:** `app/providers/agentProvider.ts`, `conversationProvider.ts`,
  `toolsProvider.ts`, `app/features/agent/Panel/index.vue`,
  `Panel/Input/index.vue` and `Input/Actions/index.vue` (`isReady` for
  `isConnected`), `Panel/ConversationList/index.vue` (hooks),
  `app/components/Conversation/Item/ServerTool/index.vue`, `app/types/index.ts`
  (`serverToolNameSchema`), new `app/helpers/lostMessage.ts` (+ spec).
- **Tests:** new specs in `test/e2e-drupal/features/agent/`, a socket helper in
  `test/e2e-drupal/support/` if two files use it.
- **Docs:** as in L5; `i18n/*.po` through `bun run texts`.

## Reused

- `emitMessage` (`src/runtime/editor/events/index.ts`): the editor's toast.
- `pushServerTool` and the `conversation_summarised` line
  (`conversationProvider.ts`, `Item/ServerTool`): the pattern of the new line.
- `pendingPrompt` in `agentProvider`: the queue for a prompt definition's
  prompt.
- `Session/index.spec.ts`'s `setup()` and `play()`.
- `nextMutation`, `countMutations` (`test/e2e-drupal/support/mutations.ts`); the
  probe's `open()` (`page.routeWebSocket`, `ws.connectToServer()`).

## How it's checked

**Unit, each red first** (the harness's `newConversation()` is first written
over today's method, so the red is one of behaviour)

- `Session/index.spec.ts`:
  - stop, then a new conversation while a tool runs: the old session sends
    nothing more, the next one's log is empty;
  - a prompt right after a new conversation is answered;
  - a detach during a text, a plan that waits for its answer, a summary, a tool
    of a prompt: nothing is sent afterwards (the detached turn is awaited by
    polling `isProcessing`);
  - a late result of an earlier response's call doesn't answer a later call;
  - a restore while a response runs is refused as `busy`, and changes nothing.
- `storedState.spec.ts`: each row of the table (a string signed in the spec with
  the test's secret).
- `SessionManager` spec: `replace` detaches; the prune detaches and closes the
  peer (fake timers).
- `lostMessage.spec.ts`.

**E2E, the mock provider, each red first**

- A new conversation while a question waits: the panel is empty afterwards (the
  welcome screen).
- A `text_delta` that reaches the page after its `new_conversation` isn't shown
  (the socket route sends one when it sees the client's message).
- The connection closes (waiting for the second socket's `init`, not for a
  time):
  - the panel shows an older stored conversation: it is still shown (today the
    latest replaces it);
  - a turn runs, the conversation saved before: the saved state, the line, the
    message in the input;
  - the same, with the first reconnect attempt closed before it connects;
  - a new conversation's first turn runs: an empty panel, the toast, the message
    in the input, whether or not an older conversation is stored;
  - an empty panel stays empty.
- A switch to a stored conversation whose signature doesn't fit (the load's
  answer changed with `page.route`): the panel stays, the toast shows, no
  `pbAgentConversationDelete`. The same with the server's answer rewritten to
  `unreadable` on the socket route: the delete is sent.
- A save that fails (`pbAgentConversationUpsert` answered with an error, and
  with `success: false`): the toast.

Not known yet: whether Playwright's socket route can rewrite the server's
messages as assumed, and what a 500 does in `useGraphqlMutation`. Found out when
the first such spec is written; a case that can't be staged is reported, with
what covers it instead.

No paid requests to the model. Nothing is checked by hand in a browser.

## Not in this plan

- Recovering a turn that a closed connection cut off.
- Showing a conversation that can't be continued read-only.
- Two tabs on one conversation: the last save wins.
- The `unauthorized` errors the panel collects while a reconnect can't
  authenticate (one per attempt).
- A conversation deleted in the conversations admin while a panel shows it: the
  panel isn't told, and its next save stores it again.
- A stored user item that fails its schema gets a new id when it's read
  (`app/helpers/parseConversationData.ts`): it would count as lost.

## Validation

A Plan agent checked the first version against the code (2026-12-21, reading
only, nothing run). The server's part held. Taken in above:

- **Three states of the client waited for an answer that may never come:** the
  acknowledgement's count (a message that never went out), the kept message
  (lost on the second close, which a server restart always has), a restore whose
  request isn't sent. Hence the count's rule, the item kept until used, the
  ticket.
- `pageChanges.skip()` in a call that ended late would overwrite a restore's
  place.
- A counter of call ids handed to the successor wouldn't cover restored rows and
  reconnects: a random part per session does.
- Queued prompts were invisible and one slot wide: the panel keeps the text
  instead.
- "The lost message" wasn't defined for several missing ones, and the line's
  first wording was false when no turn ran.
- A restore into a successor too: the heading then holds without exception.
- The same version with another schema can't be told from a newer build's state:
  the limit stated above.
- Tests that would have been green before the change ("identical after a
  reconnect", "a prompt right after" in E2E) are replaced or left to the unit
  spec.

## As built (2026-12-21)

All five phases are built. What differs from the plan above, and what was found:

- **A restore that the user leaves** needs no message of its own. Only "new
  conversation" ends a restore while the connection lives, and it sends
  `new_conversation` after the restore's request: the server ends up with the
  new session whichever answer comes first, and the client drops the restore's
  answer with the rest of what arrives before `conversation_started`.
- **`isInitialised`** (the client): "new conversation" sends its message once
  the connection has its session, also while a restore is under way. `isReady`
  alone would have left the server with the restored conversation.
- **The panel appears with its restored conversation**, so `openAgentPanel`
  clears that one too. The specs of the restore open the sidebar themselves, as
  before.
- **A reconnect is waited for** by the agent being ready again (`agent-more`
  enabled), not by the second socket's `init`.
- **The E2E helpers** `interceptAgentSocket` (`support/agentSocket.ts`: close
  the connection, fail the next attempts, change or add a message) and
  `breakStoredSignatures` (`support/agent.ts`). Playwright's socket route can
  rewrite the server's messages, and a 500 makes `useGraphqlMutation` throw:
  both cases of the plan's "Not known yet" could be staged.
- **Hooks:** `agent-welcome`, `agent-show-conversations`, `agent-conversation`
  (`data-test-uuid`), `agent-conversation-delete`, `panel-sheet-close`,
  `agent-attachment`, `agent-error`.
- **French and Italian** have the five new texts, and little else of the agent's
  (187 of its 214 texts are untranslated there).
- **Not built:** the spec that pins the stored state's schema to `STATE_VERSION`
  (for the release; in the tracker).

### Checked

Each test was seen failing first, against the code before its change or against
the change taken out again.

| What                                                                                       | Where                                         |
| ------------------------------------------------------------------------------------------ | --------------------------------------------- |
| A new conversation while the agent works (six situations)                                  | `server/classes/Session/index.spec.ts`        |
| The ids of the calls                                                                       | the same                                      |
| A restore that is refused: `busy`, an order that can't be sent, the session left as it was | the same                                      |
| The reasons of a stored state that isn't read                                              | `server/helpers/storedState.spec.ts`          |
| `replace`, `cleanup`, the idle prune closing the peer                                      | `server/classes/SessionManager/index.spec.ts` |
| Which message was lost, and which goes back                                                | `app/helpers/lostMessage.spec.ts`             |
| A new conversation: a waiting question, a waiting plan, a late text                        | `features/agent/new-conversation.test.ts`     |
| A switch: shown when the server has it, no message before; deleting (four situations)      | `features/agent/conversation-list.test.ts`    |
| A refused switch: kept for each reason and for an error, deleted when `unreadable`         | `features/agent/conversation-refused.test.ts` |
| The panel appears with the conversation it restores                                        | `features/agent/conversation-restore.test.ts` |
| A closed connection (eleven situations)                                                    | `features/agent/connection-loss.test.ts`      |
| A save that fails: `false`, and a failed request                                           | `features/agent/save-failed.test.ts`          |

The eleven of a closed connection: the conversation that is shown and not the
latest; a turn that ran (the message back with its attachment, the plan of the
lost turn gone, what the user wrote meanwhile kept, an attempt to connect that
fails); a save that was under way; a prompt of the editor that waited; a new
conversation's first turn, with and without an older conversation; a stored
conversation that the server refuses, kept or deleted; an empty panel.

The E2E specs are under `test/e2e-drupal/`. No request went to the model, and
nothing was tried by hand in a browser. Without a test: see "Not checked" in the
tracker.
