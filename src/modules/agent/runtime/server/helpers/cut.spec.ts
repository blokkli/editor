import { describe, it, expect } from 'vitest'
import {
  contextTokensOf,
  cutBlocks,
  OPEN_MESSAGE,
  planProgress,
  SUMMARY_REQUEST,
  withSummaryRequest,
} from './cut'
import type { GenericMessage } from '../../shared/types'
import { PLAN_APPROVED, PLAN_RULES } from './plan'
import type { ServerPlan } from './plan'

const plan: ServerPlan = {
  title: 'Two changes',
  steps: [
    { label: 'First', description: 'Write the first.', status: 'completed' },
    {
      label: 'Second',
      description: 'Write the second.',
      status: 'in_progress',
    },
    { label: 'Third', description: 'Write the third.', status: 'pending' },
  ],
  stepHasWork: false,
}

describe('contextTokensOf', () => {
  it('is the whole input of a request, cached or not', () => {
    expect(
      contextTokensOf({
        inputTokens: 40,
        outputTokens: 900,
        cacheCreationInputTokens: 300,
        cacheReadInputTokens: 17000,
      }),
    ).toBe(17340)
  })
})

describe('withSummaryRequest', () => {
  const ask = { type: 'text', text: SUMMARY_REQUEST }

  it('asks in a message of its own after a response', () => {
    const messages: GenericMessage[] = [
      { role: 'user', content: [{ type: 'text', text: 'Hello' }] },
      { role: 'assistant', content: [{ type: 'text', text: 'Hi.' }] },
    ]
    expect(withSummaryRequest(messages)).toEqual([
      ...messages,
      { role: 'user', content: [ask] },
    ])
  })

  it('asks at the end of the last message of the user', () => {
    const result = { type: 'tool_result', tool_use_id: 'a', content: '{}' }
    const messages: GenericMessage[] = [
      { role: 'user', content: [{ type: 'text', text: 'Hello' }] },
      {
        role: 'assistant',
        content: [{ type: 'tool_use', id: 'a', name: 'read', input: {} }],
      },
      { role: 'user', content: [result as never] },
    ]
    const asked = withSummaryRequest(messages)
    expect(asked).toEqual([
      ...messages.slice(0, 2),
      { role: 'user', content: [result, ask] },
    ])
    // The conversation's own messages are as they were.
    expect(messages[2]!.content).toEqual([result])
  })

  it('tells the model to write text, and not to call tools', () => {
    expect(SUMMARY_REQUEST).toContain('call no tools')
    // Text of the harness in the user's place is in square brackets.
    expect(SUMMARY_REQUEST.startsWith('[')).toBe(true)
    expect(SUMMARY_REQUEST.endsWith(']')).toBe(true)
  })

  // A summary that says "I read the guide, I don't need it again" keeps the
  // model from reading what is gone (seen with the real model).
  it('asks for what a read is still needed for, not that it was read', () => {
    expect(SUMMARY_REQUEST).toContain('any guide')
    expect(SUMMARY_REQUEST).toContain('not that you read')
  })
})

// What the system prompt said for every conversation, where few have a plan.
describe('how a plan runs', () => {
  it('comes with the approval of a plan', () => {
    expect(PLAN_APPROVED).toBe(
      `The user approved the plan. Work through it now, in this turn: ${PLAN_RULES}`,
    )
  })

  it('names the tool that ends a step, and when the plan ends', () => {
    expect(PLAN_RULES).toContain(
      "do the current step's work with your tools, then call complete_plan_step, whose result names the next step.",
    )
    expect(PLAN_RULES).toContain(
      'The plan ends when complete_plan_step says that all steps are completed',
    )
  })
})

describe('planProgress', () => {
  // The plan's approval said how a plan runs, and the cut removed it.
  it('says how far the plan is, and how it goes on', () => {
    expect(planProgress(plan)).toBe(
      [
        'The plan "Two changes" is running. Its steps:',
        '1. First (done)',
        '2. Second (the current step): Write the second.',
        '3. Third (open): Write the third.',
        `Go on with it: ${PLAN_RULES}`,
      ].join('\n'),
    )
  })

  it('says nothing of a plan without an open step', () => {
    expect(
      planProgress({
        title: 'Done',
        steps: [{ label: 'Only', description: 'x', status: 'completed' }],
        stepHasWork: true,
      }),
    ).toBeNull()
  })
})

describe('cutBlocks', () => {
  const stateNotes = [
    {
      type: 'note' as const,
      text: 'Editor state: the edit mode is "editing".',
    },
    { type: 'note' as const, text: 'Page title: "Trams"', data: true as const },
  ]

  it('begins with the summary, then the editor state', () => {
    const blocks = cutBlocks({
      summary: '  The user asked for a title. It was added.\n',
      plan: null,
      open: false,
      stateNotes,
    })
    expect(blocks).toEqual([
      {
        type: 'text',
        text: expect.stringMatching(
          /^\[.+\]\n\nThe user asked for a title\. It was added\.$/s,
        ),
      },
      ...stateNotes,
    ])
    const intro = (blocks[0] as { text: string }).text.split('\n\n')[0]
    expect(intro).toContain('replaced by the summary below')
    // Every tool result is gone, not only what was read of the page.
    expect(intro).toContain('The results of your tool calls are gone')
    expect(intro).toContain('any guide')
    expect(intro).toContain('Read again')
  })

  it('has the plan, and names the message the model was working on', () => {
    const blocks = cutBlocks({
      summary: 'A summary.',
      plan,
      open: true,
      stateNotes,
    })
    expect(blocks.map((b) => b.type)).toEqual([
      'text',
      'text',
      'note',
      'note',
      'text',
    ])
    expect((blocks[1] as { text: string }).text).toBe(`[${planProgress(plan)}]`)
    // A line of the harness, and nothing after it: the user's message is
    // the log's next entry, as they sent it.
    expect(blocks.at(-1)).toEqual({ type: 'text', text: OPEN_MESSAGE })
  })
})
