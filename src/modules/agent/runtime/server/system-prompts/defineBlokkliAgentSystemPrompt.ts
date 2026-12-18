import type { SystemPromptDefinition } from './types'

/**
 * Define a blökkli agent system prompt section.
 *
 * System prompt sections are collected at build time and assembled into the
 * full system prompt when a conversation begins. Each section has a weight
 * that determines its position.
 *
 * @example
 * ```ts
 * export default defineBlokkliAgentSystemPrompt({
 *   id: 'my-section',
 *   title: 'My Section',
 *   weight: 550,
 *   getPrompt: (context) => {
 *     return `Custom prompt content based on ${context.pageContext.bundleLabel}`
 *   },
 * })
 * ```
 */
export function defineBlokkliAgentSystemPrompt(
  definition: SystemPromptDefinition,
): SystemPromptDefinition {
  return definition
}
