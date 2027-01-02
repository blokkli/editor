# Refuse the writes of an editor that is behind

A page has one editor per browser since 2026-12-25 (the lock of
`src/runtime/editor/helpers/editLock`, "One editor per page and browser" in
`docs/editor/edit-state.md`). What the lock can't see is left: the same user
with the same page in a second browser, a private window or on another device.
Nothing is decided here.

## Today

- **Both editors may edit.** The edit state's owner is a user
  (`currentUserIsOwner`), so the same user owns it in both.
- **Only the editor that writes catches up.** A mutation's result has the whole
  edit state (`ParagraphsBlokkliMutationResult.state`). The other editor stays
  as it was until its own next change, which it then makes on a page it hasn't
  seen. Both share one history (`currentIndex`).
- **The agent's conversation** belongs to the page and the user, and is stored
  whole with every save (`agentConversations.upsert`): of two editors, the last
  save wins.
- **Drupal doesn't know which state an editor is on.** A mutation names the
  entity and the language, nothing of the state.

## Idea

- **`paragraphs_blokkli`:** every mutation goes through one field,
  `paragraphsEditMutationState(entityType, entityUuid, langcode, preview)`. One
  more argument there names the state that the editor is on. Drupal refuses the
  write when the edit state is another one by then.
- **The editor:** a refused write reloads the state and tells the user that the
  page was changed elsewhere. The adapter passes the state's name on with every
  mutation; an adapter without it works as today.
- **The agent's conversation** needs the same for its own save, or the second
  editor still stores over the first one's.

## To decide

- Whether it's worth building: who has a page open in two browsers at once, and
  how often.
- What names a state. `currentIndex` may not be enough: after an undo and
  another change, the same index could be another state (not checked in the
  module). The edit state's `changed`, or a counter of its own.
- What the refused editor shows: the reloaded page with a message, or the lock's
  notice with "Edit here", so that both cases look the same.
- Whether an editor that only reads (a reviewer, a user who isn't the owner) is
  told too: it lags in the same way, and writes nothing that could be refused.
