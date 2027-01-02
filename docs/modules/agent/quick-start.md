# Quick Start

This guide walks you through the minimal setup to get the blökkli agent running.

## Prerequisites

- A Nuxt app with blökkli installed
- An API key from [Anthropic](https://console.anthropic.com/) or
  [OpenAI](https://platform.openai.com/)
- Nuxt's server running on Node.js or Bun. On others, such as Deno or
  Cloudflare, the agent's WebSocket doesn't open.

## Step 1: Enable WebSocket Support

The agent requires Nitro's experimental WebSocket support:

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  nitro: {
    experimental: {
      websocket: true,
    },
  },
})
```

## Step 2: Add the Agent Module

Import and configure the agent module in your blökkli config:

```ts
// nuxt.config.ts
import agentModule from '@blokkli/editor/agent'

export default defineNuxtConfig({
  nitro: {
    experimental: {
      websocket: true,
    },
  },

  blokkli: {
    modules: [
      agentModule({
        provider: 'anthropic',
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
        ],
        defaultPrompts: [
          'Rewrite the page title and lead text',
          'Translate all content to German',
        ],
      }),
    ],
  },
})
```

The default model runs the conversation. The small one picks the skills and
tools before the first message and, as the first in the list, runs rewrites and
translations (see [Configuration](/modules/agent/configuration#models)).

## Step 3: Set Environment Variables

The agent needs an API key for the LLM provider and a secret for WebSocket
authentication:

```bash
# .env
NUXT_BLOKKLI_AGENT_API_KEY=sk-ant-...    # Your Anthropic or OpenAI API key
NUXT_BLOKKLI_AUTH_SECRET=my-secret        # Any random string for HMAC signing
```

The backend signs the agent's tokens with the same secret (step 4). Keep both
out of version control.

The agent's packages are peer dependencies. Install them in your Nuxt app: the
provider's SDK, `@anthropic-ai/sdk` (or `openai`), `mammoth` and `turndown`,
which turn documents and web pages into text for the agent, and `zod` (4.5 or
newer), the tools' schemas. Without one, Nuxt stops at start and names it.

## Step 4: Set Up the Adapter

The agent requires the adapter to provide an authentication token and the
`use_agent` permission, and the adapter's methods for editing text and for
adding, deleting and moving blocks (see [Adapter Methods](./adapter)). The setup
depends on which adapter you use.

### Drupal Adapter

The Drupal adapter handles everything automatically when the backend module is
enabled:

1. **Enable the Drupal submodule** — install and enable the
   `paragraphs_blokkli_agent` module in your Drupal site
2. **Enable the GraphQL extension** — add the "Paragraphs Blökkli Agent"
   extension to your GraphQL server configuration
3. **Set the secret** — in `settings.php`, from the same environment variable as
   Nuxt's, never in exported config:

   ```php
   $config['paragraphs_blokkli.settings']['auth_secret'] = getenv('NUXT_BLOKKLI_AUTH_SECRET') ?: '';
   ```

   Drupal may read another variable, for example from its own `.env`: the names
   may differ, the values must match.

   Without a secret, Drupal makes no tokens and the editor hides the agent. A
   site can turn the agent off on some of its instances this way (and
   compositions with it, which take tokens too).

4. **Grant permission** — assign the "Use blökkli AI agent" permission
   (`use paragraphs blokkli agent`) to the appropriate Drupal roles

Once the GraphQL schema exposes the `paragraphsBlokkliAuthToken` mutation and
the agent's conversations, the Drupal adapter automatically registers
`getAuthToken()` and `agentConversations`. No adapter code changes are needed.
`swapBlocks()` and `rearrangeBlocks()` come with their own mutations
(`pbSwapParagraphs`, `pbRearrangeParagraphs`) of the main GraphQL extension.

### Custom Adapter

If you're using a custom adapter, you need to implement the token endpoint and
adapter method yourself. See the [Adapter](/modules/agent/adapter) page for full
details.

In short:

1. Create a server route that generates HMAC tokens for authenticated users
2. Implement `getAuthToken(purpose)` in your adapter to fetch from that endpoint
3. Return `'use_agent'` from your adapter's `getPermissions()` method

## Step 5: Pass the WebSocket Through

If a web server (nginx, Traefik, …) sits in front of Nuxt, it must pass
`/api/blokkli/agent` and the paths below it to Nuxt with the WebSocket upgrade
headers (`Upgrade`, `Connection: upgrade`, HTTP/1.1) and long read and send
timeouts. A Content-Security-Policy needs the WebSocket in `connect-src`
(`'self'` covers the same origin; see
[Security](/security#content-security-policy)), and basic auth in front of the
site must let these paths through.

If people you don't know can use the agent, also limit the open connections (see
[Security](/security#the-agent-s-server)).

## Step 6: Start Chatting

Start your dev server and open the editor. You'll see a new button at the bottom
of the sidebar on the right. Click it to open the agent and start chatting.

## Next Steps

- [Configuration](/modules/agent/configuration) — all options and environment
  variables
- [Adapter Methods](/modules/agent/adapter) — full reference for adapter
  integration
- [Custom Tools](/modules/agent/custom-tools) — add project-specific tools
