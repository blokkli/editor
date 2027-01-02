import type { StreamTemplateDefinition } from './types'

/**
 * Define a stream template: a kind of request that `delegate_text_rewrite`
 * hands to the writing model. See `StreamTemplateDefinition` for what goes
 * into the system prompt and what into the user's message.
 *
 * @example
 * ```ts
 * export default defineStreamTemplate<{ instruction: string }>({
 *   name: 'rewrite',
 *   system: 'You rewrite texts of a page of a website. …',
 *   task: (params) => params.instruction,
 * })
 * ```
 */
export function defineStreamTemplate<TParams>(
  definition: StreamTemplateDefinition<TParams>,
): StreamTemplateDefinition<TParams> {
  return definition
}
