import { capResult } from './resultCap'
import type { GenericToolResultBlock } from './types'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * One tool result, as it is recorded in the conversation.
 *
 * A result is a string for the model (both providers' APIs take a string). It
 * is recorded once and sent as it is from then on: nothing shortens or
 * replaces it later. So this is where its length is capped, and where a
 * result that reports an error is marked as one.
 */
export class ToolResult {
  private constructor(
    private readonly content: string,
    private readonly isError: boolean,
    private readonly references: string[] = [],
  ) {}

  /**
   * From the content of a `tool_result` block. A result with an `error` text
   * is an error, whatever the flag says.
   */
  static fromWire(content: string, isError?: boolean): ToolResult {
    return new ToolResult(
      capResult(content),
      !!isError || reportsError(content),
    )
  }

  /**
   * From what a client tool returned. Its `agentMessage` reaches the model as
   * `label`.
   */
  static fromClientResult(result: unknown): ToolResult {
    let value = result
    if (isRecord(value) && 'agentMessage' in value) {
      const { agentMessage, ...rest } = value
      value = { ...rest, label: agentMessage }
    }
    return ToolResult.of(value)
  }

  /** From a value a server tool returns. */
  static of(value: unknown): ToolResult {
    return ToolResult.fromWire(JSON.stringify(value) ?? 'null')
  }

  /**
   * A result that makes tools available to the model: where the provider
   * defers tools, their names are all the model gets of it. `value` is the
   * result elsewhere, and for a person who reads the conversation.
   */
  static references(tools: string[], value: unknown): ToolResult {
    return new ToolResult(JSON.stringify(value) ?? 'null', false, tools)
  }

  /** A failed call: malformed input, a refused tool, a cancelled call. */
  static error(message: string): ToolResult {
    return ToolResult.fromWire(JSON.stringify({ error: message }), true)
  }

  /** The content of its `tool_result` block. */
  toWire(): string {
    return this.content
  }

  isErrorResult(): boolean {
    return this.isError
  }

  /** Its `tool_result` block, for the call it answers. */
  toBlock(toolUseId: string): GenericToolResultBlock {
    return {
      type: 'tool_result',
      tool_use_id: toolUseId,
      content: this.content,
      ...(this.isError ? { is_error: true } : {}),
      ...(this.references.length ? { references: this.references } : {}),
    }
  }
}

/** Whether the content is an object with a non-empty `error` text. */
function reportsError(content: string): boolean {
  // Only an object can; this also keeps a long text from being parsed.
  if (!content.startsWith('{')) return false
  try {
    const parsed: unknown = JSON.parse(content)
    return (
      isRecord(parsed) &&
      typeof parsed.error === 'string' &&
      parsed.error.length > 0
    )
  } catch {
    return false
  }
}
