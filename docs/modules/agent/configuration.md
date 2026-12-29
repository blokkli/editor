# Configuration

The agent module is configured via the `agentModule()` call in your
`nuxt.config.ts` and environment variables at runtime.

## Module Options

```ts
import agentModule from '@blokkli/editor/agent'

agentModule({
  provider: 'anthropic',
  models: [
    /* ... */
  ],
  allowedFetchOrigins: ['https://example.com'],
  defaultPrompts: ['Translate all content to German'],
  debugPrompt: false,
})
```

### `provider`

**Required.** The AI provider to use.

| Value         | Description                                                                                                                  |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `'anthropic'` | Anthropic's Claude models. Uses explicit cache breakpoints for prompt caching. Requires the `@anthropic-ai/sdk` npm package. |
| `'openai'`    | OpenAI's GPT models. Uses automatic prefix caching. Requires the `openai` npm package.                                       |

### `models`

**Required.** Array of available models. At least one model must be defined.

```ts
models: [
  {
    name: 'claude-haiku-5-5',
    label: 'Claude Haiku 5.5',
    routing: true,
    pricing: {
      input: 0.1,
      cacheWrite: 0.125,
      cacheRead: 0.01,
      output: 0.5,
    },
  },
  {
    name: 'claude-sonnet-5-6',
    label: 'Claude Sonnet 5.6',
    isDefault: true,
    effort: 'medium',
    pricing: {
      input: 2,
      cacheWrite: 2.5,
      cacheRead: 0.1,
      output: 10,
    },
  },
]
```

Each model has:

| Property          | Type       | Description                                                                      |
| ----------------- | ---------- | -------------------------------------------------------------------------------- |
| `name`            | `string`   | Model identifier passed to the provider API (e.g. `'claude-haiku-5-5'`)          |
| `label`           | `string`   | Human-readable name shown in the UI                                              |
| `isDefault`       | `boolean?` | Whether this is the default model. First model is used if none is marked.        |
| `routing`         | `boolean?` | The model for routing (see below). Defaults to the default model.                |
| `pricing`         | `object?`  | Per-million-token costs. When set, the UI shows a conversation's estimated cost. |
| `maxOutputTokens` | `number?`  | The most output tokens a response may have (see below).                          |
| `effort`          | `string?`  | How much the model thinks and writes in a response (see below).                  |
| `images`          | `boolean?` | Whether the model can look at images. Defaults to `true` (see below).            |

**Routing:** before the first message of a conversation, the routing model reads
the message and picks the skills and lazy tools to load, so the main model
starts with them. It also names the language the message is written in: the
agent talks to the user in that language, whatever language the page is in. A
small, fast model is enough, e.g. Claude Haiku next to a larger default model.

The request has the user's words as its message, with the types of the
paragraphs that are selected in the editor, and a system prompt with every
skill's description and every tool's `summary` (or its description, on one
line). So these two are what the routing picks by: say in them what the skill or
the tool is for. The system prompt is cached for an hour, and it's the same for
every first message on pages with the same skills and tools.

The model thinks before it picks, so the request takes about two seconds with
Claude Haiku 5.5, before the conversation's first reply: without thinking, it
picks a skill for a word it shares with the message. The request runs at the
lowest effort, whatever the model's `effort` is, and it forces no tool call, so
any model can be the routing model. When it fails or gives no answer, the server
logs a warning, nothing is loaded ahead, and the agent talks in the language of
the editor's interface.

**Rewrites and translations** are requests of their own (the `stream` route).
They run on the first model in the list, whichever is the default: list the
small model first.

**The output limit** (`maxOutputTokens`) is how long one response of the model
may be, its thinking included: a tool call with a long input, such as a whole
composition, has to fit in it. Without the setting, a response may have 64,000
tokens on Claude models from 4.5 on, and 16,384 on any other model, since
blökkli doesn't know what that model allows. Set it for such a model, or to
lower the limit: only generated tokens are billed, so the limit is what one
response that runs away can cost. A limit above the model's own fails every
request.

**The effort** (`effort`) is how much the model thinks and writes in a response:
`'low'`, `'medium'`, `'high'`, `'xhigh'` or `'max'`. A higher level takes more
output tokens and more time. It applies to the conversation and to rewrites and
translations, each with the setting of its model, and not to the routing
request, which always runs at the lowest. Without it, the model's own default
applies, and that differs by model: `medium` on Claude Sonnet 5.6, `high` on
Claude Sonnet 5.5. So set it. Anthropic recommends `medium` to start with on
Claude Sonnet 5.6. A level that the model doesn't have fails every request. With
OpenAI it's the request's reasoning effort, which is `low` without the setting.

**Images:** the user can paste or drop images into the conversation, and the
default model looks at them (see [Images](/modules/agent/architecture#images)).
Set `images: false` on a model that can't, since its provider refuses a request
with an image: the panel then takes none, and the agent can't take
[screenshots of the page](/modules/agent/architecture#screenshots-of-the-page).
It also turns images off for a project that doesn't want them sent to the
provider.

The `pricing` object:

| Property       | Description                                                                                   |
| -------------- | --------------------------------------------------------------------------------------------- |
| `input`        | Cost per 1M input tokens                                                                      |
| `cacheWrite`   | Cost per 1M tokens written to the cache for five minutes (the messages)                       |
| `cacheWrite1h` | Cost per 1M tokens written to the cache for an hour (the system prompt). Optional (see below) |
| `cacheRead`    | Cost per 1M tokens read from cache                                                            |
| `output`       | Cost per 1M output tokens                                                                     |

Without `cacheWrite1h`, an hour's write counts at twice the `input` price, which
is what Anthropic charges for it.

Take the prices from the provider's pricing page, and update them when they
change: they only feed the cost the UI shows. Claude Haiku 5.5 costs more for
prompts over 100,000 tokens; the prices above are those below that, which
neither routing nor a rewrite comes near.

### `allowedFetchOrigins`

Optional array of allowed origins for the `web_fetch` tool. The agent can only
fetch HTTPS URLs from these origins (and their subdomains), and only follows
redirects to them, 5 at most. Without it, the tool fetches nothing.

```ts
allowedFetchOrigins: ['https://example.com', 'https://docs.example.com']
```

### `defaultPrompts`

Optional array of prompt suggestions shown in the welcome screen as clickable
buttons.

```ts
defaultPrompts: [
  'Rewrite the page title and lead text',
  'Add a new text block with a summary',
  'Move the last section to the top',
  'Translate all content to German',
]
```

### `agentName`

The agent's name, as shown to the user. Defaults to `'Superblökkli'`.

### `routes`

The paths of the agent's server routes. Change them only if they clash with your
app's routes.

| Route     | Default                     | What                                     |
| --------- | --------------------------- | ---------------------------------------- |
| `agent`   | `/api/blokkli/agent`        | The WebSocket                            |
| `stream`  | `/api/blokkli/agent/stream` | Streamed rewrites and translations (SSE) |
| `routing` | `/api/blokkli/agent/route`  | Routing before the first message         |
| `fetch`   | `/api/blokkli/agent/fetch`  | The `web_fetch` tool                     |

A web server in front of Nuxt must pass all of them through, the WebSocket with
its upgrade headers and long timeouts. Under the defaults, one rule for
`/api/blokkli/agent` covers them all.

### `contextCeiling`

How many tokens of the model's context a conversation may take before it starts
again from a summary of itself. `150000` by default, at least `50000`.

Nothing of a conversation is shortened along the way, so a long one grows with
every request. When a request took more than the ceiling, the model is asked
once for a summary and goes on from that (see
[The Context Ceiling](/modules/agent/architecture#the-context-ceiling)). Every
summary loses what it leaves out, so a lower ceiling loses more; a higher one
makes long conversations cost more per request.

```ts
agentModule({
  // ...
  contextCeiling: 200_000,
})
```

### `enableMock`

For end-to-end tests: when `true`, a client can send a script of the agent's
replies when it connects, and the server replays it instead of calling the
model. Such conversations need no API key. Never enable it in production.

### `debugPrompt`

When `true` (and only in dev mode), the system prompt allows asking about
internals like available tools, the system prompt itself, etc. Useful during
development.

## Environment Variables

| Variable                     | Description                                                       |
| ---------------------------- | ----------------------------------------------------------------- |
| `NUXT_BLOKKLI_AGENT_API_KEY` | API key for the LLM provider (Anthropic or OpenAI)                |
| `NUXT_BLOKKLI_AUTH_SECRET`   | Secret of the backend's tokens (`getAuthToken`), for HMAC signing |

They are set via Nuxt runtime config: `runtimeConfig.blokkli.agent.apiKey` and
`runtimeConfig.blokkli.authSecret`. The backend signs the tokens with the same
secret: with the Drupal adapter, the `auth_secret` of
`paragraphs_blokkli.settings` (see [Quick Start](/modules/agent/quick-start)).

## Example: OpenAI Configuration

```ts
agentModule({
  provider: 'openai',
  models: [
    {
      name: 'gpt-5-mini',
      label: 'GPT-5 Mini',
      isDefault: true,
      pricing: {
        input: 0.25,
        cacheWrite: 0.25,
        cacheRead: 0.025,
        output: 2,
      },
    },
  ],
})
```

```bash
NUXT_BLOKKLI_AGENT_API_KEY=sk-...
NUXT_BLOKKLI_AUTH_SECRET=my-secret
```
