import type { AgentModelDefinition, UsageTurn } from '../../shared/types'
import type { ProviderCapabilities } from '../providers/types'

/**
 * Model selection and per-turn usage accounting.
 */

/**
 * The model used for the main agent loop: the one flagged `isDefault`, or the
 * first configured model as a fallback.
 */
export function getDefaultModel(
  models: AgentModelDefinition[],
): AgentModelDefinition | undefined {
  return models.find((m) => m.isDefault) || models[0]
}

/**
 * The model of a field edit stream (rewrites and translations): the first
 * configured model, whichever is the default. Next to a larger default model,
 * a project lists a small one first.
 */
export function getStreamModel(
  models: AgentModelDefinition[],
): AgentModelDefinition | undefined {
  return models[0]
}

/**
 * What a request asks for when neither the project nor the provider says
 * more: a model that nothing is known about may allow no more.
 */
const DEFAULT_OUTPUT_TOKENS = 16384

/**
 * How many output tokens a request to the model asks for at most: what the
 * project set for the model, else what the provider knows that the model
 * allows, else 16,384. The model's thinking counts towards it, and the model
 * can't see it: it's what ends a response that runs away, not a length to
 * write to.
 */
export function outputLimit(
  model: AgentModelDefinition | null | undefined,
  capabilities: ProviderCapabilities,
): number {
  return (
    model?.maxOutputTokens ?? capabilities.outputTokens ?? DEFAULT_OUTPUT_TOKENS
  )
}

/**
 * Build a `UsageTurn` from a provider `message_end` event and the model that
 * produced it (for pricing). Returns undefined when token counts are absent,
 * so callers can skip emitting a usage message.
 */
export function createUsageTurn(
  event: {
    inputTokens?: number
    outputTokens?: number
    cacheCreationInputTokens?: number
    cacheReadInputTokens?: number
  },
  model: AgentModelDefinition | null | undefined,
): UsageTurn | undefined {
  if (event.inputTokens === undefined || event.outputTokens === undefined) {
    return undefined
  }
  return {
    inputTokens: event.inputTokens,
    outputTokens: event.outputTokens,
    cacheCreationInputTokens: event.cacheCreationInputTokens ?? 0,
    cacheReadInputTokens: event.cacheReadInputTokens ?? 0,
    pricing: model?.pricing ?? null,
  }
}
