# Custom Skills

Skills are domain-specific guidelines that the LLM can load on demand. They're
ideal for style guides, content policies, brand guidelines, or language rules
that the LLM doesn't need in every conversation — only when relevant.

## How Skills Work

Skills are listed by name and description in the system prompt. When the LLM
determines it needs a skill, it calls the built-in `load_skills` tool (up to
three at once). The skill content is then injected into the conversation. The
tool is the same on every page, whatever skills the page has: it takes any name,
and answers for one that isn't a skill of the page. Skills are also loaded
before the first message by routing (see
[Configuration](/modules/agent/configuration#models)), and by
[prompts](/modules/agent/custom-prompts) that list them.

This keeps the base system prompt small while still giving the LLM access to
extensive domain knowledge when needed.

## File Location

Place skill files in `blokkli/skills/` in the Nuxt app's root directory, next to
`nuxt.config.ts` (not in `app/`). Each file default-exports a skill definition.
They are auto-discovered at build time. The `name` must be a string literal:
it's read at build time for the generated types. A skill with a computed name is
missing from them, so nothing can name it (a prompt's `skills`), and the build
warns.

```
blokkli/
  skills/
    brand-guidelines.ts
    content-policy.ts
```

::: warning

Skills run on the **server** (Nitro), not in the browser. Use the server-side
import path.

:::

## Defining a Skill

```ts
// blokkli/skills/brand-guidelines.ts
import { defineBlokkliAgentSkill } from '#blokkli/agent/server/skills'

export default defineBlokkliAgentSkill({
  name: 'brand-guidelines',
  label: 'Brand Guidelines',
  description:
    'Writing style and tone of voice guidelines. Load when creating or rewriting content.',
  getContents: () => {
    return `## Brand Voice

- Use active voice
- Keep sentences short (max 20 words)
- Address the reader directly ("you")
- Avoid jargon and buzzwords
`
  },
})
```

## Properties

| Property          | Type                                             | Description                                     |
| ----------------- | ------------------------------------------------ | ----------------------------------------------- |
| `name`            | `string`                                         | Unique identifier in kebab-case                 |
| `label`           | `string \| SkillLabel`                           | Human-readable label shown in the UI            |
| `description`     | `string`                                         | Tells the LLM when to use this skill            |
| `getContents`     | `(context: StablePageContext) => string \| null` | Returns the skill content, or `null` to hide it |
| `tools`           | `string[]?`                                      | Lazy tools to load together with the skill      |
| `streamTemplates` | `StreamTemplateName[]?`                          | See below                                       |

**`description`** is what the model reads to decide whether it loads the skill,
and what the routing request picks by (see
[Configuration](/modules/agent/configuration)): say which task the skill is for,
in the words a user would ask for it.

**`tools`** are loaded with the skill, whether the task at hand calls them or
not, and a loaded tool's definition is read with every later request of the
conversation. List the tools that the skill's usual task takes, and name the
others in its text: the model loads those with `load_tools` when it needs them.

## Rules for Rewrites and Translations

Some tools hand texts to a separate rewrite request: rewriting, fixing
readability, generating content and translating. A skill with `streamTemplates`
adds its content to those requests:

```ts
export default defineBlokkliAgentSkill({
  name: 'style-guide',
  label: 'Style guide',
  description: 'Writing rules. Load it before you write or check texts.',
  streamTemplates: [
    'rewrite',
    'generate_content',
    'fix_readability',
    'translate',
  ],
  getContents: () => `...`,
})
```

- **Every request** of a listed template gets it, whether or not the agent
  loaded the skill.
- **It replaces the template's default instructions**, e.g. "Keep the tone and
  the formality of the original" for translations. Say what still applies in the
  skill.
- **It's part of the request's system prompt**, as the site's writing rules. The
  model that writes sees only the fields and the task, so the text has to stand
  by itself: rules for writing, nothing about tools or the page.
- **The agent is told that the writer has them**, so it doesn't repeat them in
  its instruction.
- **A translation of texts that are translated already** (while a translation is
  edited) is made from the page's source language, and the request also has the
  translation that each field has now. The writer leaves a translation that
  still says what the text in the source language says as it is, corrects one
  that is outdated, incomplete or in another language, and uses the names and
  terms of the translations in what it writes: the page's path or other pages
  may use them too. For another wording of a translation that is right, the
  agent rewrites it by the user's instruction.
- **The site's translation service is for what has no translation yet.** It
  translates every text of a paragraph anew, in its own words. So the agent
  gives it the paragraphs that are still in the source language, and has the
  writer translate what has a translation, an outdated one too: only the writer
  keeps what is still right.
- **A translation leaves the editor's mark of an outdated translation.** The
  agent sees which paragraphs are marked, says so after a translation, and marks
  them as up to date once the user asks for it: that a translation is up to date
  is for a person to say.
- The templates: `rewrite`, `generate_content`, `fix_readability`, `translate`.

## Translatable Labels

The `label` property can be a plain string or an object with translations:

```ts
{
  label: {
    en: 'Plain Language',
    de: 'einfache Sprache',
    fr: 'Langage simple',
  },
}
```

When an object, `en` is required as the fallback. Other supported languages:
`de`, `fr`, `it`, `gsw_CH`.

## Context-Aware Skills

The `getContents` function receives the page's context. Return `null` to hide
the skill when it's not applicable:

```ts
export default defineBlokkliAgentSkill({
  name: 'news-rules',
  label: {
    en: 'News Writing Rules',
    de: 'Schreibregeln für News',
  },
  description: 'Structure and style rules for news pages.',
  getContents: (context) => {
    // Only for news pages
    if (context.entityBundle !== 'news') {
      return null
    }
    return `## News Writing Rules
...
`
  },
})
```

For a conversation, `getContents` is called once, when it begins: the list of
skills is part of the system prompt, which stays the same for the whole
conversation. (It's also called for the routing request, and for each rewrite
request of a skill with `streamTemplates`.) So the context (`StablePageContext`)
holds what stays as it is while the editor is open:

| Property            | Description                                      |
| ------------------- | ------------------------------------------------ |
| `entityType`        | Page entity type                                 |
| `entityBundle`      | Page bundle (e.g. `'article'`, `'landing_page'`) |
| `interfaceLanguage` | UI language code                                 |
| `bundles`           | Available block bundles                          |

The page's title, its content language, whether it's published and the edit mode
can change while a conversation runs, so the context doesn't have them. The
model gets them with the user's messages. For rules that depend on them, write
the condition into the skill's text ("For German content: …") and its
description ("Rules for German content").

## Full Example

This example provides German "Plain Language" guidelines:

```ts
// blokkli/skills/einfacheSprache.ts
import { defineBlokkliAgentSkill } from '#blokkli/agent/server/skills'

export default defineBlokkliAgentSkill({
  name: 'einfache-sprache',
  label: 'einfache Sprache',
  description:
    'Regeln für "einfache Sprache" auf Deutsch. Benutze dies wenn du Texte erstellen musst.',
  getContents: () => {
    return `## SPRACHLICHE RICHTLINIEN:

### Einfache Sprache

- Verwenden Sie allgemein bekannte Wörter.
- Ersetzen Sie Fach- und Fremdwörter durch alltagssprachliche Begriffe.
- Schreiben Sie kurze Sätze mit höchstens 15 Wörtern.
- Schreiben Sie nur einen Gedanken pro Satz.
...
`
  },
})
```

## Use Cases

- **Style guides** — brand voice, tone, writing conventions
- **Content policies** — what topics to avoid, compliance rules
- **Language rules** — grammar rules for specific languages
- **Template guidelines** — how to structure specific page types
- **Accessibility rules** — content accessibility requirements
