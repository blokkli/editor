import { describe, it, expect, vi } from 'vitest'
import { z } from 'zod'
import type { Peer } from 'crossws'
import type {
  MockScript,
  PageContext,
  ServerMessage,
  ServerToolMetadata,
  Transcript,
} from '../../../shared/types'
import { Session } from '.'

/**
 * The agent's loop without a browser: a `Session`, the mock provider that
 * plays a script, and a peer that answers the tool calls as the editor would.
 */

vi.mock('#blokkli-build/agent-server', async () => {
  const { createMockProvider } = await import('../../providers/mock')
  const prompts = await Promise.all([
    import('../../default-system-prompts/available-skills'),
    import('../../default-system-prompts/available-tools'),
    import('../../default-system-prompts/plan-mode'),
  ])
  return {
    createMockProvider,
    enableMock: true,
    debugPrompt: false,
    allowedFetchOrigins: [],
    toolDefinitions: [],
    provider: {
      name: 'none',
      createStream() {
        throw new Error('The test has no provider but the mock.')
      },
    },
    models: [{ name: 'test-model', label: 'Test', isDefault: true }],
    skills: [
      {
        name: 'searching',
        label: 'Searching',
        description: 'How to search the page.',
        getContents: () => 'Search for the word itself.',
        tools: ['search_text'],
      },
    ],
    systemPrompts: [
      {
        id: 'role',
        title: 'Role',
        weight: 0,
        cacheGroup: 'static',
        getPrompt: () => 'You edit the page.',
      },
      ...prompts.map((m) => m.default),
    ],
  }
})

const SECRET = 'secret'

const tools: ServerToolMetadata[] = [
  {
    name: 'read_page',
    description: 'Reads the page.',
    category: 'query',
    modes: [],
    paramsSchema: z.object({}),
    volatile: true,
  },
  {
    name: 'write_page',
    description: 'Writes the page.',
    category: 'mutation',
    modes: [],
    paramsSchema: z.object({ text: z.string() }),
  },
  {
    name: 'search_text',
    description: 'Searches the page.',
    category: 'query',
    modes: [],
    paramsSchema: z.object({ query: z.string() }),
    lazy: true,
    volatile: true,
  },
]

const pageContext: PageContext = {
  title: 'Trams',
  entityType: 'node',
  entityUuid: '1',
  entityBundle: 'page',
  bundleLabel: 'Page',
  itemEntityType: 'paragraph',
  bundles: [],
  interfaceLanguage: 'en',
  entityLanguage: 'en',
  isPublished: true,
  editMode: 'editing',
  fragments: [],
  entityContentFields: [],
}

type Results = Record<string, (params: Record<string, unknown>) => unknown>

function setup(script: MockScript, results: Results = {}) {
  const session = new Session(tools)
  const sent: ServerMessage[] = []
  let turnEnded: (() => void) | null = null

  const peer = {
    send(data: string) {
      const message = JSON.parse(data) as ServerMessage
      sent.push(message)
      if (message.type === 'tool_call') {
        const result = results[message.tool]?.(message.params) ?? {}
        queueMicrotask(() =>
          session.resolveToolResult(message.callId, { result }),
        )
      } else if (
        message.type === 'server_tool_result' &&
        message.tool === 'create_plan'
      ) {
        queueMicrotask(() => session.approvePlan())
      } else if (message.type === 'conversation_state') {
        // The last message of a turn.
        turnEnded?.()
      }
    },
  } as unknown as Peer

  session.useMockProvider(script)
  session.init(
    tools.map((t) => t.name),
    { ...pageContext },
  )

  return {
    session,
    sent,
    /** Sends a prompt and waits for the turn to end. */
    prompt(
      prompt: string,
      options: { rollbackToUserMessageIndex?: number } = {},
    ) {
      return new Promise<void>((resolve) => {
        turnEnded = resolve
        session.start(peer, {
          prompt,
          apiKey: '',
          authSecret: SECRET,
          ...options,
        })
      })
    },
    transcript(): Transcript {
      session.getTranscript(peer)
      const message = sent.at(-1)!
      if (message.type !== 'transcript') throw new Error('No transcript.')
      return message.transcript
    },
    /** The state the client stores, as the last turn sent it. */
    state() {
      const message = sent.findLast((m) => m.type === 'conversation_state')
      if (message?.type !== 'conversation_state') throw new Error('No state.')
      return message.state
    },
    peer,
  }
}

const call = (id: string, name: string, input: Record<string, unknown> = {}) =>
  ({ type: 'tool_use', id, name, input }) as const

const agent = (...content: (string | ReturnType<typeof call>)[]) => ({
  type: 'agent' as const,
  content: content.map((c) =>
    typeof c === 'string' ? { type: 'text' as const, text: c } : c,
  ),
})

/** What the guard found for each request, one line per change. */
function changes(transcript: Transcript): string[][] {
  return transcript.requests.map((request) =>
    request.verdict.changes.map((c) => `${c.part}: ${c.detail}`),
  )
}

describe('the agent loop', () => {
  // A read, a write, the read again, a skill with a tool, and a plan with
  // two steps: everything that rewrites a request today.
  const script: MockScript = [
    agent('Reading.', call('t1', 'read_page')),
    agent(call('t2', 'write_page', { text: 'New' })),
    agent(call('t3', 'read_page')),
    agent(call('t4', 'load_skills', { names: ['searching'] })),
    agent(call('t5', 'search_text', { query: 'tram' })),
    agent(
      call('t6', 'create_plan', {
        title: 'Two changes',
        steps: [
          { label: 'First', description: 'Write the first.' },
          { label: 'Second', description: 'Write the second.' },
        ],
      }),
    ),
    agent(call('t7', 'write_page', { text: 'First' })),
    agent(call('t8', 'complete_plan_step')),
    agent(call('t9', 'write_page', { text: 'Second' })),
    agent(call('t10', 'complete_plan_step')),
    agent('Done.'),
  ]

  const results: Results = {
    read_page: () => ({ text: 'Old' }),
    write_page: () => ({ success: true }),
    search_text: () => ({ matches: 2 }),
  }

  it('plays the script to its end', async () => {
    const { prompt, sent, transcript } = setup(script, results)
    await prompt('Change the page.')

    expect(sent.filter((m) => m.type === 'error')).toEqual([])
    expect(sent.findLast((m) => m.type === 'done')).toEqual({
      type: 'done',
      message: 'Done.',
    })
    expect(
      sent.filter((m) => m.type === 'tool_call').map((m) => m.tool),
    ).toEqual([
      'read_page',
      'write_page',
      'read_page',
      'search_text',
      'write_page',
      'write_page',
    ])
    expect(transcript().requests).toHaveLength(script.length)
  })

  it('logs what each request changed of the one before', async () => {
    const { prompt, transcript } = setup(script, results)
    await prompt('Change the page.')

    const requests = transcript().requests
    expect(requests[0]!.verdict).toEqual({
      unchanged: true,
      baseline: 'new',
      changes: [],
    })
    expect(requests.map((r) => r.messages)).toEqual([
      1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21,
    ])
    expect(changes(transcript())).toMatchInlineSnapshot(`
      [
        [],
        [],
        [
          "messages: message 2 (user), block 0 (tool_result) differs",
        ],
        [],
        [
          "system: block 1 ("## Available Skills") differs",
          "tools: added: search_text; removed: load_tools",
        ],
        [],
        [
          "system: block 2 ("## PLAN MODE ENABLED") is new",
          "tools: added: complete_plan_step; removed: create_plan",
        ],
        [
          "messages: message 6 (user), block 0 (tool_result) differs",
        ],
        [
          "system: block 2 ("## PLAN MODE ENABLED") differs",
        ],
        [],
        [
          "system: block 2 ("## PLAN MODE ENABLED") is gone",
          "tools: added: create_plan; removed: complete_plan_step",
        ],
      ]
    `)
  })

  it('logs the usage and the stop reason of each request', async () => {
    const { prompt, transcript } = setup(
      [
        {
          ...agent(call('t1', 'read_page')),
          usage: {
            inputTokens: 10,
            outputTokens: 20,
            cacheCreationInputTokens: 300,
            cacheReadInputTokens: 0,
          },
        },
        {
          ...agent('Read.'),
          usage: { inputTokens: 5, outputTokens: 2, cacheReadInputTokens: 300 },
        },
      ],
      results,
    )
    const before = Date.now()
    await prompt('Read the page.')

    const requests = transcript().requests
    expect(requests.map((r) => [r.stopReason, r.usage])).toEqual([
      [
        'tool_use',
        {
          inputTokens: 10,
          outputTokens: 20,
          cacheCreationInputTokens: 300,
          cacheReadInputTokens: 0,
        },
      ],
      [
        'end_turn',
        {
          inputTokens: 5,
          outputTokens: 2,
          cacheCreationInputTokens: 0,
          cacheReadInputTokens: 300,
        },
      ],
    ])
    expect(requests[0]!.at).toBeGreaterThanOrEqual(before)
    expect(requests[1]!.at).toBeGreaterThanOrEqual(requests[0]!.at)
  })

  it('sends the usage of a scripted response to the client', async () => {
    const { prompt, sent } = setup([
      { ...agent('Hi.'), usage: { inputTokens: 7, outputTokens: 3 } },
    ])
    await prompt('Hello')

    expect(sent.filter((m) => m.type === 'usage')).toEqual([
      {
        type: 'usage',
        usage: {
          inputTokens: 7,
          outputTokens: 3,
          cacheCreationInputTokens: 0,
          cacheReadInputTokens: 0,
          pricing: null,
        },
      },
    ])
  })

  it('counts the calls refused for the shape of their input', async () => {
    const { prompt, transcript, sent } = setup(
      [
        agent(call('t1', 'write_page', { text: 5 })),
        agent(call('t2', 'load_skills', { names: 'none' })),
        agent(call('t3', 'write_page', { text: 'Five' })),
        agent('Done.'),
      ],
      results,
    )
    await prompt('Write five.')

    expect(transcript().refusedForShape).toBe(2)
    // Only the valid call reached the editor.
    expect(sent.filter((m) => m.type === 'tool_call')).toHaveLength(1)
  })

  it('compares only what a retry kept', async () => {
    const { prompt, transcript } = setup(
      [
        agent(call('t1', 'read_page')),
        agent('Read.'),
        agent('Something.'),
        agent('Something else.'),
      ],
      results,
    )
    await prompt('Read the page.')
    await prompt('And now?')
    // The second prompt again, edited: the first turn stays.
    await prompt('And then?', { rollbackToUserMessageIndex: 1 })

    const requests = transcript().requests
    expect(requests.map((r) => r.verdict.baseline)).toEqual([
      'new',
      undefined,
      undefined,
      'truncated',
    ])
    expect(requests.map((r) => r.messages)).toEqual([1, 3, 5, 5])
    expect(changes(transcript())).toEqual([[], [], [], []])
  })

  it('starts the log again with a new conversation', async () => {
    const { prompt, transcript, session, peer } = setup([
      agent('One.'),
      agent('Two.'),
    ])
    await prompt('First')
    session.newConversation(peer, SECRET)
    await prompt('Second')

    const requests = transcript().requests
    expect(requests).toHaveLength(1)
    expect(requests[0]!.verdict.baseline).toBe('new')
    expect(transcript().refusedForShape).toBe(0)
  })

  it('has nothing to compare a restored conversation to', async () => {
    const first = setup([agent('One.'), agent('Two.')])
    await first.prompt('First')

    const second = setup([agent('One.'), agent('Two.')])
    expect(second.session.restoreConversation(first.state(), SECRET)).toEqual({
      success: true,
    })
    await second.prompt('Second')

    const requests = second.transcript().requests
    expect(requests).toHaveLength(1)
    expect(requests[0]!.verdict).toEqual({
      unchanged: true,
      baseline: 'restored',
      changes: [],
    })
    // The mock goes on where the conversation stopped.
    expect(second.sent.findLast((m) => m.type === 'done')).toEqual({
      type: 'done',
      message: 'Two.',
    })
  })
})
