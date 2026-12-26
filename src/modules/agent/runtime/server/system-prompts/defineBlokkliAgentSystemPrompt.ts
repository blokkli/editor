import type { SystemPromptDefinition } from './types'

/**
 * Define a blökkli agent system prompt section.
 *
 * System prompt sections are collected at build time and assembled into the
 * full system prompt when a conversation begins. A section's `scope` says
 * what it's written from (`site`, `skills` or `page`, the default), and its
 * context has only that: the sections of the site come first, since every
 * conversation shares them in the provider's cache. Within its scope, a
 * section's weight says where it stands.
 *
 * @example
 * ```ts
 * // A project's rules: the same in every conversation.
 * export default defineBlokkliAgentSystemPrompt({
 *   id: 'project-rules',
 *   title: 'Project Rules',
 *   weight: 800,
 *   scope: 'site',
 *   getPrompt: () => '- Image blocks always have an alt text',
 * })
 *
 * // What is said about a kind of page.
 * export default defineBlokkliAgentSystemPrompt({
 *   id: 'news-rules',
 *   title: 'News Rules',
 *   weight: 550,
 *   getPrompt: (context) =>
 *     context.pageContext.entityBundle === 'news'
 *       ? '- A news page starts with a lead'
 *       : null,
 * })
 * ```
 */
export function defineBlokkliAgentSystemPrompt(
  definition: SystemPromptDefinition,
): SystemPromptDefinition {
  return definition
}
