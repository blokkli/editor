# Adapter Methods

The agent needs five methods of blökkli's own adapter: `getAuthToken()` for its
connection, and `updateFieldValue()`, `addNewBlock()`, `deleteBlocks()` and
`moveMultipleBlocks()`, without which the editor doesn't offer it. The methods
on this page are optional and unlock additional tools and features.

## Drupal Adapter

The Drupal adapter registers all agent adapter methods automatically when the
backend provides the required GraphQL mutations. No manual adapter code is
needed.

1. Enable the `paragraphs_blokkli_agent` Drupal submodule
2. Add the "Paragraphs Blökkli Agent" extension to your GraphQL server
   configuration
3. Set the `auth_secret` of `paragraphs_blokkli.settings` in `settings.php` (see
   [Quick Start](/modules/agent/quick-start#drupal-adapter))
4. Grant the "Use blökkli AI agent" permission to the appropriate roles

Once enabled, the Drupal adapter detects the `paragraphsBlokkliAuthToken`
mutation and the agent's conversation mutations in the schema, and automatically
sets up `getAuthToken()` and `agentConversations`. `swapBlocks()` and
`rearrangeBlocks()` come with the `pbSwapParagraphs` and `pbRearrangeParagraphs`
mutations of the main extension.

The rest of this page documents the adapter methods for **custom adapter**
implementations.

## Permission: `use_agent`

The agent module declares the `use_agent` permission. The agent sidebar is only
visible to users whose adapter returns this permission:

```ts
{
  getPermissions: () => {
    return ['use_agent']
  },
}
```

## `getAuthToken(purpose)`

**Required.** Returns an HMAC token for one purpose of Nuxt's server. The agent
asks for the purpose `agent` (the WebSocket and the agent's routes);
compositions ask for `composition`.

```ts
getAuthToken?: (purpose: string) => Promise<string | null>
```

### How It Works

1. The client calls `getAuthToken('agent')` before connecting
2. Your adapter fetches a token from an authenticated server endpoint, which
   makes one only if the user may use the agent (else `null`)
3. The client opens the WebSocket with the token
4. Before the connection opens, the server validates it with the shared
   `NUXT_BLOKKLI_AUTH_SECRET`, and only for its purpose: a token for
   `composition` doesn't open the agent

### Token Format

The token is `timestamp:nonce:purpose:hmac_sha256` where:

- `timestamp` is the current Unix timestamp in seconds
- `nonce` is a random string without colons, so that two tokens of the same
  second differ
- `purpose` is the purpose it was made for (`agent`, `composition`)
- `hmac_sha256` is the HMAC-SHA256 of `timestamp:nonce:purpose` using the auth
  secret

Tokens expire after 5 minutes. The WebSocket accepts each token once. The client
fetches a fresh token for each connection and for each request to the agent's
other routes (streaming, routing, fetching web pages). Tokens without a purpose
are refused.

### Server Endpoint Example

```ts
// server/api/blokkli/token.ts
import { createHmac, randomBytes } from 'node:crypto'

export default defineEventHandler((event) => {
  const purpose = getQuery(event).purpose
  // Verify the user is authenticated and has the purpose's permission
  // (`agent`: may use the agent). This depends on your auth setup (session,
  // JWT, etc.). Return { token: null } otherwise.

  const config = useRuntimeConfig()
  const authSecret = config.blokkli?.authSecret
  if (!authSecret) {
    throw createError({
      statusCode: 500,
      message: 'authSecret not configured',
    })
  }

  const payload = `${Math.floor(Date.now() / 1000)}:${randomBytes(12).toString('base64url')}:${purpose}`
  const hmac = createHmac('sha256', authSecret).update(payload).digest('hex')
  return { token: `${payload}:${hmac}` }
})
```

### Adapter Implementation

```ts
{
  getAuthToken: async (purpose) => {
    const response = await $fetch('/api/blokkli/token', { query: { purpose } })
    return response.token
  },
}
```

## `swapBlocks()`

**Optional.** A method of blökkli's own adapter (the editor's swap feature).
Enables the `swap_paragraphs` tool.

```ts
swapBlocks?: (first: string, second: string) => Promise<MutationResponseLike<T>>
```

Swaps the positions of two blocks identified by their UUIDs.

## `rearrangeBlocks()`

**Optional.** Enables the `rearrange_paragraphs` tool.

```ts
rearrangeBlocks?: (e: {
  host: BlokkliItemHost
  uuids: string[]
}) => Promise<MutationResponseLike<T>>
```

Reorders blocks within a single field. All provided UUIDs must belong to the
same field. The blocks are reordered to match the given array order.

## `agentConversations`

**Optional.** Enables conversation persistence — saving, loading, and resuming
conversations.

```ts
agentConversations?: {
  upsert: (data: AgentConversationUpsert) => Promise<boolean>
  load: (uuid: string) => Promise<AgentConversationData | null>
  loadLatest: () => Promise<AgentConversationData | null>
  list: () => Promise<AgentConversationItemSummary[]>
  delete: (uuid: string) => Promise<boolean>
  // Optional: feedback, and the conversations admin
  submitFeedback?: (feedback: AgentConversationFeedback) => Promise<boolean>
  queryConversations?: (
    e: AdapterSearchArguments,
  ) => Promise<AgentConversationQueryResult>
  queryFeedback?: (
    e: AdapterSearchArguments,
  ) => Promise<AgentConversationFeedbackQueryResult>
}
```

### Types

```ts
// What the editor saves.
type AgentConversationUpsert = {
  uuid: string
  title: string
  clientState: string // JSON-encoded client state: what the panel shows
  serverState: string // The agent server's state: its own string, store it as it is
  hash: string // The agent server's HMAC of the server state
}

// What `list` returns.
type AgentConversationItemSummary = {
  uuid: string
  title: string
  createdAt: string // ISO timestamp, managed by backend
  updatedAt: string // ISO timestamp, managed by backend
}

// What `load` and `loadLatest` return: all of the above, and
type AgentConversationData = AgentConversationUpsert &
  AgentConversationItemSummary & {
    host: AgentConversationHostInfo | null // the entity it belongs to
    author: BlokkliUser | null // null when the account was deleted
    feedbackItemIds?: string[]
    feedback?: AgentConversationFeedbackItem[]
  }
```

The types are exported from `#blokkli/agent/app/features/agent/types`.

### Methods

| Method         | Description                                                 |
| -------------- | ----------------------------------------------------------- |
| `upsert(data)` | Create or update a conversation. Returns `true` on success. |
| `load(uuid)`   | Load a conversation by UUID. Returns `null` if not found.   |
| `loadLatest()` | Load the most recently updated conversation.                |
| `list()`       | List all conversations for the current entity.              |
| `delete(uuid)` | Delete a conversation. Returns `true` on success.           |

Optional:

| Method                  | Description                                                                  |
| ----------------------- | ---------------------------------------------------------------------------- |
| `submitFeedback(data)`  | Store a user's rating of a conversation. It should outlive the conversation. |
| `queryConversations(e)` | Conversations of all entities and users, paginated, newest first.            |
| `queryFeedback(e)`      | Ratings of all conversations and users, paginated, newest first.             |

The two queries are for the conversations admin, which the editor shows to users
with the permission `manage_agent_conversations`. The backend must check that
permission itself.

When `upsert` returns `false` or throws, the editor tells the user that the
conversation couldn't be saved. `load` is also what brings a conversation back
after the connection to the agent closed: what `upsert` stored last is what the
user goes on with.

The editor deletes a stored conversation only when the server says that nothing
could ever restore it: an earlier version of the module stored it, or it's
broken. One whose state doesn't verify (another secret, another environment) or
that a newer version stored is kept, and the user is told that it can't be
opened.

A conversation is saved whole: every message as it was sent to the model, with
its tool results (compressed, in `serverState`), and what the panel shows
(`clientState`). A long one is several megabytes, so `upsert`'s request must be
allowed that size on its whole way: a proxy's limit for a request's body,
nuxt-security's request size limiter (2 MB by default, see
[Security](/security#nuxt-security)) and the backend's own (PHP's
`post_max_size`).

The images that a user attached aren't part of it: they stay in the user's
browser (see [Images](/modules/agent/architecture#images)).

The backend is responsible for managing `createdAt` and `updatedAt` timestamps.
The `hash` field ensures conversation integrity — the server generates it and
validates it when restoring. It covers the server state only, which is what the
model sees: a backend stores `serverState` and `hash` as they come and returns
them unchanged, or the conversation isn't restored. The client state is what the
user's editor saved, and nothing verifies it: a backend should store it as it is
and derive nothing from it.
