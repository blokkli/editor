/**
 * What `bun run agent:routing` works out: how often the routing picked each
 * skill and tool for a prompt of the model test, and how its picks compare
 * with what a run's conversations did. Without the files: `index.ts` reads
 * them.
 */

export type Usage = {
  inputTokens: number
  outputTokens: number
  cacheCreationInputTokens: number
  cacheReadInputTokens: number
  /** USD per million tokens. */
  pricing: {
    input: number
    cacheWrite: number
    cacheRead: number
    output: number
  } | null
}

/** One answer of the routing. Without `usage`, it isn't the model's. */
export type Pick = {
  skills: string[]
  tools: string[]
  language: string | null
  usage: Usage | null
}

/** A case's first prompt, with the routing's answer each time it was asked. */
export type RoutedMessage = {
  case: number
  conversation: string
  /** The case is its conversation's first in a run. */
  opens: boolean
  text: string
  picks: Pick[]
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

export type Comparison = {
  /** The cases that a conversation of the run has. */
  cases: number
  /** Their picks of a tool, over all answers, and those the case called. */
  picked: number
  called: number
  /** The picked definitions' tokens, and those of tools never called. */
  tokens: number
  unusedTokens: number
  /** The tools the model loaded itself in these cases. */
  loaded: string[]
  /** Those that the routing picks for the case in most of its answers. */
  nowPicked: string[]
  /** The responses that did nothing but load. */
  loadRequests: number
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
): Comparison {
  const size = new Map(tools.map((tool) => [tool.name, definitionTokens(tool)]))
  const result: Comparison = {
    cases: 0,
    picked: 0,
    called: 0,
    tokens: 0,
    unusedTokens: 0,
    loaded: [],
    nowPicked: [],
    loadRequests: 0,
  }
  for (const message of messages) {
    const part = parts.get(message.case)
    if (!part) continue
    result.cases++
    result.loadRequests += part.loadRequests
    for (const name of message.picks.flatMap((pick) => unique(pick.tools))) {
      const tokens = size.get(name) ?? 0
      result.picked++
      result.tokens += tokens
      if (part.called.includes(name)) result.called++
      else result.unusedTokens += tokens
    }
    const counts = new Map(tally(message).tools)
    for (const name of part.loadedTools) {
      result.loaded.push(name)
      if ((counts.get(name) ?? 0) * 2 > message.picks.length) {
        result.nowPicked.push(name)
      }
    }
  }
  return {
    ...result,
    loaded: unique(result.loaded),
    nowPicked: unique(result.nowPicked),
  }
}

/** What the routing's requests cost, in cents. */
export function cents(picks: Pick[]): number {
  return picks.reduce((sum, { usage }) => {
    if (!usage?.pricing) return sum
    const { pricing } = usage
    return (
      sum +
      (usage.inputTokens * pricing.input +
        usage.cacheCreationInputTokens * pricing.cacheWrite +
        usage.cacheReadInputTokens * pricing.cacheRead +
        usage.outputTokens * pricing.output) /
        10_000
    )
  }, 0)
}
