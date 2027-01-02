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
  weight: 800,
  scope: 'site',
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

| Property    | Type                                          | Description                                                |
| ----------- | --------------------------------------------- | ---------------------------------------------------------- |
| `id`        | `string`                                      | Unique section identifier                                  |
| `title`     | `string`                                      | Section heading in the assembled prompt                    |
| `weight`    | `number`                                      | Position among the sections of its scope (lower = earlier) |
| `scope`     | `'site' \| 'skills' \| 'pageType' \| 'page'?` | What the section is written from (see below)               |
| `getPrompt` | `(context) => string \| null`                 | Returns the prompt text, or `null` to exclude              |

### Scopes

A section's `scope` says what it's written from, and its `getPrompt` gets only
that:

| Scope        | Written from                                     | Its context                                                   | The same text for              |
| ------------ | ------------------------------------------------ | ------------------------------------------------------------- | ------------------------------ |
| `'site'`     | Nothing of the page                              | `tools`, `isDebugMode`                                        | every conversation of a site   |
| `'skills'`   | The page's skills                                | also `skills`                                                 | the pages with the same skills |
| `'pageType'` | The page's type, not which page it is            | also `pageContext`, without `entityUuid` and `sourceLanguage` | the pages of a type            |
| `'page'`     | The page itself. The default when it's left out. | all of `pageContext`                                          | the conversations on a page    |

The system prompt is the `site` sections, then the `skills` ones, then the
`pageType` ones, then the `page` ones. A provider's cache reads the beginning of
a request that is the same as an earlier request's, so what more conversations
share stands first: every conversation of a site reads the tools and the `site`
sections from the cache, whatever the page and whoever the user, and every
conversation on a page of a type everything up to the page's own part
(Anthropic: a breakpoint where each of the first three scopes ends; OpenAI:
automatic prefix caching).

- **A project's rules are a `site` section.** What you say about a kind of page
  is a `pageType` section. `skills` is there for the list of skills: a project
  rarely needs it.
- **`page` is for what names the one page:** its UUID, its source language. The
  `page` sections stand last and have no breakpoint of their own, since no other
  page could read them: a provider caches them with the conversation's messages,
  and every conversation writes them anew. A section without a `scope` is a
  `page` section, so give a section about a kind of page its `pageType`.
- **The types do the checking:** a `site` section whose `getPrompt` reads
  `context.pageContext` doesn't compile, nor does a `pageType` section that
  reads `pageContext.entityUuid`.
- **Don't get around them.** A `site` section that has something of the page or
  the user another way (a value from a request, a global) is another text on
  every page, and ends there what conversations share, without a sign.
- **`pageContext.interfaceLanguage` is the user's:** a text written from it is
  shared only by the users with that language.

### Weight System

Within its scope, the `weight` says where a section stands: lower weights come
first. The built-in sections:

| Scope      | Weight  | Built-in Section                                                    |
| ---------- | ------- | ------------------------------------------------------------------- |
| `site`     | 100     | Who the agent is, and for whom                                      |
| `site`     | 200     | How a page is built                                                 |
| `site`     | 300     | What the editor tells the agent: its notes, the edit modes, history |
| `site`     | 400     | How the agent works                                                 |
| `site`     | 500     | When to make a plan                                                 |
| `site`     | 600     | Talking to the user                                                 |
| `site`     | 700     | What the agent doesn't do                                           |
| `site`     | 10000   | Tools to load                                                       |
| `skills`   | 900     | Skills                                                              |
| `pageType` | 810–830 | The paragraph types, fragments and search tabs                      |
| `page`     | 800     | The page: its UUID, its fields, its source language                 |

Place custom sections where they make sense. For general project rules, a `site`
section with a weight around 800 works well: after the built-in rules, which it
can then refine, and before the list of tools.

Write a section for the model that reads it: plain sentences, a rule with its
reason, each fact once. The built-in sections hold only what every conversation
needs; what only some tasks need is a [skill](./custom-skills), which the model
loads for them.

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

The `getPrompt` function receives the context of the section's scope. Each scope
has what the one before it has, and more:

| Property      | Scopes                       | Type                                                           | Description                                                                                                                                                                                                                                                    |
| ------------- | ---------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tools`       | all                          | `{ name, description, summary?, category, modes, deferred }[]` | Every tool of the conversation. `deferred`: the model loads it with `load_tools` before using it. `summary`: what the tool is for, if its definition says                                                                                                      |
| `isDebugMode` | all                          | `boolean`                                                      | Whether debug mode is enabled                                                                                                                                                                                                                                  |
| `skills`      | `skills`, `pageType`, `page` | `{ name, label, description, tools }[]`                        | Every skill of the page, with its English label. Not its text: the model loads that                                                                                                                                                                            |
| `pageContext` | `pageType`, `page`           | `StablePageContext`                                            | What stays as it is while the editor is open: the page's type and bundle, its fields, the bundles, the UI language. Only in a `page` section: the page's UUID (`entityUuid`) and its source language (`sourceLanguage`, for a page that can have translations) |

### Context-Aware Example

```ts
export default defineBlokkliAgentSystemPrompt({
  id: 'news-rules',
  title: 'News Rules',
  weight: 550,
  scope: 'pageType',
  getPrompt: (context) => {
    // Only for news pages: every news page gets this text.
    if (context.pageContext.entityBundle !== 'news') {
      return null
    }
    return `- A news page starts with a lead of at most two sentences\n- For German content: use formal German (Sie-Form)`
  },
})
```
