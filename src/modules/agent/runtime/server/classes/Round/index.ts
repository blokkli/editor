import type {
  GenericContentBlock,
  GenericSkillBlock,
  GenericTextBlock,
  GenericToolUseBlock,
} from '../../../shared/types'
import { ToolResult } from '../../../shared/toolResult'
import type { ConversationLog } from '../ConversationLog'

/**
 * One response of the model, with its tool calls and their results.
 *
 * It collects the response's blocks as the provider hands them over, and each
 * call's result as the tool returns it. All of it is appended to the log in
 * one step ({@link appendTo}), so the log never holds a part of a response,
 * or a call without its result.
 */
export class Round {
  private readonly blocks: GenericContentBlock[] = []
  private readonly results = new Map<string, ToolResult>()
  private readonly after: (GenericTextBlock | GenericSkillBlock)[] = []

  /** A block of the response: complete, and as it was received. */
  received(block: GenericContentBlock): void {
    // The API refuses an empty text block in a request.
    if (block.type === 'text' && !block.text) return
    this.blocks.push(block)
  }

  /**
   * The result of one of the response's calls. Until the round is appended,
   * a call's result can still be replaced.
   */
  result(toolUseId: string, result: ToolResult): void {
    this.results.set(toolUseId, result)
  }

  /** Text for the model after the results: a loaded skill's. */
  attach(...blocks: (GenericTextBlock | GenericSkillBlock)[]): void {
    this.after.push(...blocks)
  }

  get calls(): GenericToolUseBlock[] {
    return this.blocks.filter((block) => block.type === 'tool_use')
  }

  /** Whether a tool has returned a result in this round. */
  get hasResults(): boolean {
    return this.results.size > 0
  }

  /** The response's text. */
  get text(): string {
    return this.blocks
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('\n')
      .trim()
  }

  /**
   * Appends the response and the results of its calls, in the calls' order.
   * A response without blocks appends nothing.
   */
  appendTo(log: ConversationLog): void {
    if (!this.blocks.length) return
    log.append({ kind: 'response', blocks: [...this.blocks] })

    const calls = this.calls
    if (!calls.length) return
    log.append({
      kind: 'results',
      blocks: [
        ...calls.map((call) =>
          // The API refuses a call without a result.
          (
            this.results.get(call.id) ??
            ToolResult.error("The tool call wasn't run.")
          ).toBlock(call.id),
        ),
        ...this.after,
      ],
    })
  }
}
