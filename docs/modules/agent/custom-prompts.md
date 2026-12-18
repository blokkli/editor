# Prompts & System Prompts

The agent supports two types of customization for prompts: **user prompts**
(quick-action suggestions) and **system prompt sections** (instructions injected
into the LLM system prompt).

## User Prompts

User prompts are clickable suggestions shown in the dropdown of a selected block
and, opt-in, on the welcome screen of the agent panel. They provide shortcuts
for common tasks.

### File Location

Place prompt files in `blokkli/prompts/` in the Nuxt app's root directory, next
to `nuxt.config.ts` (not in `app/`):

```
blokkli/
  prompts/
    translate-to-german.ts
    summarize-page.ts
```

### Defining a Prompt

```ts
// blokkli/prompts/translate-to-german.ts
import { defineBlokkliAgentPrompt } from '#blokkli/agent/app/composables'

export default defineBlokkliAgentPrompt({
  id: 'translate_to_german',
  getLabel: () => 'Auf Deutsch übersetzen...',
  getPrompt: () => {
    return `Übersetze die ausgewählten Blöcke auf Deutsch. Verwende dazu das
get_content_fields Tool für den Block. Dann verwende update_text_fields um
mehrere Texte auf einmal zu übersetzen. Falls verfügbar, verwende passende
Skills.`
  },
  getUserPrompt: () => {
    return 'Übersetze die ausgewählten Blöcke auf Deutsch.'
  },
})
```

### Properties

| Property        | Type                      | Description                                                        |
| --------------- | ------------------------- | ------------------------------------------------------------------ |
| `id`            | `string`                  | Unique prompt identifier                                           |
| `contexts`      | `('item' \| 'welcome')[]` | Optional. Where the prompt is offered. Defaults to `['item']`.     |
| `getLabel`      | `(app) => string`         | Label shown on the button                                          |
| `getPrompt`     | `(app) => string`         | Full prompt text sent to the LLM                                   |
| `getUserPrompt` | `(app) => string`         | Optional. Text shown in the conversation. Defaults to `getPrompt`. |
| `tools`         | `string[]`                | Optional. Lazy tools to load with the prompt.                      |
| `skills`        | `string[]`                | Optional. Skills to load with the prompt.                          |
| `preExecute`    | `(ctx) => Promise<…>`     | Optional. Runs in the editor before the prompt is sent (below).    |

The `getUserPrompt` property is useful when the actual prompt contains detailed
tool instructions that would clutter the conversation UI. The user sees the
short version while the LLM receives the detailed one.

A prompt that names `tools` or `skills` says what it needs: the routing request,
which otherwise picks them for a conversation's first message, isn't made.

`preExecute` gets `{ app, selectedBlocks, runTool }` and saves the model round
trips for calls that the prompt always begins with. It can return
`preSeededResults` (tools it ran itself with `runTool`: the model gets the calls
with their results) and `autoExecuteTools` (calls the editor makes before the
model's first response).

### Where a Prompt Is Offered

By default a prompt is only offered in the dropdown of a selected block
(`contexts: ['item']`), where a selection is guaranteed. Add `'welcome'` to also
show it on the welcome screen of the agent panel:

```ts
export default defineBlokkliAgentPrompt({
  id: 'summarize_page',
  contexts: ['item', 'welcome'],
  getLabel: () => 'Summarize the page',
  getPrompt: () => 'Write a short summary of the entire page.',
})
```

::: warning

On the welcome screen usually **nothing is selected**. A prompt offered there
must be written to work without a selection — a wording like "translate the
selected blocks" tells the LLM that nothing was selected. Prompts whose
`preExecute` reads `selectedBlocks` need a fallback for the empty case.

:::

### Prompt Factories

Use a factory to create prompts dynamically based on runtime state:

```ts
import { defineBlokkliAgentPrompt } from '#blokkli/agent/app/composables'

export default defineBlokkliAgentPrompt({
  resolve: (app) => {
    const lang = app.context.value.language
    return {
      id: `translate_to_${lang}`,
      getLabel: () => `Translate to ${lang}`,
      getPrompt: () => `Translate all blocks to ${lang}.`,
    }
  },
})
```

The `resolve` function receives the `BlokkliApp` instance and can return a
single prompt or an array of prompts.

---

## System Prompt Sections

System prompt sections are additional instructions injected into the LLM system
prompt. Use them to add project-specific rules, context, or behavior
modifications.

### File Location

Place system prompt files in `blokkli/system-prompts/` in the Nuxt app's root
directory:

```
blokkli/
  system-prompts/
    project-rules.ts
    content-guidelines.ts
```

::: warning

System prompts run on the **server** (Nitro), not in the browser. Use the
server-side import path.

:::

### Defining a System Prompt Section

```ts
// blokkli/system-prompts/project-rules.ts
import { defineBlokkliAgentSystemPrompt } from '#blokkli/agent/server/system-prompts'

export default defineBlokkliAgentSystemPrompt({
  id: 'project-rules',
  title: 'Project Rules',
  weight: 550,
  cacheGroup: 'static',
  getPrompt: () => {
    // The title becomes the section's heading ("## Project Rules").
    return `- Always use formal language (Sie/Vous) in German and French content
- Image blocks must always have alt text
- Never delete the hero section
`
  },
})
```

### Properties

| Property     | Type                          | Description                                   |
| ------------ | ----------------------------- | --------------------------------------------- |
| `id`         | `string`                      | Unique section identifier                     |
| `title`      | `string`                      | Section heading in the assembled prompt       |
| `weight`     | `number`                      | Position in the prompt (lower = earlier)      |
| `cacheGroup` | `'static' \| 'per-page'?`     | Cache strategy (see below)                    |
| `getPrompt`  | `(context) => string \| null` | Returns the prompt text, or `null` to exclude |

### Weight System

The sections of the `static` cache group come first, then those of `per-page`
(see below). Within its group, the `weight` says where a section stands: lower
weights come first. The built-in sections:

| Group      | Weight  | Built-in Section                       |
| ---------- | ------- | -------------------------------------- |
| `static`   | 100     | Introduction                           |
| `static`   | 200     | Architecture concepts                  |
| `static`   | 300     | Workflow guidelines                    |
| `static`   | 600     | Important rules                        |
| `static`   | 650     | Edit modes                             |
| `static`   | 9000    | Plans                                  |
| `per-page` | 400     | Interaction rules                      |
| `per-page` | 700     | Security                               |
| `per-page` | 800–820 | Page context, block bundles, fragments |
| `per-page` | 900     | Available skills                       |
| `per-page` | 1000    | Tools to load                          |

Place custom sections where they make sense. For general project rules, a
`static` section with a weight around 550 (between workflow and important rules)
works well. A `per-page` section with that weight stands between the interaction
rules and security.

### Cache Groups

The `cacheGroup` says what a section is written from:

| Value        | Behavior                                                         |
| ------------ | ---------------------------------------------------------------- |
| `'static'`   | The same text for every page and user.                           |
| `'per-page'` | Written from the page's context. The default when it's left out. |

Prompts are sorted by cache group (`static` → `per-page`), then by weight within
each group. So every conversation's system prompt begins with the same static
sections, which the provider's cache reads across conversations (Anthropic:
explicit breakpoints; OpenAI: automatic prefix caching).

### Rendered Once

The system prompt is rendered once, with a conversation's first message, and
sent as it is with every request after it. A request has to begin exactly as the
one before it did: the provider's cache only reads an unchanged beginning, and
the model can only rely on instructions that stay what they were.

So `getPrompt` is called once per conversation, and its context holds nothing
that changes while a conversation runs. The page's title, its language, whether
it's published and the edit mode reach the model with the user's messages, as
notes of the editor; a plan's progress is in the results of the plan's tools;
what is loaded is in the conversation. A section can't read them (the types
don't have them), and it must not get them another way (a timestamp, a counter,
a value from a request).

To give the model rules for a language or a mode, write the rule with its
condition ("For German content: …"), or put the rules into a
[skill](./custom-skills).

### Context Object

The `getPrompt` function receives a `SystemPromptContext`:

| Property         | Type                                       | Description                                                                                            |
| ---------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `pageContext`    | `StablePageContext`                        | What stays as it is while the editor is open: the page's type and bundle, the bundles, the UI language |
| `resolvedSkills` | `ResolvedSkill[]`                          | Every skill that is available for this page                                                            |
| `tools`          | `{ name, description, modes, deferred }[]` | Every tool of the conversation. `deferred`: the model loads it with `load_tools` before using it       |
| `isDebugMode`    | `boolean`                                  | Whether debug mode is enabled                                                                          |

### Context-Aware Example

```ts
export default defineBlokkliAgentSystemPrompt({
  id: 'news-rules',
  title: 'News Rules',
  weight: 550,
  cacheGroup: 'per-page',
  getPrompt: (context) => {
    // Only for news pages: the page's bundle doesn't change.
    if (context.pageContext.entityBundle !== 'news') {
      return null
    }
    return `- A news page starts with a lead of at most two sentences\n- For German content: use formal German (Sie-Form)`
  },
})
```
