import { describe, expect, it } from 'vitest'
import {
  caseParts,
  compare,
  tally,
  type Conversation,
  type RoutedMessage,
} from '../../scripts/agent-routing/report'

// What `bun run agent:routing` reports: the routing's picks for the model
// test's cases, against what a run's conversations did.

const call = (name: string, input: Record<string, unknown> = {}) => ({
  type: 'tool_use',
  name,
  input,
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
        name: 'get_page_text',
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
        seen: [call('load_tools', { tools: ['get_page_text'] })],
      },
      { type: 'user', harness: true, seen: [{ type: 'tool_result' }] },
      { type: 'agent', seen: [call('get_page_text')] },
      { type: 'user', seen: [{ type: 'tool_result' }] },
      // A response that only loads.
      {
        type: 'agent',
        seen: [
          call('load_tools', { tools: ['search_text'] }),
          call('load_skills', { names: ['page-review'] }),
        ],
      },
      { type: 'user', seen: [{ type: 'tool_result' }] },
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
    expect(parts.get(1)!.called).toEqual(['get_page_text', 'search_text'])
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
        pick(['get_page_text'], ['page-review']),
        pick(['get_page_text', 'search_text'], ['page-review']),
        pick(['get_page_text'], ['page-review']),
      ]),
    )
    expect(mixed.tools).toEqual([
      ['get_page_text', 3],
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

describe("the routing's picks against a run", () => {
  it('counts what a case called of them, and what the model loaded', () => {
    const result = compare(
      [
        // Twice the tool the case called, once one it never did.
        routed(1, [
          pick(['get_page_text']),
          pick(['get_page_text']),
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
    )
    expect(result.cases).toBe(2)
    // Five of the six picks of a tool were of one that the case called.
    expect(result.picked).toBe(6)
    expect(result.called).toBe(5)
    // The definitions' tokens, three characters each, a pick: get_page_text
    // has about 100, move_paragraphs about 300.
    expect(Math.round(result.tokens / 10)).toBe(
      Math.round((2 * 100 + 4 * 300) / 10),
    )
    expect(Math.round(result.unusedTokens / 10)).toBe(30)
    // search_text and move_paragraphs: the routing picks the second in most
    // of its answers.
    expect(result.loaded).toEqual(['search_text', 'move_paragraphs'])
    expect(result.nowPicked).toEqual(['move_paragraphs'])
    expect(result.loadRequests).toBe(1)
  })
})
