import type { GenericMessage, TranscriptMessage } from '../../../shared/types'
import type { ToolResult } from '../../../shared/toolResult'
import {
  ConversationMessage,
  UserPromptMessage,
  AssistantMessage,
  ToolRelayMessage,
} from '../ConversationMessage'

/**
 * The messages of a conversation.
 *
 * The model, the stored state and the transcript all get the same view of
 * them, {@link toWireAll}: every message as it was recorded. Nothing is
 * shortened, emptied or marked as outdated for a later request. A request
 * therefore begins with the one before it, which the provider's cache and the
 * model's own view of its past both rely on.
 *
 * The mutators are how a conversation is built (append a turn, merge a note,
 * finalise a placeholder, roll back, restore).
 */
export class ConversationHistory {
  private messages: ConversationMessage[] = []

  get length(): number {
    return this.messages.length
  }

  // --------------------------------------------------------------------------
  // Mutators (how a conversation is built)
  // --------------------------------------------------------------------------

  append(message: ConversationMessage): void {
    this.messages.push(message)
  }

  /** Append a synthetic assistant `tool_use` + the matching tool-result relay. */
  appendToolExchange(
    assistant: AssistantMessage,
    relay: ToolRelayMessage,
  ): void {
    this.messages.push(assistant)
    this.messages.push(relay)
  }

  /**
   * Append user text, merging into the last message when it is already a
   * user-role message (the API rejects consecutive same-role messages).
   */
  mergeOrAppendUserText(text: string): void {
    const lastIndex = this.messages.length - 1
    const last = this.messages[lastIndex]
    if (last instanceof UserPromptMessage) {
      this.messages[lastIndex] = last.appendText(text)
    } else if (last instanceof ToolRelayMessage) {
      this.messages[lastIndex] = last.appendAux({ type: 'text', text })
    } else {
      this.messages.push(new UserPromptMessage(text))
    }
  }

  /**
   * Replace one result in the last relay (a server tool finalising a
   * placeholder it committed earlier — e.g. create_plan after approval).
   */
  replaceLastResult(toolUseId: string, result: ToolResult): void {
    const lastIndex = this.messages.length - 1
    const last = this.messages[lastIndex]
    if (last instanceof ToolRelayMessage) {
      this.messages[lastIndex] = last.replaceResult(toolUseId, result)
    }
  }

  peekLast(): ConversationMessage | undefined {
    return this.messages[this.messages.length - 1]
  }

  popLast(): void {
    this.messages.pop()
  }

  /**
   * Remove the Nth real user turn (0-based) and everything after it. Throws if
   * the index is out of range.
   */
  truncateAtUserTurn(index: number): void {
    const starts = this.userTurnStartIndices()
    const start = starts[index]
    if (start === undefined) {
      throw new Error(
        `rollbackToUserMessageIndex ${index} out of range (only ${starts.length} real user turns)`,
      )
    }
    this.messages = this.messages.slice(0, start)
  }

  /** Replace the whole history from a persisted wire snapshot (restore). */
  replaceAll(wire: GenericMessage[]): void {
    this.messages = wire.map((m) => ConversationMessage.fromWire(m))
  }

  clear(): void {
    this.messages = []
  }

  // --------------------------------------------------------------------------
  // Reads
  // --------------------------------------------------------------------------

  countUserTurns(): number {
    return this.userTurnStartIndices().length
  }

  /** How many responses the conversation has: the mock provider's turn. */
  countAssistantMessages(): number {
    return this.messages.filter((m) => m instanceof AssistantMessage).length
  }

  /**
   * Every message as it was recorded: what a request sends, what is stored
   * and what the transcript shows.
   */
  toWireAll(): GenericMessage[] {
    return this.messages.map((m) => m.toWire())
  }

  /** The transcript's rows: the messages as the model sees them. */
  buildTranscriptMessages(): TranscriptMessage[] {
    return this.toWireAll().map((message) => ({
      type: message.role === 'assistant' ? 'agent' : 'user',
      seen: message.content,
    }))
  }

  // --------------------------------------------------------------------------
  // Internals
  // --------------------------------------------------------------------------

  private userTurnStartIndices(): number[] {
    const indices: number[] = []
    for (let i = 0; i < this.messages.length; i++) {
      if (this.messages[i] instanceof UserPromptMessage) indices.push(i)
    }
    return indices
  }
}
