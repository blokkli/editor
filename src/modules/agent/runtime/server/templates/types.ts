import type { StreamTemplateName } from '../skills/types'

export type FieldInput = {
  uuid: string
  fieldName: string
  currentValue: string
  fieldType: 'plain' | 'markup'
  /**
   * While a translation is edited and made from the source language, whose
   * text is then `currentValue`: the translation that the field has now.
   */
  translation?: string
}

export type TemplateResult = {
  systemPrompt: string
  userMessage: string
}

/**
 * A kind of field edit stream: what the writer is told about its task.
 *
 * A request has two parts. The system prompt is written from nothing of the
 * page: `system`, the writing rules (a skill's, or `defaultInstructions`) and
 * the format. The user's message has what comes from the page and from the
 * conversation: the fields, then `task`.
 */
export type StreamTemplateDefinition<TParams = unknown> = {
  name: StreamTemplateName
  /**
   * Who the writer is, what the user's message has, and the task's own rules.
   * The same for every request of the template.
   */
  system: string
  /**
   * What follows the fields in the user's message: the task, with what it
   * needs from the page beside the fields' texts.
   */
  task: (params: TParams, fields: FieldInput[]) => string
  /**
   * Writing rules for a site without its own: left out when a skill has
   * rules for this template.
   */
  defaultInstructions?: string
}
