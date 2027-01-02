import type { AgentModelDefinition } from './types'

/**
 * The model that the conversations run with: the one flagged `isDefault`, or
 * the first configured model as a fallback.
 */
export function getDefaultModel(
  models: AgentModelDefinition[],
): AgentModelDefinition | undefined {
  return models.find((m) => m.isDefault) || models[0]
}

/** Whether the model that the conversations run with takes images. */
export function takesImages(models: AgentModelDefinition[]): boolean {
  return getDefaultModel(models)?.images !== false
}
