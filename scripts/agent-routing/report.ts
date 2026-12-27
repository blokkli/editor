/**
 * What `bun run agent:routing` works out: how often the routing picked each
 * skill and tool for a prompt of the model test, and how its picks compare
 * with what a run's conversations did. Without the files: `index.ts` reads
 * them.
 */

import { usageCost } from '../../src/modules/agent/runtime/app/helpers/requestUsage'
import type { UsageTurn } from '../../src/modules/agent/runtime/shared/types'

/** One answer of the routing. Without `usage`, it isn't the model's. */
export type Pick = {
  skills: string[]
  tools: string[]
  language: string | null
  usage: UsageTurn | null
  /** How long the answer took in the editor, in milliseconds. */
  ms?: number
}

/**
 * A prompt, with the routing's answer each time it was asked: a case's first
 * prompt, or a probe, which only the routing is asked and no run has.
 */
export type RoutedMessage = {
  text: string
  /**
   * The types of the paragraphs that were selected, as the routing was told.
   * A file from before the routing was told has none.
   */
  selection?: string[]
  picks: Pick[]
} & (
  | {
      case: number
      conversation: string
      /** The case is its conversation's first in a run. */
      opens: boolean
    }
  | { case: null; probe: string }
)

/** The first prompt of each case that was routed: what a run has it by. */
export function casePrompts(messages: RoutedMessage[]): Map<number, string> {
  return new Map(
    messages.flatMap((message): [number, string][] =>
      message.case === null ? [] : [[message.case, message.text]],
    ),
  )
}

/** What was selected, in words: null for a file that doesn't say. */
export function selected(message: RoutedMessage): string | null {
  if (!message.selection) return null
  return message.selection.join(', ') || 'nothing'
}

export type Tool = {
  name: string
  description: string
  input_schema: unknown
  /** Loaded on demand: what the routing chooses from. */
  deferred?: boolean
}

type Block = {
  type: string
  name?: string
  input?: Record<string, unknown>
  text?: string
  /** A call's id, which its result names. */
  id?: string
  tool_use_id?: string
  content?: unknown
}

type Row = { type: string; harness?: boolean; seen: Block[] }

/** A stored conversation of a run, as far as it's read here. */
export type Conversation = {
  transcript: { messages: Row[]; tools: Tool[] }
}

/** What a case did in a run's conversation. */
export type CasePart = {
  /** The tools to load that it called. */
  called: string[]
  /** What the model loaded itself: the routing hadn't. */
  loadedTools: string[]
  loadedSkills: string[]
  /** The responses that did nothing but load. */
  loadRequests: number
}

const LOADS = ['load_tools', 'load_skills']

const unique = (names: string[]) => [...new Set(names)]

const strings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((v): v is string => typeof v === 'string')
    : []

/**
 * Each case's part of a conversation: from its first prompt to the first
 * prompt of the next case. Only the cases whose prompt the conversation has.
 */
export function caseParts(
  conversation: Conversation,
  prompts: Map<number, string>,
): Map<number, CasePart> {
  const { messages, tools } = conversation.transcript
  const lazy = new Set(tools.filter((t) => t.deferred).map((t) => t.name))

  const starts: { id: number; index: number }[] = []
  for (const [id, prompt] of prompts) {
    const index = messages.findIndex(
      (row) =>
        row.type === 'user' &&
        !row.harness &&
        row.seen.some((b) => b.type === 'text' && b.text?.trim() === prompt),
    )
    if (index !== -1) starts.push({ id, index })
  }
  starts.sort((a, b) => a.index - b.index)

  const parts = new Map<number, CasePart>()
  for (const [position, start] of starts.entries()) {
    const rows = messages.slice(start.index, starts[position + 1]?.index)
    const part: CasePart = {
      called: [],
      loadedTools: [],
      loadedSkills: [],
      loadRequests: 0,
    }
    for (const row of rows) {
      const calls = row.seen.filter((b) => b.type === 'tool_use' && b.name)
      for (const made of calls) {
        if (made.name === 'load_tools') {
          if (!row.harness) part.loadedTools.push(...strings(made.input?.tools))
        } else if (made.name === 'load_skills') {
          if (!row.harness) {
            part.loadedSkills.push(...strings(made.input?.names))
          }
        } else if (lazy.has(made.name!)) {
          part.called.push(made.name!)
        }
      }
      if (
        !row.harness &&
        calls.length &&
        calls.every((made) => LOADS.includes(made.name!))
      ) {
        part.loadRequests++
      }
    }
    parts.set(start.id, {
      ...part,
      called: unique(part.called),
      loadedTools: unique(part.loadedTools),
      loadedSkills: unique(part.loadedSkills),
    })
  }
  return parts
}

/**
 * The tools that come with each skill, as far as a run's conversations show:
 * the result of a call of `load_skills` names the tools it loaded, for all
 * its skills together. So a skill has what every such load of it brought; one
 * that was only loaded together with others has their tools too.
 *
 * A result leaves out a tool that the conversation had loaded before. The
 * loads at a conversation's start are complete, and count alone where a
 * skill has one; otherwise it has what its later loads named.
 */
export function skillTools(
  conversations: Conversation[],
): Map<string, string[]> {
  const atStart = new Map<string, string[]>()
  const later = new Map<string, string[]>()
  for (const { transcript } of conversations) {
    const blocks = transcript.messages.flatMap((row) => row.seen)
    let hasLoaded = false
    for (const made of blocks) {
      if (made.type !== 'tool_use' || !LOADS.includes(made.name ?? '')) continue
      const wasFirst = !hasLoaded
      hasLoaded = true
      if (made.name !== 'load_skills' || !made.id) continue
      const result = blocks.find(
        (block) =>
          block.type === 'tool_result' && block.tool_use_id === made.id,
      )
      if (!result) continue
      let content: { loaded?: unknown; tools_loaded?: unknown }
      try {
        content =
          typeof result.content === 'string'
            ? JSON.parse(result.content)
            : (result.content ?? {})
      } catch {
        continue
      }
      const tools = strings(content.tools_loaded)
      for (const skill of strings(content.loaded)) {
        if (wasFirst) {
          const before = atStart.get(skill)
          atStart.set(
            skill,
            before ? before.filter((tool) => tools.includes(tool)) : tools,
          )
        } else {
          later.set(skill, unique([...(later.get(skill) ?? []), ...tools]))
        }
      }
    }
  }
  return new Map([...later, ...atStart])
}

/** How often each name was picked, the most often first. */
function counted(lists: string[][]): [string, number][] {
  const counts = new Map<string, number>()
  for (const name of lists.flatMap(unique)) {
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1])
}

/**
 * What the routing picked for a prompt over all its answers, and whether
 * every answer picked the same.
 */
export function tally(message: RoutedMessage): {
  skills: [string, number][]
  tools: [string, number][]
  same: boolean
} {
  const key = (pick: Pick) =>
    JSON.stringify([unique(pick.skills).sort(), unique(pick.tools).sort()])
  return {
    skills: counted(message.picks.map((pick) => pick.skills)),
    tools: counted(message.picks.map((pick) => pick.tools)),
    same: new Set(message.picks.map(key)).size <= 1,
  }
}

/**
 * A definition's tokens, as it enters a conversation when the tool is
 * loaded. An estimate: three characters each (a head of the dev site
 * measured 2.9).
 */
export function definitionTokens(tool: Tool): number {
  return (
    JSON.stringify({
      name: tool.name,
      description: tool.description,
      input_schema: tool.input_schema,
    }).length / 3
  )
}

/** Tools that the answers would load, over all answers. */
export type Loads = {
  /** How many, and how many of them the case called. */
  picked: number
  called: number
  /** Their definitions' tokens, and those of tools never called. */
  tokens: number
  unusedTokens: number
}

export type Comparison = {
  /** The cases that a conversation of the run has. */
  cases: number
  /** The tools the routing picked that no skill of the answer brings. */
  own: Loads
  /** The tools that the answers' skills bring, named by the answer or not. */
  withSkills: Loads
  /** The tools the model loaded itself in these cases. */
  loaded: string[]
  /** Those that most answers for the case would load. */
  nowPicked: string[]
  /** The responses that did nothing but load. */
  loadRequests: number
}

/** The tools that an answer's skills bring. */
export function brought(pick: Pick, bySkill: Map<string, string[]>): string[] {
  return unique(pick.skills.flatMap((skill) => bySkill.get(skill) ?? []))
}

/**
 * The routing's picks against what the cases did in a run. What a case
 * called depends on what that run's routing had loaded: the model reads with
 * the tool at hand. So this compares two routings on the same run, and says
 * little by itself.
 */
export function compare(
  messages: RoutedMessage[],
  parts: Map<number, CasePart>,
  tools: Tool[],
  bySkill: Map<string, string[]>,
): Comparison {
  const size = new Map(tools.map((tool) => [tool.name, definitionTokens(tool)]))
  const none = (): Loads => ({
    picked: 0,
    called: 0,
    tokens: 0,
    unusedTokens: 0,
  })
  const result: Comparison = {
    cases: 0,
    own: none(),
    withSkills: none(),
    loaded: [],
    nowPicked: [],
    loadRequests: 0,
  }
  for (const message of messages) {
    // A probe is no case of a run.
    const part = message.case === null ? undefined : parts.get(message.case)
    if (!part) continue
    result.cases++
    result.loadRequests += part.loadRequests

    const count = (loads: Loads, names: string[]) => {
      for (const name of names) {
        const tokens = size.get(name) ?? 0
        loads.picked++
        loads.tokens += tokens
        if (part.called.includes(name)) loads.called++
        else loads.unusedTokens += tokens
      }
    }
    /** What each answer would load: its skills' tools, and its own. */
    const loads = message.picks.map((pick) => {
      const withSkills = brought(pick, bySkill)
      const own = unique(pick.tools).filter(
        (name) => !withSkills.includes(name),
      )
      count(result.withSkills, withSkills)
      count(result.own, own)
      return [...withSkills, ...own]
    })

    for (const name of part.loadedTools) {
      result.loaded.push(name)
      const answers = loads.filter((names) => names.includes(name)).length
      if (answers * 2 > message.picks.length) result.nowPicked.push(name)
    }
  }
  return {
    ...result,
    loaded: unique(result.loaded),
    nowPicked: unique(result.nowPicked),
  }
}

/**
 * How long an answer took, in seconds: the median and the longest. A
 * conversation's first reply waits for it. Null if no answer was timed.
 */
export function seconds(
  picks: Pick[],
): { median: number; longest: number } | null {
  const times = picks
    .flatMap((pick) => (pick.ms === undefined ? [] : [pick.ms / 1000]))
    .sort((a, b) => a - b)
  if (!times.length) return null
  const middle = times.length / 2
  const median =
    times.length % 2
      ? times[Math.floor(middle)]!
      : (times[middle - 1]! + times[middle]!) / 2
  return { median, longest: times.at(-1)! }
}

/**
 * What an answer of the model took on average: its input, how much of that
 * was read from the provider's cache, and its output. Null without one.
 */
export function tokens(
  picks: Pick[],
): { input: number; read: number; output: number } | null {
  const usages = picks.flatMap((pick) => (pick.usage ? [pick.usage] : []))
  if (!usages.length) return null
  const mean = (of: (usage: UsageTurn) => number) =>
    usages.reduce((sum, usage) => sum + of(usage), 0) / usages.length
  return {
    input: mean(
      (usage) =>
        usage.inputTokens +
        usage.cacheCreationInputTokens +
        usage.cacheReadInputTokens,
    ),
    read: mean((usage) => usage.cacheReadInputTokens),
    output: mean((usage) => usage.outputTokens),
  }
}

/**
 * What the routing's requests cost, in cents: as the editor counts a
 * request, with what is written to the cache for an hour at its own price.
 */
export function cents(picks: Pick[]): number {
  return picks.reduce(
    (sum, { usage }) => sum + (usage ? usageCost(usage) * 100 : 0),
    0,
  )
}
