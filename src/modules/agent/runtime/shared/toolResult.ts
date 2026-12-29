import { isRecord } from './isRecord'
import { capResult } from './resultCap'
import type { GenericToolResultBlock, ImageRef, RefusedCall } from './types'

/**
 * One tool result, as it is recorded in the conversation.
 *
 * A result is a string for the model (both providers' APIs take a string),
 * and the images that the tool returned beside it, if any. It is recorded
 * once and sent as it is from then on: nothing shortens or replaces it later.
 * So this is where its length is capped, and where a result that reports an
 * error is marked as one.
 */
export class ToolResult {
  private constructor(
    private readonly content: string,
    private readonly isError: boolean,
    private readonly references: string[] = [],
    /** What is kept of the call for a retry, if it was refused with one. */
    readonly refused?: RefusedCall,
    /** No change of the call can make it succeed: it's offered no retry. */
    private readonly isDenied = false,
    /** The images that the tool returned beside its text. */
    private readonly images: readonly ImageRef[] = [],
    /** The ids of those that the model can't get. */
    readonly lostImages: readonly string[] = [],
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

  /** The tools this result makes available to the model, by name. */
  get tools(): readonly string[] {
    return this.references
  }

  /** A failed call: malformed input, a refused tool, a cancelled call. */
  static error(message: string): ToolResult {
    return ToolResult.fromWire(JSON.stringify({ error: message }), true)
  }

  /**
   * A failed call that no change of its input can make succeed: the user
   * may not do what it asks. Recorded as any error, and never offered a
   * retry (`refusedAs`).
   */
  static denied(message: string): ToolResult {
    return new ToolResult(
      capResult(JSON.stringify({ error: message })),
      true,
      [],
      undefined,
      true,
    )
  }

  /**
   * This error as the result of a refused call that the model can make
   * again with changes: `hint` says how, after the error's text, and the
   * block keeps `refused` for it. A result without an error text stays as
   * it is, and so does a denial.
   */
  refusedAs(refused: RefusedCall, hint: string): ToolResult {
    if (this.isDenied) return this
    const report = errorReport(this.content)
    if (!report) return this
    return new ToolResult(
      capResult(JSON.stringify({ ...report, error: report.error + hint })),
      true,
      this.references,
      refused,
    )
  }

  /**
   * This result with the images that the tool returned beside it. `lost`
   * names those that the model can't get: the entry that records the result
   * says so, and a request then has a sentence in their place.
   *
   * An error has none: a provider may refuse an error with an image, and the
   * result is sent with every request from then on.
   */
  withImages(images: ImageRef[], lost: string[] = []): ToolResult {
    if (!images.length || this.isError) return this
    return new ToolResult(
      this.content,
      this.isError,
      this.references,
      this.refused,
      this.isDenied,
      images,
      lost.filter((id) => images.some((image) => image.id === id)),
    )
  }

  /** Its images that the model gets: they take room in every request. */
  get keptImages(): ImageRef[] {
    return this.images.filter((image) => !this.lostImages.includes(image.id))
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
      ...(this.refused ? { refused: this.refused } : {}),
      ...(this.images.length ? { images: [...this.images] } : {}),
    }
  }
}

/** The content, if it is an object with a non-empty `error` text. */
function errorReport(
  content: string,
): (Record<string, unknown> & { error: string }) | null {
  // Only an object can be; this also keeps a long text from being parsed.
  if (!content.startsWith('{')) return null
  try {
    const parsed: unknown = JSON.parse(content)
    return isRecord(parsed) &&
      typeof parsed.error === 'string' &&
      parsed.error.length > 0
      ? { ...parsed, error: parsed.error }
      : null
  } catch {
    return null
  }
}

/** Whether the content is an object with a non-empty `error` text. */
function reportsError(content: string): boolean {
  return errorReport(content) !== null
}
