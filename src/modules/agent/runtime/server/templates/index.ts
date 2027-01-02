import type {
  FieldInput,
  StreamTemplateDefinition,
  TemplateResult,
} from './types'
import { OUTPUT_FORMAT, fieldsBlock } from './utils'
import fixReadability from './definitions/fixReadability'
import translate from './definitions/translate'
import rewrite from './definitions/rewrite'
import generateContent from './definitions/generateContent'

export { defineStreamTemplate } from './defineStreamTemplate'
export type {
  FieldInput,
  TemplateResult,
  StreamTemplateDefinition,
} from './types'

type FixReadabilityParams = Parameters<(typeof fixReadability)['task']>[0]
type TranslateParams = Parameters<(typeof translate)['task']>[0]
type RewriteParams = Parameters<(typeof rewrite)['task']>[0]
type GenerateContentParams = Parameters<(typeof generateContent)['task']>[0]

export type TemplateCall =
  | { template: 'fix_readability'; templateParams: FixReadabilityParams }
  | { template: 'translate'; templateParams: TranslateParams }
  | { template: 'rewrite'; templateParams: RewriteParams }
  | { template: 'generate_content'; templateParams: GenerateContentParams }

const templates: StreamTemplateDefinition<unknown>[] = [
  fixReadability as StreamTemplateDefinition<unknown>,
  translate as StreamTemplateDefinition<unknown>,
  rewrite as StreamTemplateDefinition<unknown>,
  generateContent as StreamTemplateDefinition<unknown>,
]

/**
 * The request of a field edit stream.
 *
 * The system prompt has nothing of the page: the template's own text, the
 * writing rules and the format. The rules are the site's (`siteRules`: the
 * text of the skills that name the template), or else the template's
 * defaults, never both. The user's message has the fields and then the task.
 * Text from the page so never has the system's standing, and every request
 * of a template on a site has the same system prompt.
 */
export function resolveTemplate(
  call: TemplateCall,
  fields: FieldInput[],
  siteRules?: string,
): TemplateResult {
  const template = templates.find((t) => t.name === call.template)
  if (!template) {
    throw new Error(`Unknown stream template: ${call.template}`)
  }

  const rules = siteRules
    ? `## The site's writing rules\n\nWhat you write follows them.\n\n${siteRules.trim()}`
    : template.defaultInstructions
      ? `## How to write\n\n${template.defaultInstructions}`
      : null

  return {
    systemPrompt: [template.system, rules, OUTPUT_FORMAT]
      .filter(Boolean)
      .join('\n\n'),
    userMessage: `${fieldsBlock(fields)}\n\n${template.task(call.templateParams, fields)}`,
  }
}
