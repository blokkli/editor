# For the release: the version of a stored agent conversation

The server's state of a conversation is stored with a version (`STATE_VERSION`
in `src/modules/agent/runtime/server/helpers/storedState.ts`, still 1). While
the agent's new conversation is unreleased, the format changes without a new
version: a stored conversation that no longer fits is `unreadable`, and the
editor deletes it. The same happens to one that a newer build wrote, after a
deploy was rolled back.

From the release on, users have conversations worth keeping. With the release:

- **A spec that pins the stored schema to the version** (`storedStateSchema`,
  with the log's `logEntrySchema`), so that a change of the format fails until
  the version is raised. Not before: until then the format may change.
- **The rule in the `agent` skill** ("Conversation Persistence"): every change
  of the format raises the version, and an older version is either converted or
  `unreadable`.

Conversations that a version up to `2.0.0-alpha.74` stored have another format
and can't be restored: a line for the release notes.
