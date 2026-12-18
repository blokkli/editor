import type {
  GenericMessage,
  GenericContentBlock,
  GenericTextBlock,
  GenericSkillBlock,
  GenericToolResultBlock,
} from '../../../shared/types'
import { ToolResult } from '../../../shared/toolResult'

/**
 * One message of the conversation.
 *
 * `ConversationHistory` keeps a list of these. Every consumer (the providers,
 * the stored state, the transcript) gets the plain `GenericMessage` of
 * {@link toWire}, which is the same every time it's asked for.
 *
 * A message's kind is explicit (`kind`), not inferred from its content.
 */
export abstract class ConversationMessage {
  abstract readonly kind: 'userPrompt' | 'assistant' | 'toolRelay'
  abstract toWire(): GenericMessage

  /** A message from its wire form (a restored conversation). */
  static fromWire(msg: GenericMessage): ConversationMessage {
    if (msg.role === 'assistant') {
      return new AssistantMessage(msg.content)
    }
    if (
      Array.isArray(msg.content) &&
      msg.content.some((b) => b.type === 'tool_result')
    ) {
      return ToolRelayMessage.fromWire(msg)
    }
    return new UserPromptMessage(msg.content)
  }
}

/**
 * A user turn: the prompt's text, optionally preceded by auto-loaded skill
 * blocks.
 */
export class UserPromptMessage extends ConversationMessage {
  readonly kind = 'userPrompt' as const

  constructor(private readonly content: string | GenericContentBlock[]) {
    super()
  }

  toWire(): GenericMessage {
    return { role: 'user', content: this.content }
  }

  /** Pure: a copy with `text` merged in (string concat or appended text block). */
  appendText(text: string): UserPromptMessage {
    if (typeof this.content === 'string') {
      return new UserPromptMessage(this.content + '\n' + text)
    }
    return new UserPromptMessage([...this.content, { type: 'text', text }])
  }
}

/**
 * An assistant turn: an ordered list of text / reasoning / tool_use blocks
 * (or, rarely, a plain string when rehydrated), kept as they are.
 */
export class AssistantMessage extends ConversationMessage {
  readonly kind = 'assistant' as const

  constructor(private readonly content: string | GenericContentBlock[]) {
    super()
  }

  toWire(): GenericMessage {
    return { role: 'assistant', content: this.content }
  }
}

/** One tool result inside a relay. */
export type ToolRelayEntry = {
  toolUseId: string
  result: ToolResult
}

/**
 * A tool-result relay: `{ role: 'user', content: [tool_result, ...auxBlocks] }`.
 * The protocol encodes tool results as user-role messages; this class makes that
 * explicit.
 */
export class ToolRelayMessage extends ConversationMessage {
  readonly kind = 'toolRelay' as const

  constructor(
    private readonly results: ToolRelayEntry[],
    private readonly auxBlocks: (GenericTextBlock | GenericSkillBlock)[] = [],
  ) {
    super()
  }

  static override fromWire(msg: GenericMessage): ToolRelayMessage {
    const content = Array.isArray(msg.content) ? msg.content : []
    const results: ToolRelayEntry[] = []
    const auxBlocks: (GenericTextBlock | GenericSkillBlock)[] = []
    for (const block of content) {
      if (block.type === 'tool_result') {
        results.push({
          toolUseId: block.tool_use_id,
          result: ToolResult.fromWire(block.content, block.is_error),
        })
      } else if (block.type === 'text' || block.type === 'skill') {
        auxBlocks.push(block)
      }
    }
    return new ToolRelayMessage(results, auxBlocks)
  }

  toWire(): GenericMessage {
    const content: GenericContentBlock[] = this.results.map((entry) => {
      const block: GenericToolResultBlock = {
        type: 'tool_result',
        tool_use_id: entry.toolUseId,
        content: entry.result.toWire(),
      }
      if (entry.result.isErrorResult()) block.is_error = true
      return block
    })
    return { role: 'user', content: [...content, ...this.auxBlocks] }
  }

  /** Pure: a copy with an auxiliary text/skill block appended. */
  appendAux(block: GenericTextBlock | GenericSkillBlock): ToolRelayMessage {
    return new ToolRelayMessage(this.results, [...this.auxBlocks, block])
  }

  /** Pure: a copy with one result replaced (create_plan post-approval swap). */
  replaceResult(toolUseId: string, result: ToolResult): ToolRelayMessage {
    const results = this.results.map((entry) =>
      entry.toolUseId === toolUseId ? { ...entry, result } : entry,
    )
    return new ToolRelayMessage(results, this.auxBlocks)
  }
}
