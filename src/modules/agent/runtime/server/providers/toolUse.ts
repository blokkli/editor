import type { StreamEvent } from './types'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * The event of a complete tool call, from the input as the model wrote it.
 *
 * An input that isn't a JSON object (cut off at the response's token limit,
 * or simply wrong) can't be sent back to the model as written: the call is
 * recorded with an empty input and marked, so that it gets an error for a
 * result.
 */
export function toolUseEvent(
  id: string,
  name: string,
  inputJson: string,
): StreamEvent & { type: 'block' } {
  let input: unknown
  try {
    input = JSON.parse(inputJson || '{}')
  } catch {
    input = undefined
  }
  if (isRecord(input)) {
    return { type: 'block', block: { type: 'tool_use', id, name, input } }
  }
  return {
    type: 'block',
    block: { type: 'tool_use', id, name, input: {} },
    malformed: true,
  }
}
