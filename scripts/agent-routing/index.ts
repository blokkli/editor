import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  caseParts,
  cents,
  compare,
  tally,
  type CasePart,
  type Conversation,
  type RoutedMessage,
  type Tool,
} from './report'

/**
 * Reads what the panel "Model test" stored with "Route the cases": the
 * routing's picks for each case's first prompt, as a conversation's first
 * message. Says how often it picked each skill and tool, whether it picked
 * the same every time, and what the requests cost.
 *
 *   bun run agent:routing <file> [<run's folder>]
 *
 * With a run's folder (default: the one the file is in), it compares the
 * picks with what the cases did in that run's conversations: which picked
 * tools a case called, and which tools the model had to load itself. What a
 * case called depends on what that run's routing had loaded, so compare two
 * routings on the same run.
 *
 * Tokens of a tool's definition are an estimate: three characters each.
 */

type Record = {
  run: string
  path: string
  editMode: string
  times: number
  messages: RoutedMessage[]
}

const [file, folder] = process.argv.slice(2)
if (!file) {
  console.error("Usage: bun run agent:routing <file> [<run's folder>]")
  process.exit(1)
}

const record = JSON.parse(readFileSync(file, 'utf8')) as Record
const picks = record.messages.flatMap((message) => message.picks)

// The run's conversations: a case that was run again counts as it was last.
const run = folder ?? dirname(dirname(file))
const prompts = new Map(record.messages.map((m) => [m.case, m.text]))
const parts = new Map<number, CasePart>()
let tools: Tool[] = []
if (existsSync(run)) {
  for (const name of readdirSync(run).sort()) {
    if (!name.endsWith('.json')) continue
    const stored = JSON.parse(
      readFileSync(join(run, name), 'utf8'),
    ) as Partial<Conversation>
    if (!stored.transcript) continue
    const conversation = { transcript: stored.transcript }
    for (const [id, part] of caseParts(conversation, prompts)) {
      parts.set(id, part)
    }
    tools = stored.transcript.tools
  }
}

const number = (value: number) => Math.round(value).toLocaleString('en')
const share = (part: number, whole: number) =>
  whole ? `${Math.round((part / whole) * 100)}%` : 'none'
const short = (text: string, length: number) =>
  text.length > length ? `${text.slice(0, length - 1)}…` : text

console.log(
  `ROUTED on ${record.path} (${record.editMode}): ${record.messages.length} prompts, ${record.times} answers each`,
)
if (parts.size) {
  console.log(
    `Against ${run}: "+" the case called the tool there, "-" it didn't.`,
  )
}

for (const message of record.messages) {
  const { skills, tools: picked, same } = tally(message)
  const part = parts.get(message.case)
  console.log(
    `\n${String(message.case).padStart(2)}  ${message.conversation}${message.opens ? ', opens it' : ''}${same ? '' : ', not the same each time'}`,
  )
  console.log(`    "${short(message.text, 110)}"`)
  console.log(
    `    skills  ${skills.map(([name, count]) => `${name} ${count}`).join(', ') || 'none'}`,
  )
  console.log(
    `    tools   ${
      picked
        .map(
          ([name, count]) =>
            `${name} ${count}${part ? (part.called.includes(name) ? ' +' : ' -') : ''}`,
        )
        .join(', ') || 'none'
    }`,
  )
  if (part && (part.loadedTools.length || part.loadedSkills.length)) {
    console.log(
      `    the model loaded itself: ${[...part.loadedTools, ...part.loadedSkills].join(', ')} (${part.loadRequests} ${part.loadRequests === 1 ? 'response' : 'responses'} only to load)`,
    )
  }
}

const answered = picks.filter((pick) => pick.usage)
console.log('\nIN ALL')
console.log(
  `  ${picks.length} answers, ${answered.length} of them the model's${
    answered.length
      ? `: ${number(answered.reduce((sum, pick) => sum + pick.usage!.inputTokens + pick.usage!.cacheCreationInputTokens + pick.usage!.cacheReadInputTokens, 0) / answered.length)} tokens in and ${number(answered.reduce((sum, pick) => sum + pick.usage!.outputTokens, 0) / answered.length)} out each, ${cents(picks).toFixed(1)} cents together`
      : ''
  }`,
)
if (picks.length) {
  const mean = (count: (pick: (typeof picks)[number]) => number) =>
    (picks.reduce((sum, pick) => sum + count(pick), 0) / picks.length).toFixed(
      1,
    )
  console.log(
    `  an answer picks ${mean((pick) => pick.skills.length)} skills and ${mean((pick) => pick.tools.length)} tools`,
  )
  console.log(
    `  the same pick every time: ${record.messages.filter((m) => tally(m).same).length} of ${record.messages.length} prompts`,
  )
}

for (const [label, messages] of [
  ['every case', record.messages],
  [
    'the cases that open a conversation',
    record.messages.filter((m) => m.opens),
  ],
] as const) {
  if (!parts.size) break
  const result = compare(messages, parts, tools)
  if (!result.cases) continue
  const asked = messages
    .filter((message) => parts.has(message.case))
    .reduce((sum, message) => sum + message.picks.length, 0)
  console.log(`\nAGAINST THE RUN, ${label} (${result.cases})`)
  console.log(
    `  of the tools picked, the case called ${share(result.called, result.picked)} (${result.called} of ${result.picked} picks)`,
  )
  console.log(
    `  their definitions: ${number(result.tokens / asked)} tokens an answer, ${number(result.unusedTokens / asked)} of them of tools the case never called`,
  )
  console.log(
    `  the model loaded ${result.loaded.length} tools itself, in ${result.loadRequests} responses that only loaded; the routing picks ${result.nowPicked.length} of them in most answers${result.nowPicked.length ? `: ${result.nowPicked.join(', ')}` : ''}`,
  )
}
