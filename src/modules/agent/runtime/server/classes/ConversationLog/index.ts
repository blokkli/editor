import { z } from 'zod'
import { isRecord } from '../../../shared/isRecord'
import { genericContentBlockSchema } from '../../../shared/types'
import type {
  GenericContentBlock,
  GenericImageBlock,
  GenericMessage,
  GenericSkillBlock,
  GenericTextBlock,
  GenericToolResultBlock,
  ToolCall,
} from '../../../shared/types'
import type { ToolResult } from '../../../shared/toolResult'
import { LOST_IMAGE } from '../../helpers/images'
import { planSchema } from '../../helpers/plan'
import type { ServerPlan } from '../../helpers/plan'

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
 * What else an entry has is the server's own, and never sent.
 */
export type LogEntry = {
  id: string
  kind: 'prompt' | 'response' | 'results'
  harness?: true
  /**
   * On a response: how many tokens of the model's context the request took
   * that it answers (its whole input), as the provider reported it.
   */
  contextTokens?: number
  /**
   * The plan as it was after this entry, where the entry changed it: the
   * results of a response that began a plan, worked on its step or
   * completed one. `null`: no plan runs anymore.
   */
  plan?: ServerPlan | null
  /**
   * The language the agent talks to the user in, as a code ("en"), on the
   * entry that tells the model: with the conversation's first message, with
   * a message that brings another one, and on a summary's entry.
   */
  language?: string
  /**
   * The ids of the entry's images that the model can't get: a sentence is
   * sent in their place, from here on. The images of a message, and those
   * of a tool's result.
   */
  lostImages?: string[]
  blocks: GenericContentBlock[]
}

export const logEntrySchema = z.object({
  id: z.string(),
  kind: z.enum(['prompt', 'response', 'results']),
  harness: z.literal(true).optional(),
  contextTokens: z.number().int().nonnegative().optional(),
  plan: planSchema.nullable().optional(),
  language: z.string().optional(),
  lostImages: z.array(z.string()).optional(),
  blocks: z.array(genericContentBlockSchema),
})

/** What a log is stored as, and restored from. */
export type LogSnapshot = {
  entries: LogEntry[]
  /** The last number an id was made from. */
  lastId: number
  /** How many responses the model gave before the log was last cut. */
  turnsBefore: number
  /**
   * The number of the first entry whose reasoning is sent: an entry with a
   * lower one is sent without it.
   */
  reasoningFrom: number
  /** How many calls were refused with a handle before the log was last cut. */
  refusedBefore: number
}

function isUser(entry: LogEntry): boolean {
  return entry.kind !== 'response'
}

/** The number an entry's id was made from. */
function numberOf(entry: LogEntry): number {
  return Number(entry.id.slice(1))
}

/**
 * The messages of a conversation.
 *
 * The log only grows: an entry is appended and never changed afterwards. A
 * request sends every entry as it was recorded, so that it begins with the
 * request before it. The provider's cache reads only an unchanged beginning,
 * and the model can only rely on a past that stays what it was.
 *
 * Entries are removed in two ways only. {@link truncateFrom}: a retry or an
 * edit of a user message, which replaces the conversation's end.
 * {@link cut}: a conversation that grew too long starts again from a summary
 * of itself.
 *
 * Two things of an entry can be left out of what is sent: the model's
 * reasoning, once it's no longer valid ({@link forgetReasoning}), and an
 * image that the model can't get ({@link loseImages}, or lost when its entry
 * was recorded).
 */
export class ConversationLog {
  private list: LogEntry[] = []
  /**
   * Ids are numbered and never used twice, so that an id from before a
   * truncation or a cut can't name a later entry.
   */
  private lastId = 0
  /** How many responses the model gave before the last cut. */
  private turnsBefore = 0
  /**
   * The number of the first entry whose reasoning is sent. By the entries'
   * numbers and not their place, so that it holds when a retry removes
   * entries and others take their place.
   */
  private reasoningFrom = 0
  /** How many calls were refused with a handle before the last cut. */
  private refusedBefore = 0

  get entries(): readonly LogEntry[] {
    return this.list
  }

  get length(): number {
    return this.list.length
  }

  /**
   * How long everything is that the entries hold, in characters: those before
   * the given one, or all of them.
   */
  charactersBefore(id?: string): number {
    const end = this.list.findIndex((entry) => entry.id === id)
    const entries = end < 0 ? this.list : this.list.slice(0, end)
    return entries.reduce(
      (total, entry) => total + JSON.stringify(entry).length,
      0,
    )
  }

  get last(): LogEntry | undefined {
    return this.list.at(-1)
  }

  /**
   * How many responses the model has given in the conversation, those from
   * before a cut too. The mock provider plays its script by it, so the
   * entries the server writes itself don't count.
   */
  get turnCount(): number {
    return (
      this.turnsBefore +
      this.list.filter((e) => e.kind === 'response' && !e.harness).length
    )
  }

  /**
   * What the conversation's last request took of the model's context, in
   * tokens: the last size a provider reported. 0 when none is known, as
   * right after a cut.
   */
  get contextTokens(): number {
    return (
      this.list.findLast((e) => e.contextTokens !== undefined)?.contextTokens ??
      0
    )
  }

  /** The user's own messages, in order. */
  get userPrompts(): LogEntry[] {
    return this.list.filter((e) => e.kind === 'prompt' && !e.harness)
  }

  /**
   * The images that a request sends, in order: those of the messages, and
   * those of the tools' results.
   */
  get images(): GenericImageBlock[] {
    return this.list.flatMap((entry) =>
      this.sentBlocks(entry).flatMap((block): GenericImageBlock[] => {
        if (block.type === 'image') return [block]
        if (block.type !== 'tool_result') return []
        return (block.images ?? [])
          .filter((image) => !image.lost)
          .map(({ id, width, height }) => ({
            type: 'image',
            id,
            width,
            height,
          }))
      }),
    )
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

  /**
   * Every tool the conversation names: in a call, or in a result that made
   * it available. A request has to declare each of them.
   */
  get namedTools(): Set<string> {
    const names = new Set<string>()
    for (const entry of this.list) {
      for (const block of entry.blocks) {
        if (block.type === 'tool_use') names.add(block.name)
        if (block.type !== 'tool_result') continue
        for (const name of block.references ?? []) names.add(name)
      }
    }
    return names
  }

  /** The results of the refused calls that have a handle for a retry. */
  private get refusals(): GenericToolResultBlock[] {
    return this.list.flatMap((entry) =>
      entry.blocks.flatMap((block) =>
        block.type === 'tool_result' && block.refused ? [block] : [],
      ),
    )
  }

  /**
   * How many calls the conversation has refused with a handle, those from
   * before a cut too: a handle is numbered after them, so that none is given
   * twice. A call that a retry of a message removed doesn't count: the
   * conversation never had it.
   */
  get refusedCount(): number {
    return this.refusedBefore + this.refusals.length
  }

  /**
   * The refused call that a handle names: its tool and its input, as a copy.
   * None for a handle that the entries don't have: a made-up one, or one
   * from before a cut.
   */
  refusedCall(handle: string): ToolCall | undefined {
    const result = this.refusals.find(
      (block) => block.refused?.handle === handle,
    )
    if (!result) return undefined
    // A retry's result answers the call that the retry made.
    if (result.refused?.call) return structuredClone(result.refused.call)
    for (const entry of this.list) {
      for (const block of entry.blocks) {
        if (block.type !== 'tool_use' || block.id !== result.tool_use_id) {
          continue
        }
        return isRecord(block.input)
          ? { name: block.name, input: structuredClone(block.input) }
          : undefined
      }
    }
    return undefined
  }

  /**
   * The plan that runs, as the last entry that changed it recorded it, or
   * null when none does. A copy: a recorded plan stays what it was.
   *
   * Read from the entries and not kept beside them, so it's the plan of the
   * conversation that is left when a retry removes its end.
   */
  get plan(): ServerPlan | null {
    const recorded = this.list.findLast((e) => e.plan !== undefined)?.plan
    return recorded ? structuredClone(recorded) : null
  }

  /**
   * The language the agent talks to the user in, as the model was last
   * told it. None before the conversation's first message.
   */
  get language(): string | undefined {
    return this.list.findLast((e) => e.language !== undefined)?.language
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
      ...(result.lostImages.length
        ? { lostImages: [...result.lostImages] }
        : {}),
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

  /**
   * What the conversation's first request took of the model's context, the
   * first since a cut: the system prompt, the tools and what the
   * conversation begins with. A summary can't make it smaller than about
   * that. 0 when it isn't known.
   */
  get floorTokens(): number {
    return (
      this.list.find((e) => e.contextTokens !== undefined)?.contextTokens ?? 0
    )
  }

  /**
   * Starts the conversation again from a summary of it: every entry goes,
   * and `blocks` is the message the log begins with from now on, in the
   * user's place. What the entries held is gone with them: the skills and
   * tools they loaded, the messages a retry could name. A plan that runs
   * goes on, and the user's language stays: the new entry has them.
   *
   * `open` is the user's message that the model is working on, when the cut
   * comes in the middle of a turn. It stays as it's sent, in an entry of its
   * own after the summary's: the user's and not the server's, so that the
   * next cut of the turn finds and keeps it too. Under a new id, which no
   * retry names: the summary tells of the work on it.
   */
  cut(blocks: GenericContentBlock[], open?: LogEntry): LogEntry {
    const plan = this.plan
    const language = this.language
    const kept = open ? this.sentBlocks(open) : null
    this.turnsBefore = this.turnCount
    this.refusedBefore = this.refusedCount
    this.list = []
    const entry = this.append({
      kind: 'prompt',
      harness: true,
      ...(plan ? { plan } : {}),
      ...(language ? { language } : {}),
      blocks,
    })
    if (kept) this.append({ kind: 'prompt', blocks: kept })
    return entry
  }

  /** Whether a request sends reasoning of an earlier response back. */
  get sendsReasoning(): boolean {
    return this.list.some((entry) =>
      this.sentBlocks(entry).some((block) => block.type === 'reasoning'),
    )
  }

  /**
   * Leaves the reasoning of every response so far out of what is sent from
   * now on. The entries keep it.
   *
   * A provider can bind reasoning to the request it was produced in: it's
   * only valid after the same system prompt, tools and messages. When one of
   * them isn't what it was (a conversation that is restored after a deploy),
   * the reasoning from before can't be sent back. Leaving it out is always
   * allowed, as long as it stays out; what the model reasons from here on is
   * sent back as ever.
   */
  forgetReasoning(): void {
    this.reasoningFrom = this.lastId + 1
  }

  /**
   * The images that `isLost` names can't be sent anymore: their entries send
   * a sentence in their place from now on, also when the bytes are found
   * again. The model was told so by then.
   *
   * What the model reasoned so far was reasoned after the images, so it's
   * forgotten with them. Returns whether there was any.
   */
  loseImages(isLost: (id: string) => boolean): boolean {
    const lost = new Set(
      this.images.map((image) => image.id).filter((id) => isLost(id)),
    )
    if (!lost.size) return false
    this.list = this.list.map((entry) => {
      const ids = entry.blocks
        .flatMap((block) => {
          if (block.type === 'image') return [block.id]
          if (block.type === 'tool_result') {
            return (block.images ?? []).map((image) => image.id)
          }
          return []
        })
        .filter((id) => lost.has(id) && !entry.lostImages?.includes(id))
      return ids.length
        ? { ...entry, lostImages: [...(entry.lostImages ?? []), ...ids] }
        : entry
    })
    this.forgetReasoning()
    return true
  }

  clear(): void {
    this.list = []
    this.lastId = 0
    this.turnsBefore = 0
    this.reasoningFrom = 0
    this.refusedBefore = 0
  }

  snapshot(): LogSnapshot {
    return {
      entries: [...this.list],
      lastId: this.lastId,
      turnsBefore: this.turnsBefore,
      reasoningFrom: this.reasoningFrom,
      refusedBefore: this.refusedBefore,
    }
  }

  restore(snapshot: LogSnapshot): void {
    this.list = [...snapshot.entries]
    this.lastId = snapshot.lastId
    this.turnsBefore = snapshot.turnsBefore
    this.reasoningFrom = snapshot.reasoningFrom
    this.refusedBefore = snapshot.refusedBefore
  }

  /**
   * The blocks of an entry as a request sends them: all of them, but for
   * reasoning that was forgotten and images that were lost. A lost image of
   * a message is the sentence that stands in its place; one of a tool's
   * result is marked, and the provider writes the sentence where it puts the
   * result's images.
   */
  sentBlocks(entry: LogEntry): GenericContentBlock[] {
    const blocks =
      numberOf(entry) < this.reasoningFrom
        ? entry.blocks.filter((block) => block.type !== 'reasoning')
        : entry.blocks
    const { lostImages } = entry
    if (!lostImages) return blocks
    return blocks.map((block): GenericContentBlock => {
      if (block.type === 'image' && lostImages.includes(block.id)) {
        return { type: 'text', text: LOST_IMAGE }
      }
      if (block.type === 'tool_result' && block.images) {
        return {
          ...block,
          images: block.images.map((image) =>
            lostImages.includes(image.id) ? { ...image, lost: true } : image,
          ),
        }
      }
      return block
    })
  }

  /**
   * The messages of a request: every entry as it was recorded (see
   * {@link sentBlocks}). Two user entries in a row are one message (the API
   * takes a user and an assistant message in turns), the blocks of the first
   * before those of the second.
   */
  messages(): GenericMessage[] {
    const messages: {
      role: GenericMessage['role']
      content: GenericContentBlock[]
    }[] = []
    for (const entry of this.list) {
      const role = isUser(entry) ? 'user' : 'assistant'
      const blocks = this.sentBlocks(entry)
      const last = messages.at(-1)
      if (last && role === 'user' && last.role === 'user') {
        last.content.push(...blocks)
      } else {
        messages.push({ role, content: [...blocks] })
      }
    }
    return messages
  }
}
