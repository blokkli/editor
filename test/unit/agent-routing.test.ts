import { describe, expect, it } from 'vitest'
import {
  casePrompts,
  caseParts,
  cents,
  compare,
  seconds,
  selected,
  skillTools,
  tally,
  tokens,
  type Conversation,
  type RoutedMessage,
} from '../../scripts/agent-routing/report'

// What `bun run agent:routing` reports: the routing's picks for the model
// test's cases, against what a run's conversations did.

const call = (
  name: string,
  input: Record<string, unknown> = {},
  id?: string,
) => ({ type: 'tool_use', name, input, id })

/** The result of a call that loaded skills, as a transcript has it. */
const loaded = (id: string, skills: string[], tools: string[]) => ({
  type: 'tool_result',
  tool_use_id: id,
  content: JSON.stringify({
    loaded: skills,
    ...(tools.length ? { tools_loaded: tools } : {}),
  }),
})

/** Two cases: the first loads and calls, the second calls what is loaded. */
const conversation: Conversation = {
  transcript: {
    tools: [
      {
        name: 'add_paragraphs',
        description: 'x'.repeat(300),
        input_schema: {},
      },
      {
        name: 'get_all_page_content',
        description: 'x'.repeat(240),
        input_schema: {},
        deferred: true,
      },
      {
        name: 'search_text',
        description: 'x'.repeat(540),
        input_schema: {},
        deferred: true,
      },
      {
        name: 'move_paragraphs',
        description: 'x'.repeat(840),
        input_schema: {},
        deferred: true,
      },
    ],
    messages: [
      { type: 'user', harness: true, seen: [{ type: 'note', text: 'State.' }] },
      { type: 'user', seen: [{ type: 'text', text: 'Summarise the page.' }] },
      // The routing's loads, which the server wrote.
      {
        type: 'agent',
        harness: true,
        seen: [call('load_tools', { tools: ['get_all_page_content'] })],
      },
      { type: 'user', harness: true, seen: [{ type: 'tool_result' }] },
      { type: 'agent', seen: [call('get_all_page_content')] },
      { type: 'user', seen: [{ type: 'tool_result' }] },
      // A response that only loads. The skill brings a tool.
      {
        type: 'agent',
        seen: [
          call('load_tools', { tools: ['search_text'] }),
          call('load_skills', { names: ['page-review'] }, 'skills_1'),
        ],
      },
      {
        type: 'user',
        seen: [
          { type: 'tool_result' },
          loaded('skills_1', ['page-review'], ['get_all_page_content']),
        ],
      },
      { type: 'agent', seen: [call('search_text'), call('add_paragraphs')] },
      { type: 'user', seen: [{ type: 'tool_result' }] },
      { type: 'agent', seen: [{ type: 'text', text: 'Done.' }] },
      { type: 'user', seen: [{ type: 'text', text: 'Move it up.' }] },
      // Loads and calls in one response: no request only to load.
      {
        type: 'agent',
        seen: [
          call('load_tools', { tools: ['move_paragraphs'] }),
          call('search_text'),
        ],
      },
      { type: 'user', seen: [{ type: 'tool_result' }] },
      { type: 'agent', seen: [call('move_paragraphs')] },
    ],
  },
}

const prompts = new Map([
  [1, 'Summarise the page.'],
  [2, 'Move it up.'],
  [3, 'Never sent.'],
])

const pick = (tools: string[], skills: string[] = []) => ({
  tools,
  skills,
  language: 'en',
  usage: {
    inputTokens: 5000,
    outputTokens: 40,
    cacheCreationInputTokens: 0,
    cacheReadInputTokens: 0,
    pricing: { input: 0.1, cacheWrite: 0.125, cacheRead: 0.01, output: 0.5 },
  },
})

const routed = (
  id: number,
  picks: ReturnType<typeof pick>[],
): RoutedMessage => ({
  case: id,
  conversation: 'page',
  opens: id === 1,
  text: prompts.get(id)!,
  picks,
})

describe("a case's part of a conversation", () => {
  const parts = caseParts(conversation, prompts)

  it('is from its first prompt to the next case', () => {
    expect([...parts.keys()]).toEqual([1, 2])
    // Only the tools to load: add_paragraphs is always there.
    expect(parts.get(1)!.called).toEqual([
      'get_all_page_content',
      'search_text',
    ])
    expect(parts.get(2)!.called).toEqual(['search_text', 'move_paragraphs'])
  })

  it('has what the model loaded itself, not what the server loaded', () => {
    expect(parts.get(1)).toMatchObject({
      loadedTools: ['search_text'],
      loadedSkills: ['page-review'],
      loadRequests: 1,
    })
    expect(parts.get(2)).toMatchObject({
      loadedTools: ['move_paragraphs'],
      loadedSkills: [],
      loadRequests: 0,
    })
  })
})

describe('what the routing picked for a prompt', () => {
  it('is counted by name, and said to be the same or not', () => {
    const mixed = tally(
      routed(1, [
        pick(['get_all_page_content'], ['page-review']),
        pick(['get_all_page_content', 'search_text'], ['page-review']),
        pick(['get_all_page_content'], ['page-review']),
      ]),
    )
    expect(mixed.tools).toEqual([
      ['get_all_page_content', 3],
      ['search_text', 1],
    ])
    expect(mixed.skills).toEqual([['page-review', 3]])
    expect(mixed.same).toBe(false)

    // The order of a pick's names doesn't count.
    const same = tally(
      routed(1, [pick(['a', 'b'], ['s']), pick(['b', 'a'], ['s'])]),
    )
    expect(same.same).toBe(true)
  })
})

describe('the tools that come with a skill', () => {
  it("are read from the results of a run's loads", () => {
    expect(skillTools([conversation])).toEqual(
      new Map([['page-review', ['get_all_page_content']]]),
    )
  })

  // A result names the tools of all its skills together: a skill has what
  // every load of it at a conversation's start brought.
  it('are what every first load of the skill has', () => {
    const load = (id: string, skills: string[], tools: string[]) => [
      {
        type: 'agent',
        harness: true,
        seen: [call('load_skills', { names: skills }, id)],
      },
      { type: 'user', harness: true, seen: [loaded(id, skills, tools)] },
    ]
    const starting = (...messages: Conversation['transcript']['messages']) => ({
      transcript: { tools: [], messages },
    })
    const tools = skillTools([
      starting(...load('a', ['rewrite', 'style'], ['update_text_fields'])),
      starting(...load('b', ['style', 'charts'], ['create_chart'])),
      starting(
        ...load('c', ['review'], []),
        // Later in a conversation, a result leaves out what is loaded: it
        // says nothing against a first load, and is all there is for a
        // skill without one.
        ...load('d', ['rewrite', 'library'], ['search_library']),
      ),
    ])
    expect(tools.get('style')).toEqual([])
    expect(tools.get('rewrite')).toEqual(['update_text_fields'])
    expect(tools.get('charts')).toEqual(['create_chart'])
    expect(tools.get('review')).toEqual([])
    expect(tools.get('library')).toEqual(['search_library'])
  })
})

describe("what the routing's requests cost", () => {
  const pricing = {
    input: 0.1,
    cacheWrite: 0.125,
    cacheRead: 0.01,
    output: 0.5,
  }
  const pick = (usage: Record<string, number>) => ({
    skills: [],
    tools: [],
    language: null,
    usage: {
      inputTokens: 0,
      outputTokens: 0,
      cacheCreationInputTokens: 0,
      cacheReadInputTokens: 0,
      ...usage,
      pricing,
    },
  })

  // The routing's lists are kept an hour, which costs twice the input: at
  // the price of five minutes, a first request would look cheaper than it is.
  it('counts what is kept an hour at its own price', () => {
    const written = pick({
      cacheCreationInputTokens: 1_000_000,
      cacheCreation1hInputTokens: 1_000_000,
    })
    expect(cents([written])).toBeCloseTo(20)
    const read = pick({
      cacheReadInputTokens: 1_000_000,
      outputTokens: 1_000_000,
    })
    expect(cents([read])).toBeCloseTo(51)
  })

  // Whether the provider's cache had the routing's lists: what the request
  // is built for.
  it("says how much of an answer's input was read from the cache", () => {
    expect(
      tokens([
        pick({
          inputTokens: 20,
          cacheCreationInputTokens: 3000,
          outputTokens: 60,
        }),
        pick({ inputTokens: 20, cacheReadInputTokens: 3000, outputTokens: 40 }),
        { skills: [], tools: [], language: null, usage: null },
      ]),
    ).toEqual({ input: 3020, read: 1500, output: 50 })
    expect(tokens([])).toBeNull()
  })

  it("counts nothing for an answer that is not the model's", () => {
    expect(
      cents([{ skills: [], tools: [], language: null, usage: null }]),
    ).toBe(0)
  })
})

describe('how long the routing took', () => {
  it('is the median and the longest, of the answers that were timed', () => {
    const timed = (ms?: number) => ({ ...pick([]), ms })
    expect(seconds([timed(900), timed(700), timed(2400), timed(1100)])).toEqual(
      { median: 1, longest: 2.4 },
    )
    // A file from before the answers were timed.
    expect(seconds([timed(), timed()])).toBeNull()
  })
})

// A probe is a prompt that only the routing is asked, on a selection that no
// case starts with: no conversation of a run is its own.
describe('a probe', () => {
  const probe: RoutedMessage = {
    case: null,
    probe: 'summary-of-selected',
    // The words of case 1, with a paragraph selected.
    text: 'Summarise the page.',
    selection: ['text'],
    picks: [pick(['move_paragraphs'])],
  }

  it("is no case, whose prompt a run's conversation is found by", () => {
    expect(casePrompts([routed(1, []), probe, routed(2, [])])).toEqual(
      new Map([
        [1, 'Summarise the page.'],
        [2, 'Move it up.'],
      ]),
    )
  })

  it('is left out of the comparison with a run', () => {
    const parts = caseParts(conversation, prompts)
    const tools = conversation.transcript.tools
    const bySkill = skillTools([conversation])
    const cases = [routed(1, [pick(['get_all_page_content'])])]
    expect(compare([...cases, probe], parts, tools, bySkill)).toEqual(
      compare(cases, parts, tools, bySkill),
    )
  })

  it('is counted like a case, by what was picked for it', () => {
    expect(tally(probe)).toEqual({
      skills: [],
      tools: [['move_paragraphs', 1]],
      same: true,
    })
  })
})

describe('what was selected', () => {
  it('is named by the types, or as nothing', () => {
    const message = routed(1, [])
    expect(selected({ ...message, selection: ['accordion', 'text'] })).toBe(
      'accordion, text',
    )
    expect(selected({ ...message, selection: [] })).toBe('nothing')
  })

  // A file from before the routing was told what is selected.
  it("is not said for a file that doesn't have it", () => {
    expect(selected(routed(1, []))).toBeNull()
  })
})

describe("the routing's picks against a run", () => {
  it('counts what a case called of them, and what the model loaded', () => {
    const result = compare(
      [
        // Twice a skill with the tool it brings, which the case called;
        // once a tool that the case never called.
        routed(1, [
          pick(['get_all_page_content'], ['page-review']),
          pick([], ['page-review']),
          pick(['move_paragraphs']),
        ]),
        // Always what the model had to load itself.
        routed(2, [
          pick(['move_paragraphs']),
          pick(['move_paragraphs']),
          pick(['move_paragraphs']),
        ]),
        // No conversation of the run has the case.
        routed(3, [pick(['search_text'])]),
      ],
      caseParts(conversation, prompts),
      conversation.transcript.tools,
      skillTools([conversation]),
    )
    expect(result.cases).toBe(2)
    // The routing's own: three of its four picks of a tool were of one that
    // the case called. A tool that a picked skill brings isn't its own,
    // whether or not the answer names it too.
    expect(result.own).toMatchObject({ picked: 4, called: 3 })
    // The definitions' tokens, three characters each, a pick:
    // move_paragraphs has about 300, get_all_page_content about 100.
    expect(Math.round(result.own.tokens / 10)).toBe(120)
    expect(Math.round(result.own.unusedTokens / 10)).toBe(30)
    // What came with the skills: get_all_page_content twice, called by its case.
    expect(result.withSkills).toMatchObject({ picked: 2, called: 2 })
    expect(Math.round(result.withSkills.tokens / 10)).toBe(20)
    expect(result.withSkills.unusedTokens).toBe(0)
    // search_text and move_paragraphs: the routing picks the second in most
    // of its answers.
    expect(result.loaded).toEqual(['search_text', 'move_paragraphs'])
    expect(result.nowPicked).toEqual(['move_paragraphs'])
    expect(result.loadRequests).toBe(1)
  })
})
