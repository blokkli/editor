import { z } from 'zod'
import { genericContentBlockSchema } from '../../../shared/types'
import type {
  GenericContentBlock,
  GenericMessage,
  GenericSkillBlock,
  GenericTextBlock,
} from '../../../shared/types'
import type { ToolResult } from '../../../shared/toolResult'

/**
 * One entry of a conversation.
 *
 * - `prompt`: a user message.
 * - `response`: a response of the model.
 * - `results`: the results of a response's tool calls.
 *
 * `harness` marks an entry the server wrote itself: a call it made for the
 * model with its result (a pre-seeded result, a tool run for a prompt), or
 * text that stands where the user's would ("continue with the plan").
 *
 * The blocks are exactly what was sent to the model or received from it.
 */
export type LogEntry = {
  id: string
  kind: 'prompt' | 'response' | 'results'
  harness?: true
  blocks: GenericContentBlock[]
}

export const logEntrySchema = z.object({
  id: z.string(),
  kind: z.enum(['prompt', 'response', 'results']),
  harness: z.literal(true).optional(),
  blocks: z.array(genericContentBlockSchema),
})

/** What a log is stored as, and restored from. */
export type LogSnapshot = {
  entries: LogEntry[]
  /** The last number an id was made from. */
  lastId: number
}

function isUser(entry: LogEntry): boolean {
  return entry.kind !== 'response'
}

/**
 * The messages of a conversation.
 *
 * The log only grows: an entry is appended and never changed afterwards. A
 * request sends every entry as it was recorded, so that it begins with the
 * request before it. The provider's cache reads only an unchanged beginning,
 * and the model can only rely on a past that stays what it was.
 *
 * The one way to remove entries is {@link truncateFrom}: a retry or an edit
 * of a user message, which replaces the conversation's end.
 */
export class ConversationLog {
  private list: LogEntry[] = []
  /**
   * Ids are numbered and never used twice, so that an id from before a
   * truncation can't name a later entry.
   */
  private lastId = 0

  get entries(): readonly LogEntry[] {
    return this.list
  }

  get length(): number {
    return this.list.length
  }

  get last(): LogEntry | undefined {
    return this.list.at(-1)
  }

  /**
   * How many responses the model has given. The mock provider plays its
   * script by it, so the entries the server writes itself don't count.
   */
  get turnCount(): number {
    return this.list.filter((e) => e.kind === 'response' && !e.harness).length
  }

  /** The user's own messages, in order. */
  get userPrompts(): LogEntry[] {
    return this.list.filter((e) => e.kind === 'prompt' && !e.harness)
  }

  /** The skills whose text the conversation holds, by name. */
  get loadedSkills(): Set<string> {
    const names = new Set<string>()
    for (const entry of this.list) {
      for (const block of entry.blocks) {
        if (block.type === 'skill') names.add(block.name)
      }
    }
    return names
  }

  /** The tools a result has made available to the model, by name. */
  get referencedTools(): Set<string> {
    const names = new Set<string>()
    for (const entry of this.list) {
      for (const block of entry.blocks) {
        if (block.type !== 'tool_result') continue
        for (const name of block.references ?? []) names.add(name)
      }
    }
    return names
  }

  append(entry: Omit<LogEntry, 'id'>): LogEntry {
    const added: LogEntry = { id: `e${++this.lastId}`, ...entry }
    this.list.push(added)
    return added
  }

  /**
   * Appends a tool call the server made itself, with its result and the
   * text that follows it (a loaded skill's). The call's id is unique in the
   * conversation.
   */
  appendHarnessCall(
    name: string,
    input: Record<string, unknown>,
    result: ToolResult,
    after: (GenericTextBlock | GenericSkillBlock)[] = [],
  ): void {
    const id = `harness_${++this.lastId}`
    this.append({
      kind: 'response',
      harness: true,
      blocks: [{ type: 'tool_use', id, name, input }],
    })
    this.append({
      kind: 'results',
      harness: true,
      blocks: [result.toBlock(id), ...after],
    })
  }

  /**
   * Removes an entry and every entry after it. Returns how many messages of
   * {@link messages} stay as they were.
   */
  truncateFrom(id: string): number {
    const index = this.list.findIndex((e) => e.id === id)
    const first = this.list[index]
    if (!first) {
      throw new Error(`The conversation has no entry "${id}".`)
    }
    const before = this.list[index - 1]
    // The removed entry was sent in one message with the entry before it.
    const shared = !!before && isUser(before) && isUser(first)
    this.list = this.list.slice(0, index)
    return this.messages().length - (shared ? 1 : 0)
  }

  clear(): void {
    this.list = []
    this.lastId = 0
  }

  snapshot(): LogSnapshot {
    return { entries: [...this.list], lastId: this.lastId }
  }

  restore(snapshot: LogSnapshot): void {
    this.list = [...snapshot.entries]
    this.lastId = snapshot.lastId
  }

  /**
   * The messages of a request: every entry as it was recorded. Two user
   * entries in a row are one message (the API takes a user and an assistant
   * message in turns), the blocks of the first before those of the second.
   */
  messages(): GenericMessage[] {
    const messages: {
      role: GenericMessage['role']
      content: GenericContentBlock[]
    }[] = []
    for (const entry of this.list) {
      const role = isUser(entry) ? 'user' : 'assistant'
      const last = messages.at(-1)
      if (last && role === 'user' && last.role === 'user') {
        last.content.push(...entry.blocks)
      } else {
        messages.push({ role, content: [...entry.blocks] })
      }
    }
    return messages
  }
}
