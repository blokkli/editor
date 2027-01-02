import type {
  GenericContentBlock,
  GenericSkillBlock,
  GenericTextBlock,
  GenericToolUseBlock,
  ImageRef,
} from '../../../shared/types'
import { ToolResult } from '../../../shared/toolResult'
import { samePlan } from '../../helpers/plan'
import type { ServerPlan } from '../../helpers/plan'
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
  private blocks: GenericContentBlock[] = []
  private readonly results = new Map<string, ToolResult>()
  private readonly after: (GenericTextBlock | GenericSkillBlock)[] = []
  /** The text written so far of a block that isn't complete. */
  private open = ''
  /** What the request took of the model's context, if it was reported. */
  private contextTokens: number | undefined

  /** The request's whole input in tokens, as the provider reported it. */
  took(contextTokens: number): void {
    this.contextTokens = contextTokens
  }

  /** Text of the block the model is writing, as it's shown to the user. */
  streamed(text: string): void {
    this.open += text
  }

  /** A block of the response: complete, and as it was received. */
  received(block: GenericContentBlock): void {
    // The block has what was written of it.
    if (block.type === 'text') this.open = ''
    // The API refuses an empty text block in a request.
    if (block.type === 'text' && !block.text) return
    this.blocks.push(block)
  }

  /**
   * The response ends here, before the model has finished it: the text
   * written of its last block is all of that block. A tool call that isn't
   * complete was never received, so it isn't part of the response.
   */
  stop(): void {
    // The API refuses a text block without anything but space.
    if (this.open.trim()) this.blocks.push({ type: 'text', text: this.open })
    this.open = ''
  }

  /**
   * Leaves out a call whose input the model never finished (the response
   * reached its output limit): it can't be sent back as it was written.
   */
  drop(toolUseId: string): void {
    this.blocks = this.blocks.filter(
      (block) => block.type !== 'tool_use' || block.id !== toolUseId,
    )
    this.results.delete(toolUseId)
  }

  /**
   * The blocks that are recorded: all of them, but for reasoning that
   * nothing follows. Such reasoning belongs to what the model would have
   * written next (the response was stopped, or cut off), and a response
   * that is only reasoning has nothing to send back. The newest reasoning
   * may always be left out.
   */
  private get recorded(): GenericContentBlock[] {
    const end = this.blocks.findLastIndex((block) => block.type !== 'reasoning')
    return this.blocks.slice(0, end + 1)
  }

  /** Whether the response has nothing to record, not even unfinished text. */
  get isEmpty(): boolean {
    return !this.recorded.length && !this.open.trim()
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

  /** The skills this round has loaded, by name. */
  get skills(): string[] {
    return this.after.flatMap((block) =>
      block.type === 'skill' ? [block.name] : [],
    )
  }

  /** The tools this round's results have made available, by name. */
  get tools(): string[] {
    return [...this.results.values()].flatMap((result) => [...result.tools])
  }

  /** The block the response ends with, so far. */
  get last(): GenericContentBlock | undefined {
    return this.recorded.at(-1)
  }

  get calls(): GenericToolUseBlock[] {
    return this.blocks.filter((block) => block.type === 'tool_use')
  }

  /**
   * The images of the results so far that the model gets. They take room in
   * every request from now on, and the log doesn't count them yet.
   */
  get keptImages(): ImageRef[] {
    return [...this.results.values()].flatMap((result) => result.keptImages)
  }

  /** Whether a tool has returned a result in this round. */
  get hasResults(): boolean {
    return this.results.size > 0
  }

  /** Whether a call of the response has failed, so far. */
  get hasFailure(): boolean {
    return [...this.results.values()].some((result) => result.isErrorResult())
  }

  /** Whether a call of the response has a result that isn't an error. */
  get hasSuccess(): boolean {
    return [...this.results.values()].some((result) => !result.isErrorResult())
  }

  /**
   * How many of the response's calls were refused with a handle for a retry
   * so far. The next one's handle is numbered after them.
   */
  get refusals(): number {
    return [...this.results.values()].filter((result) => result.refused).length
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
   *
   * `plan` is the plan as the response's calls left it. It's recorded with
   * their results if they changed it: only a call does.
   */
  appendTo(log: ConversationLog, plan: ServerPlan | null = log.plan): void {
    const blocks = this.recorded
    if (!blocks.length) return
    log.append({
      kind: 'response',
      ...(this.contextTokens === undefined
        ? {}
        : { contextTokens: this.contextTokens }),
      blocks,
    })

    const calls = this.calls
    if (!calls.length) return
    const results = calls.map((call) => ({
      call,
      // The API refuses a call without a result.
      result:
        this.results.get(call.id) ??
        ToolResult.error("The tool call wasn't run."),
    }))
    // The images of the results that the model can't get. By their id, as
    // for a message: a picture that two results of the response have is
    // lost in both when the second found no room. The summary that follows
    // makes room for another look.
    const lostImages = results.flatMap(({ result }) => result.lostImages)
    log.append({
      kind: 'results',
      // A copy: the plan goes on changing.
      ...(samePlan(plan, log.plan) ? {} : { plan: structuredClone(plan) }),
      ...(lostImages.length ? { lostImages } : {}),
      blocks: [
        ...results.map(({ call, result }) => result.toBlock(call.id)),
        ...this.after,
      ],
    })
  }
}
