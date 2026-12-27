import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  brought,
  casePrompts,
  caseParts,
  cents,
  compare,
  seconds,
  selected,
  skillTools,
  tally,
  tokens,
  type CasePart,
  type Conversation,
  type Loads,
  type RoutedMessage,
  type Tool,
} from './report'

/**
 * Reads what the panel "Model test" stored with "Route the cases": the
 * routing's picks for each case's first prompt, as a conversation's first
 * message, and for the probes (prompts on a selection that no case starts
 * with). Says how often it picked each skill and tool, whether it picked the
 * same every time, and what the requests cost.
 *
 *   bun run agent:routing <file> [<run's folder>]
 *
 * With a run's folder (default: the one the file is in), it compares the
 * picks with what the cases did in that run's conversations: which picked
 * tools a case called, and which tools the model had to load itself. The
 * tools that a picked skill brings are counted apart from the routing's own
 * (which tools a skill brings is read from the run's loads). What a case
 * called depends on what that run's routing had loaded, so compare two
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
const prompts = casePrompts(record.messages)
const parts = new Map<number, CasePart>()
const conversations: Conversation[] = []
let tools: Tool[] = []
if (existsSync(run)) {
  for (const name of readdirSync(run).sort()) {
    if (!name.endsWith('.json')) continue
    const stored = JSON.parse(
      readFileSync(join(run, name), 'utf8'),
    ) as Partial<Conversation>
    if (!stored.transcript) continue
    const conversation = { transcript: stored.transcript }
    conversations.push(conversation)
    for (const [id, part] of caseParts(conversation, prompts)) {
      parts.set(id, part)
    }
    tools = stored.transcript.tools
  }
}
const bySkill = skillTools(conversations)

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
    `Against ${run}: "+" the case called the tool there, "-" it didn't; "*" the tool comes with a skill that was picked.`,
  )
}

for (const message of record.messages) {
  const { skills, tools: picked, same } = tally(message)
  const part = message.case === null ? undefined : parts.get(message.case)
  const withSkills = message.picks.flatMap((pick) => brought(pick, bySkill))
  const about =
    message.case === null
      ? ` –  only the routing: ${message.probe}`
      : `${String(message.case).padStart(2)}  ${message.conversation}${message.opens ? ', opens it' : ''}`
  console.log(`\n${about}${same ? '' : ', not the same each time'}`)
  console.log(`    "${short(message.text, 110)}"`)
  const selection = selected(message)
  if (selection) console.log(`    selected  ${selection}`)
  console.log(
    `    skills  ${skills.map(([name, count]) => `${name} ${count}`).join(', ') || 'none'}`,
  )
  console.log(
    `    tools   ${
      picked
        .map(
          ([name, count]) =>
            `${name} ${count}${withSkills.includes(name) ? '*' : ''}${part ? (part.called.includes(name) ? ' +' : ' -') : ''}`,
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
const took = tokens(picks)
console.log('\nIN ALL')
console.log(
  `  ${picks.length} answers, ${answered.length} of them the model's${
    took
      ? `: ${number(took.input)} tokens in (${number(took.read)} of them read from the cache) and ${number(took.output)} out each, ${cents(picks).toFixed(1)} cents together`
      : ''
  }`,
)
const lasted = seconds(picks)
if (lasted) {
  console.log(
    `  an answer took ${lasted.median.toFixed(1)} s (the median), ${lasted.longest.toFixed(1)} s at most: a conversation's first reply waits for it`,
  )
}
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
    record.messages.filter((m) => m.case !== null && m.opens),
  ],
] as const) {
  if (!parts.size) break
  const result = compare(messages, parts, tools, bySkill)
  if (!result.cases) continue
  const asked = messages
    .filter((message) => message.case !== null && parts.has(message.case))
    .reduce((sum, message) => sum + message.picks.length, 0)
  const line = (what: string, loads: Loads) =>
    console.log(
      `  ${what}: ${(loads.picked / asked).toFixed(1)} an answer, of which the case called ${share(loads.called, loads.picked)}; ${number(loads.tokens / asked)} tokens of definitions an answer, ${number(loads.unusedTokens / asked)} of them of tools the case never called`,
    )
  console.log(`\nAGAINST THE RUN, ${label} (${result.cases})`)
  line("the routing's own tools", result.own)
  line('the tools that came with the skills', result.withSkills)
  console.log(
    `  the model loaded ${result.loaded.length} tools itself, in ${result.loadRequests} responses that only loaded; most answers would now load ${result.nowPicked.length} of them${result.nowPicked.length ? `: ${result.nowPicked.join(', ')}` : ''}`,
  )
}
