import { readFileSync } from 'node:fs'

/**
 * Reads what `test/e2e-drupal/head-map.test.ts` captured: the head of a
 * conversation (its loaded tools and its system prompt) per user and page.
 * Says how large each part is, what it differs by, how much of its beginning
 * two conversations have in common, and how much of that a request reads from
 * the provider's cache.
 *
 *   bun run agent:head-map <file> [--ref "<user>/<target>"] [--show <part>]
 *
 * A part is `tool:<name>` or `system:<section id>`. Tokens are an estimate:
 * four characters each.
 *
 * The cache reads a request's beginning up to a breakpoint, and the system
 * prompt has one where each scope of its sections ends that pages share
 * (`site`, `skills`, `pageType`). The page's own sections (`page`) come
 * after the last of them: a request's fourth breakpoint is on its last
 * message. A capture from before the sections had a scope has none here.
 */

type Tool = {
  name: string
  description: string
  input_schema: unknown
  deferred?: boolean
}

type Capture = {
  user: string
  target: string
  kind: string
  editMode?: string
  error?: string
  system?: { id: string; name: string; content: string; scope?: string }[]
  tools?: Tool[]
}

type Head = Capture & { system: NonNullable<Capture['system']>; tools: Tool[] }

/** A section's part has the section's scope. */
type Part = { name: string; text: string; scope?: string }

const args = process.argv.slice(2)
const file = args.find((arg) => !arg.startsWith('--'))
if (!file) {
  console.error(
    'Usage: bun run agent:head-map <file> [--ref "<user>/<target>"] [--show <part>]',
  )
  process.exit(1)
}

function option(name: string): string | undefined {
  const index = args.indexOf(name)
  return index === -1 ? undefined : args[index + 1]
}

const all = JSON.parse(readFileSync(file, 'utf8')) as Capture[]
const heads = all.filter((c): c is Head => !!c.system && !!c.tools)
const failed = all.filter((c) => c.error)

if (!heads.length) {
  console.error('The file has no head.')
  process.exit(1)
}

/** The head as a request begins with it: the loaded tools, then the sections. */
function parts(head: Head): Part[] {
  const tools = head.tools
    .filter((tool) => !tool.deferred)
    .map((tool) => ({
      name: `tool:${tool.name}`,
      text: JSON.stringify({
        name: tool.name,
        description: tool.description,
        input_schema: tool.input_schema,
      }),
    }))
  const sections = head.system.map((section) => ({
    name: `system:${section.id}`,
    text: (section.name ? `## ${section.name}\n\n` : '') + section.content,
    scope: section.scope,
  }))
  return [...tools, ...sections]
}

/**
 * Where a head has its cache breakpoints, in characters from its beginning:
 * after the last section of each scope but the page's own.
 */
function breakpoints(list: Part[]): number[] {
  const ends: number[] = []
  let chars = 0
  for (const [index, part] of list.entries()) {
    chars += part.text.length
    const endsScope = part.scope && list[index + 1]?.scope !== part.scope
    if (endsScope && part.scope !== 'page') ends.push(chars)
  }
  return ends
}

/**
 * What a request reads from the cache when its head begins as an earlier
 * one's for this many characters: up to the last breakpoint in them.
 */
function cached(ends: number[], chars: number): number {
  return Math.max(0, ...ends.filter((end) => end <= chars))
}

/** The tools that are loaded on demand: declared, but not in the beginning. */
function deferred(head: Head): Part[] {
  return head.tools
    .filter((tool) => tool.deferred)
    .map((tool) => ({
      name: `deferred:${tool.name}`,
      text: JSON.stringify(tool),
    }))
}

const size = (list: Part[]) =>
  list.reduce((sum, part) => sum + part.text.length, 0)
const tokens = (chars: number) => Math.round(chars / 4)
const id = (head: Capture) => `${head.user}/${head.target}`
const pad = (value: string | number, width: number) =>
  String(value).padEnd(width)
const right = (value: string | number, width: number) =>
  String(value).padStart(width)

const reference =
  heads.find((head) => id(head) === option('--ref')) ?? heads[0]!

// A part's text, to compare two of them with any diff tool.
const show = option('--show')
if (show) {
  const part = [...parts(reference), ...deferred(reference)].find(
    (p) => p.name === show,
  )
  console.log(part ? part.text : `${id(reference)} has no part "${show}".`)
  process.exit(part ? 0 : 1)
}

if (failed.length) {
  console.log('NO HEAD')
  for (const capture of failed) {
    console.log(`  ${id(capture)}: ${capture.error}`)
  }
  console.log()
}

// 1. How large each part is.
console.log(`SIZES of ${id(reference)} (characters, tokens at four each)`)
const ends = breakpoints(parts(reference))
let cumulative = 0
for (const part of parts(reference)) {
  cumulative += part.text.length
  console.log(
    `  ${pad(part.name, 34)} ${right(part.text.length, 7)} ${right(tokens(part.text.length), 6)}   up to here ${right(cumulative, 7)} ${right(tokens(cumulative), 6)}${part.scope ? `   ${part.scope}` : ''}${ends.includes(cumulative) ? ', a breakpoint' : ''}`,
  )
}
const later = deferred(reference)
console.log(
  `  the head: ${cumulative} characters, about ${tokens(cumulative)} tokens`,
)
console.log(
  `  ${later.length} tools to load: ${size(later)} characters, not part of it`,
)

// 2. How many different heads there are.
const byHead = new Map<string, string[]>()
for (const head of heads) {
  const key = JSON.stringify(parts(head))
  byHead.set(key, [...(byHead.get(key) ?? []), id(head)])
}
console.log(`\nDIFFERENT HEADS: ${byHead.size} among ${heads.length}`)
for (const members of byHead.values()) {
  if (members.length > 1) console.log(`  the same: ${members.join(', ')}`)
}

// 3. What each part differs by.
const users = [...new Set(heads.map((head) => head.user))]
const targets = [...new Set(heads.map((head) => head.target))]
const page = (target: string) => target.split(/[@#]/)[0]!
const isOriginal = (target: string) => target === page(target)

function texts(list: Head[], name: string): number {
  return new Set(
    list.map(
      (head) =>
        [...parts(head), ...deferred(head)].find((p) => p.name === name)?.text,
    ),
  ).size
}

/** The most different texts of a part that any of the groups has. */
function most(groups: Head[][], name: string): number {
  return Math.max(1, ...groups.map((group) => texts(group, name)))
}

const names = [
  ...new Set(
    heads.flatMap((head) =>
      [...parts(head), ...deferred(head)].map((p) => p.name),
    ),
  ),
]
const perTarget = targets.map((target) =>
  heads.filter((head) => head.target === target),
)
const perUser = users.map((user) => heads.filter((head) => head.user === user))
// The pages of one kind, in the language they were captured in first.
const perKind = perUser.flatMap((list) =>
  [...new Set(list.map((head) => head.kind))].map((kind) =>
    list.filter((head) => head.kind === kind && isOriginal(head.target)),
  ),
)
// One page in its languages.
const perPage = perUser.flatMap((list) =>
  [...new Set(list.map((head) => page(head.target)))].map((key) =>
    list.filter(
      (head) => page(head.target) === key && !head.target.includes('#'),
    ),
  ),
)
// One page, captured more than once.
const perRepeat = perUser.flatMap((list) =>
  [...new Set(list.map((head) => page(head.target)))].map((key) =>
    list.filter(
      (head) => page(head.target) === key && !head.target.includes('@'),
    ),
  ),
)

console.log('\nWHAT A PART DIFFERS BY (how many different texts it has)')
console.log(
  `  ${pad('part', 34)} ${right('all', 4)} ${right('user', 5)} ${right('page', 5)} ${right('same kind', 10)} ${right('language', 9)} ${right('again', 6)}`,
)
let same = 0
for (const name of names) {
  if (texts(heads, name) === 1) {
    same++
    continue
  }
  console.log(
    `  ${pad(name, 34)} ${right(texts(heads, name), 4)} ${right(most(perTarget, name), 5)} ${right(most(perUser, name), 5)} ${right(most(perKind, name), 10)} ${right(most(perPage, name), 9)} ${right(most(perRepeat, name), 6)}`,
  )
}
console.log(`  (${same} parts are the same in every head)`)

// 4. How much of the reference's beginning another conversation has.
function shared(a: Head, b: Head): { chars: number; first: string | null } {
  const [partsA, partsB] = [parts(a), parts(b)]
  let chars = 0
  for (const [index, part] of partsA.entries()) {
    const other = partsB[index]
    if (!other || other.name !== part.name) {
      return { chars, first: `${part.name} / ${other?.name ?? 'nothing'}` }
    }
    if (other.text !== part.text) return { chars, first: part.name }
    chars += part.text.length
  }
  return { chars, first: null }
}

console.log(`\nTHE SAME BEGINNING AS ${id(reference)}`)
const total = size(parts(reference))
const others = [
  ...heads.filter((head) => head.user === reference.user && head !== reference),
  ...heads.filter(
    (head) => head.target === reference.target && head.user !== reference.user,
  ),
]
const percent = (chars: number) =>
  `${right(Math.round((100 * chars) / total), 3)}%`
for (const head of others) {
  const { chars, first } = shared(reference, head)
  const read = cached(ends, chars)
  console.log(
    `  ${pad(id(head), 34)} ${right(chars, 7)} of ${total} (${percent(chars)})${ends.length ? `  reads ${right(read, 7)} (${percent(read)})` : ''}  ${first ? `differs from ${first}` : 'all of it'}`,
  )
}
console.log(
  ends.length
    ? '  Equal characters, and what a request reads of them from the cache: up to the last breakpoint before the first difference.'
    : '  Equal characters. A request reads from the cache only up to the last breakpoint before the first difference, and this capture has no scopes to tell where they are.',
)
