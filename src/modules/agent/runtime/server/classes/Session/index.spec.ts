import { describe, it, expect, vi } from 'vitest'
import { z } from 'zod'
import type { Peer } from 'crossws'
import type {
  GenericContentBlock,
  MockScript,
  PageChanges,
  PageContext,
  ServerMessage,
  ServerToolMetadata,
  Transcript,
} from '../../../shared/types'
import { MAX_RESULT_CHARS } from '../../../shared/resultCap'
import { unpackState } from '../../helpers/storedState'
import { toolUseEvent } from '../../providers/toolUse'
import type { AIProvider, StreamEvent } from '../../providers/types'
import { Session } from '.'
import type { SessionStartOptions } from '.'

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

type SetupOptions = {
  /**
   * Sees every message the session sends. `true` means that the message is
   * dealt with: the peer then doesn't answer it as the editor would.
   */
  onMessage?: (message: ServerMessage) => boolean | void
}

function setup(
  script: MockScript,
  results: Results = {},
  { onMessage }: SetupOptions = {},
) {
  const session = new Session(tools)
  const sent: ServerMessage[] = []
  let turnEnded: (() => void) | null = null

  const peer = {
    send(data: string) {
      const message = JSON.parse(data) as ServerMessage
      sent.push(message)
      if (onMessage?.(message)) return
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
    prompt(prompt: string, options: Partial<SessionStartOptions> = {}) {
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
    /** The ids under which the session recorded the user's messages. */
    recorded(): string[] {
      return sent.flatMap((m) =>
        m.type === 'prompt_recorded' ? [m.entryId] : [],
      )
    },
    /** Plays these events instead of a script: one list per request. */
    play(requests: (StreamEvent[] | Error)[]) {
      let request = 0
      const provider: AIProvider = {
        name: 'events',
        async *createStream() {
          const events = requests[request++] ?? [
            { type: 'message_end', stop_reason: 'end_turn' },
          ]
          if (events instanceof Error) throw events
          yield* events
        },
      }
      Object.assign(session, { provider })
    },
    /** The state the client stores, as the last turn sent it. */
    state() {
      const message = sent.findLast((m) => m.type === 'conversation_state')
      if (message?.type !== 'conversation_state') throw new Error('No state.')
      return message.state
    },
    /** The entries of that state: what only the server reads. */
    stored() {
      const message = sent.findLast((m) => m.type === 'conversation_state')
      if (message?.type !== 'conversation_state') throw new Error('No state.')
      const state = unpackState(message.state, SECRET)
      if (!state) throw new Error('The state has no valid signature.')
      return state.entries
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

/** Every tool result of a list of blocks, by its call's id. */
function toolResults(blocks: GenericContentBlock[][]): Record<string, string> {
  return Object.fromEntries(
    blocks
      .flat()
      .filter((block) => block.type === 'tool_result')
      .map((block) => [block.tool_use_id, block.content]),
  )
}

/** The blocks of the transcript's rows, with the row they are in. */
function blocksOf(transcript: Transcript, type: 'tool_use' | 'tool_result') {
  return transcript.messages.flatMap((row, index) =>
    (Array.isArray(row.seen) ? row.seen : [])
      .filter((block) => block.type === type)
      .map((block) => ({ row: index, block })),
  )
}

describe('the agent loop', () => {
  // A read, a write, the read again, a skill with a tool, and a plan with
  // two steps: everything that rewrote a request once. The system prompt and
  // the tools still change.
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
    const all = changes(transcript())
    expect(all.flat().filter((c) => c.startsWith('messages'))).toEqual([])
    expect(all).toMatchInlineSnapshot(`
      [
        [],
        [],
        [],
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
        [],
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

  it('sends every earlier message as it was', async () => {
    // More turns than any age limit had, around a read and a write.
    const more = Array.from({ length: 10 }, (_, i) => agent(`Reply ${i}.`))
    const { prompt, transcript } = setup(
      [
        agent(call('t1', 'read_page')),
        agent(call('t2', 'write_page', { text: 'New' })),
        agent('Written.'),
        ...more,
      ],
      results,
    )
    await prompt('Change the page.')
    for (const [i] of more.entries()) await prompt(`Prompt ${i}`)

    const { requests, messages } = transcript()
    expect(requests).toHaveLength(13)
    expect(requests.every((r) => r.verdict.unchanged)).toBe(true)

    // The read's result and the write's input, twelve requests later.
    expect(messages[1]).toEqual({
      type: 'agent',
      seen: [{ type: 'tool_use', id: 't1', name: 'read_page', input: {} }],
    })
    expect(messages[2]).toEqual({
      type: 'user',
      seen: [
        { type: 'tool_result', tool_use_id: 't1', content: '{"text":"Old"}' },
      ],
    })
    expect(messages[3]).toEqual({
      type: 'agent',
      seen: [
        {
          type: 'tool_use',
          id: 't2',
          name: 'write_page',
          input: { text: 'New' },
        },
      ],
    })
  })

  it('stores the conversation as it was sent', async () => {
    const more = Array.from({ length: 9 }, (_, i) => agent(`Reply ${i}.`))
    const { prompt, transcript, stored } = setup(
      [
        agent(call('t1', 'read_page')),
        agent(call('t2', 'write_page', { text: 'New' })),
        agent('Written.'),
        ...more,
      ],
      results,
    )
    await prompt('Change the page.')
    for (const [i] of more.entries()) await prompt(`Prompt ${i}`)

    const entries = stored()
    expect(entries).toHaveLength(6 + 2 * more.length)
    expect(
      entries.map((e) => ({
        type: e.kind === 'response' ? 'agent' : 'user',
        seen: e.blocks,
      })),
    ).toEqual(transcript().messages)
    expect(toolResults(entries.map((e) => e.blocks))).toEqual({
      t1: '{"text":"Old"}',
      t2: '{"success":true}',
    })
  })

  it('cuts a long result once, when it is recorded', async () => {
    const {
      prompt,
      transcript,
      stored: entries,
    } = setup([agent(call('t1', 'read_page')), agent('Read.')], {
      read_page: () => ({ text: 'x'.repeat(MAX_RESULT_CHARS + 500) }),
    })
    await prompt('Read the page.')

    const stored = toolResults(entries().map((e) => e.blocks)).t1!
    expect(stored.startsWith('{"text":"xxx')).toBe(true)
    expect(stored.length).toBeLessThanOrEqual(MAX_RESULT_CHARS)
    expect(stored).toMatch(
      /x\n\[The result was cut off here: \d+ of its 100511 characters are missing\./,
    )
    // What the model saw is what is stored.
    expect(transcript().requests[1]!.verdict.unchanged).toBe(true)
    expect(toolResults(transcript().messages.map((m) => m.seen)).t1).toBe(
      stored,
    )
  })

  it('records every call of a response that also creates a plan', async () => {
    const { prompt, transcript, sent } = setup(
      [
        agent(
          call('t1', 'read_page'),
          call('t2', 'create_plan', {
            title: 'Two changes',
            steps: [
              { label: 'First', description: 'Write the first.' },
              { label: 'Second', description: 'Write the second.' },
            ],
          }),
          call('t3', 'write_page', { text: 'First' }),
        ),
        agent(call('t4', 'complete_plan_step')),
        agent(call('t5', 'write_page', { text: 'Second' })),
        agent(call('t6', 'complete_plan_step')),
        agent('Done.'),
      ],
      results,
    )
    await prompt('Change the page.')

    expect(sent.filter((m) => m.type === 'error')).toEqual([])
    expect(sent.findLast((m) => m.type === 'done')).toEqual({
      type: 'done',
      message: 'Done.',
    })

    // One response with its three calls, then their three results.
    const calls = blocksOf(transcript(), 'tool_use')
    const answers = blocksOf(transcript(), 'tool_result')
    expect(
      calls.slice(0, 3).map((c) => [c.row, 'id' in c.block && c.block.id]),
    ).toEqual([
      [1, 't1'],
      [1, 't2'],
      [1, 't3'],
    ])
    expect(
      answers
        .slice(0, 3)
        .map((a) => [a.row, 'tool_use_id' in a.block && a.block.tool_use_id]),
    ).toEqual([
      [2, 't1'],
      [2, 't2'],
      [2, 't3'],
    ])
    // The plan's result is recorded once, with the user's answer.
    const plan = answers[1]!.block
    expect('content' in plan && JSON.parse(plan.content as string)).toEqual({
      approved: true,
      message: 'Plan approved. Start executing now.',
      current_step: { label: 'First', description: 'Write the first.' },
    })
    // Every call has its result, and no request rewrote a message.
    expect(calls).toHaveLength(answers.length)
    expect(
      changes(transcript())
        .flat()
        .filter((c) => c.startsWith('messages')),
    ).toEqual([])
  })

  it('gives the calls it writes itself ids of their own', async () => {
    const { prompt, transcript, sent } = setup(
      [agent('One.'), agent('Two.')],
      results,
    )
    const written = {
      preSeededResults: [
        { toolName: 'read_page', params: {}, result: { text: 'Old' } },
      ],
      autoExecuteTools: [{ toolName: 'search_text', params: { query: 'a' } }],
    }
    await prompt('First.', written)
    await prompt('Second.', written)

    const ids = blocksOf(transcript(), 'tool_use').map(
      (c) => 'id' in c.block && c.block.id,
    )
    expect(ids).toHaveLength(4)
    expect(new Set(ids).size).toBe(4)

    // They aren't responses of the model: the script plays from its start.
    expect(sent.filter((m) => m.type === 'done').map((m) => m.message)).toEqual(
      ['One.', 'Two.'],
    )
    // The transcript says who wrote them.
    expect(
      transcript().messages.map((m) => [m.type, m.harness ?? false]),
    ).toEqual([
      ['user', false],
      ['agent', true],
      ['user', true],
      ['agent', true],
      ['user', true],
      ['agent', false],
      ['user', false],
      ['agent', true],
      ['user', true],
      ['agent', true],
      ['user', true],
      ['agent', false],
    ])
  })

  it('stores a reply as the model wrote it', async () => {
    const { prompt, sent, transcript } = setup([
      agent('Die Strasse heisst Seestraße.'),
    ])
    await prompt('Wie heisst die Strasse?')

    // The editor's user reads the Swiss spelling.
    expect(
      sent
        .filter((m) => m.type === 'text_delta')
        .map((m) => m.content)
        .join(''),
    ).toBe('Die Strasse heisst Seestrasse.')
    expect(sent.findLast((m) => m.type === 'done')).toEqual({
      type: 'done',
      message: 'Die Strasse heisst Seestrasse.',
    })
    // The model gets back what it wrote.
    expect(transcript().messages.at(-1)).toEqual({
      type: 'agent',
      seen: [{ type: 'text', text: 'Die Strasse heisst Seestraße.' }],
    })
  })

  it('stores the conversation as one signed string', async () => {
    const script = [
      agent(call('t1', 'read_page')),
      agent('Read.'),
      agent('Again.'),
    ]
    const first = setup(script, results)
    await first.prompt('Read the page.')

    const state = first.state()
    expect(Object.keys(state).sort()).toEqual(['hash', 'state'])
    expect(typeof state.state).toBe('string')

    // Another session goes on where this one stopped.
    const second = setup(script, results)
    expect(second.session.restoreConversation(state, SECRET)).toEqual({
      success: true,
    })
    const restored = second.transcript().messages
    expect(restored).toEqual(first.transcript().messages)
    await second.prompt('And again.')
    expect(second.sent.findLast((m) => m.type === 'done')).toEqual({
      type: 'done',
      message: 'Again.',
    })
    expect(second.transcript().messages.slice(0, restored.length)).toEqual(
      restored,
    )

    // A changed string, or another secret, restores nothing.
    const third = setup(script, results)
    expect(
      third.session.restoreConversation(
        { ...state, state: 'A' + state.state },
        SECRET,
      ).success,
    ).toBe(false)
    expect(third.session.restoreConversation(state, 'another').success).toBe(
      false,
    )
    expect(third.transcript().messages).toEqual([])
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
    const { prompt, transcript, recorded } = setup(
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
    await prompt('And then?', { replaces: recorded()[1] })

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

const STOPPED = {
  type: 'note',
  text: 'The user stopped your response at this point.',
}

/** The stored entries, without their ids. */
function rows(
  entries: { kind: string; harness?: true; blocks: GenericContentBlock[] }[],
) {
  return entries.map(({ kind, harness, blocks }) => ({
    kind,
    ...(harness ? { harness } : {}),
    blocks,
  }))
}

describe('a response that the user stops', () => {
  it('records what the response did', async () => {
    let stop = () => {}
    const env = setup(
      [
        agent('Writing.', call('t1', 'write_page', { text: 'New' })),
        agent('Then this.'),
      ],
      {
        // The stop arrives while the editor writes: the write still ends.
        write_page: () => {
          stop()
          return { success: true }
        },
      },
    )
    stop = () => env.session.cancel(env.peer)
    await env.prompt('Change the page.')

    expect(env.sent.filter((m) => m.type === 'error')).toEqual([])
    expect(env.sent.filter((m) => m.type === 'done')).toEqual([
      { type: 'done' },
    ])
    expect(rows(env.stored())).toEqual([
      {
        kind: 'prompt',
        blocks: [{ type: 'text', text: 'Change the page.' }],
      },
      {
        kind: 'response',
        blocks: [
          { type: 'text', text: 'Writing.' },
          call('t1', 'write_page', { text: 'New' }),
        ],
      },
      {
        kind: 'results',
        blocks: [
          {
            type: 'tool_result',
            tool_use_id: 't1',
            content: '{"success":true}',
          },
        ],
      },
      { kind: 'prompt', harness: true, blocks: [STOPPED] },
    ])
    expect(env.transcript().requests).toHaveLength(1)

    // The next message is sent with the results and the note before it,
    // and the model goes on with its next response.
    await env.prompt('And now?')
    const { requests } = env.transcript()
    expect(requests.map((r) => r.messages)).toEqual([1, 3])
    expect(requests[1]!.verdict).toEqual({ unchanged: true, changes: [] })
    expect(env.sent.findLast((m) => m.type === 'done')).toEqual({
      type: 'done',
      message: 'Then this.',
    })
  })

  it('keeps the text that was shown', async () => {
    const env = setup(
      [agent('Die Straße ist lang.')],
      {},
      {
        onMessage: (message) => {
          // Between the text and the end of its block.
          if (message.type === 'text_delta') env.session.cancel(env.peer)
        },
      },
    )
    await env.prompt('Describe the street.')

    expect(env.sent.filter((m) => m.type === 'done')).toEqual([
      { type: 'done' },
    ])
    expect(rows(env.stored())).toEqual([
      {
        kind: 'prompt',
        blocks: [{ type: 'text', text: 'Describe the street.' }],
      },
      {
        kind: 'response',
        blocks: [{ type: 'text', text: 'Die Straße ist lang.' }],
      },
      { kind: 'prompt', harness: true, blocks: [STOPPED] },
    ])
  })

  it('runs no further tool of a prompt', async () => {
    let stop = () => {}
    const env = setup([agent('Not asked.')], {
      read_page: () => {
        stop()
        return { text: 'Old' }
      },
    })
    stop = () => env.session.cancel(env.peer)
    await env.prompt('Fix it.', {
      autoExecuteTools: [
        { toolName: 'read_page', params: {} },
        { toolName: 'search_text', params: { query: 'tram' } },
      ],
    })

    expect(
      env.sent.filter((m) => m.type === 'tool_call').map((m) => m.tool),
    ).toEqual(['read_page'])
    expect(env.sent.filter((m) => m.type === 'done')).toEqual([
      { type: 'done' },
    ])
    expect(env.transcript().requests).toEqual([])
    const stored = env.stored()
    expect(stored.map((e) => e.kind)).toEqual([
      'prompt',
      'response',
      'results',
      'prompt',
    ])
    expect(toolResults(stored.map((e) => e.blocks))).toEqual({
      harness_2: '{"text":"Old"}',
    })
    expect(stored.at(-1)!.blocks).toEqual([STOPPED])
  })

  it('ends a plan that waits for its answer', async () => {
    const env = setup(
      [
        agent(
          call('t1', 'create_plan', {
            title: 'Two changes',
            steps: [
              { label: 'First', description: 'Write the first.' },
              { label: 'Second', description: 'Write the second.' },
            ],
          }),
        ),
      ],
      {},
      {
        onMessage: (message) => {
          if (message.type !== 'server_tool_result') return
          queueMicrotask(() => env.session.cancel(env.peer))
          return true
        },
      },
    )
    await env.prompt('Change the page.')

    const stored = env.stored()
    expect(stored.map((e) => e.kind)).toEqual([
      'prompt',
      'response',
      'results',
      'prompt',
    ])
    expect(toolResults(stored.map((e) => e.blocks))).toEqual({
      t1: JSON.stringify({
        approved: false,
        message: 'The user stopped your response before they answered.',
      }),
    })
    expect(env.sent.findLast((m) => m.type === 'plan_update')).toEqual({
      type: 'plan_update',
      plan: null,
    })
    expect(env.sent.filter((m) => m.type === 'done')).toEqual([
      { type: 'done' },
    ])
  })

  it('says so when nothing runs', () => {
    const { session, peer, sent } = setup([])
    session.cancel(peer)
    expect(sent).toEqual([{ type: 'done' }])
    expect(session.isProcessing).toBe(false)
  })

  it('gives up on a call that the editor never answers', async () => {
    vi.useFakeTimers()
    try {
      const env = setup(
        [agent(call('t1', 'write_page', { text: 'New' }))],
        {},
        {
          onMessage: (message) => {
            if (message.type !== 'tool_call') return
            queueMicrotask(() => env.session.cancel(env.peer))
            return true
          },
        },
      )
      const ended = env.prompt('Change the page.')
      await vi.advanceTimersByTimeAsync(60_000)
      await ended

      expect(toolResults(env.stored().map((e) => e.blocks))).toEqual({
        t1: '{"error":"The editor sent no result for this call."}',
      })
      expect(env.session.isProcessing).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('a response that ends early', () => {
  const cutOff = (name: string) => ({
    type: 'note',
    text: `Your response reached its limit of 16384 output tokens while you wrote the input of a "${name}" call, so that call wasn't made. The same call would end the same way: a shorter input fits, or several smaller calls (a small part first, then additions to it).`,
  })

  it('leaves out a tool call that the output limit cut off', async () => {
    const env = setup([])
    env.play([
      [
        { type: 'text_delta', text: 'Writing.' },
        { type: 'block', block: { type: 'text', text: 'Writing.' } },
        { type: 'tool_use_start', id: 't1', name: 'write_page' },
        toolUseEvent('t1', 'write_page', '{"text":"A long te'),
        { type: 'message_end', stop_reason: 'max_tokens' },
      ],
      [
        { type: 'block', block: { type: 'text', text: 'Shorter then.' } },
        { type: 'message_end', stop_reason: 'end_turn' },
      ],
    ])
    await env.prompt('Change the page.')

    expect(env.sent.filter((m) => m.type === 'tool_call')).toEqual([])
    expect(rows(env.stored())).toEqual([
      {
        kind: 'prompt',
        blocks: [{ type: 'text', text: 'Change the page.' }],
      },
      { kind: 'response', blocks: [{ type: 'text', text: 'Writing.' }] },
      { kind: 'prompt', harness: true, blocks: [cutOff('write_page')] },
      {
        kind: 'response',
        blocks: [{ type: 'text', text: 'Shorter then.' }],
      },
    ])
    expect(env.sent.findLast((m) => m.type === 'done')).toEqual({
      type: 'done',
      message: 'Shorter then.',
    })
  })

  it('keeps the calls before one that was cut off', async () => {
    const env = setup([], { read_page: () => ({ text: 'Old' }) })
    env.play([
      [
        { type: 'tool_use_start', id: 't1', name: 'read_page' },
        toolUseEvent('t1', 'read_page', '{}'),
        // The block of the second call never ends.
        { type: 'tool_use_start', id: 't2', name: 'write_page' },
        { type: 'message_end', stop_reason: 'max_tokens' },
      ],
    ])
    await env.prompt('Change the page.')

    expect(rows(env.stored())).toEqual([
      {
        kind: 'prompt',
        blocks: [{ type: 'text', text: 'Change the page.' }],
      },
      { kind: 'response', blocks: [call('t1', 'read_page')] },
      {
        kind: 'results',
        blocks: [
          { type: 'tool_result', tool_use_id: 't1', content: '{"text":"Old"}' },
        ],
      },
      { kind: 'prompt', harness: true, blocks: [cutOff('write_page')] },
    ])
    // The model answers the note.
    expect(env.transcript().requests).toHaveLength(2)
  })

  it('says that a reply was cut off', async () => {
    const env = setup([])
    env.play([
      [
        { type: 'text_delta', text: 'A long re' },
        { type: 'block', block: { type: 'text', text: 'A long re' } },
        { type: 'message_end', stop_reason: 'max_tokens' },
      ],
    ])
    await env.prompt('Describe the page.')

    expect(rows(env.stored()).slice(1)).toEqual([
      { kind: 'response', blocks: [{ type: 'text', text: 'A long re' }] },
      {
        kind: 'prompt',
        harness: true,
        blocks: [
          {
            type: 'note',
            text: 'Your response reached its limit of 16384 output tokens and ends where the limit cut it off.',
          },
        ],
      },
    ])
    expect(env.transcript().requests).toHaveLength(1)
    expect(env.sent.findLast((m) => m.type === 'done')).toEqual({
      type: 'done',
      message: 'A long re',
    })
  })

  const FAILED = {
    type: 'note',
    text: 'Your response ended at this point with an error, before it was complete.',
  }

  it('keeps the message of a request that failed', async () => {
    const env = setup([])
    env.play([
      Object.assign(new Error('Overloaded'), { status: 529 }),
      [
        { type: 'block', block: { type: 'text', text: 'Done.' } },
        { type: 'message_end', stop_reason: 'end_turn' },
      ],
    ])
    await env.prompt('Change the page.')

    expect(env.sent.filter((m) => m.type === 'error')).toEqual([
      expect.objectContaining({ type: 'error', errorType: 'overloaded' }),
    ])
    expect(rows(env.stored())).toEqual([
      {
        kind: 'prompt',
        blocks: [{ type: 'text', text: 'Change the page.' }],
      },
    ])

    // The retry names the message, so it is there once.
    await env.prompt('Change the page.', { replaces: env.recorded()[0] })
    expect(rows(env.stored())).toEqual([
      {
        kind: 'prompt',
        blocks: [{ type: 'text', text: 'Change the page.' }],
      },
      { kind: 'response', blocks: [{ type: 'text', text: 'Done.' }] },
    ])
  })

  it('keeps the message when the connection fails twice', async () => {
    const env = setup([])
    const failing: StreamEvent[] = [
      { type: 'text_delta', text: 'Wri' },
      { type: 'error', error: new Error('terminated') },
    ]
    env.play([failing, failing])
    await env.prompt('Change the page.')

    expect(env.transcript().requests).toHaveLength(2)
    expect(env.sent.filter((m) => m.type === 'error')).toEqual([
      expect.objectContaining({ type: 'error', retryable: true }),
    ])
    // What the user saw of the response that failed for good.
    expect(rows(env.stored())).toEqual([
      {
        kind: 'prompt',
        blocks: [{ type: 'text', text: 'Change the page.' }],
      },
      { kind: 'response', blocks: [{ type: 'text', text: 'Wri' }] },
      { kind: 'prompt', harness: true, blocks: [FAILED] },
    ])
  })

  it('records the tools that ran before a response failed', async () => {
    const env = setup([], { write_page: () => ({ success: true }) })
    env.play([
      [
        { type: 'tool_use_start', id: 't1', name: 'write_page' },
        toolUseEvent('t1', 'write_page', '{"text":"New"}'),
        { type: 'error', error: new Error('terminated') },
      ],
    ])
    await env.prompt('Change the page.')

    // The page changed: the request isn't sent again by itself.
    expect(env.transcript().requests).toHaveLength(1)
    expect(env.sent.filter((m) => m.type === 'error')).toHaveLength(1)
    expect(rows(env.stored())).toEqual([
      {
        kind: 'prompt',
        blocks: [{ type: 'text', text: 'Change the page.' }],
      },
      {
        kind: 'response',
        blocks: [call('t1', 'write_page', { text: 'New' })],
      },
      {
        kind: 'results',
        blocks: [
          {
            type: 'tool_result',
            tool_use_id: 't1',
            content: '{"success":true}',
          },
        ],
      },
      { kind: 'prompt', harness: true, blocks: [FAILED] },
    ])
  })
})

describe('a message that replaces another', () => {
  it('removes the one it names and what followed it', async () => {
    const env = setup([agent('First.'), agent('Second.'), agent('Third.')])
    await env.prompt('One.')
    await env.prompt('Two.')
    expect(env.recorded()).toEqual(['e1', 'e3'])

    await env.prompt('Two, again.', { replaces: 'e3' })
    expect(env.stored().map((e) => [e.id, e.blocks[0]])).toEqual([
      ['e1', { type: 'text', text: 'One.' }],
      ['e2', { type: 'text', text: 'First.' }],
      ['e5', { type: 'text', text: 'Two, again.' }],
      // The model's second response again: the first one stayed.
      ['e6', { type: 'text', text: 'Second.' }],
    ])
    expect(env.recorded()).toEqual(['e1', 'e3', 'e5'])
  })

  it('counts no message that the server wrote', async () => {
    // A plan's "continue" stands where a message of the user would: twice
    // per message here, as the model never works on the plan.
    const env = setup([
      agent(
        call('t1', 'create_plan', {
          title: 'Two changes',
          steps: [
            { label: 'First', description: 'Write the first.' },
            { label: 'Second', description: 'Write the second.' },
          ],
        }),
      ),
      agent('I will start.'),
      agent('Soon.'),
      agent('Later.'),
      agent('Now?'),
      agent('Not yet.'),
      agent('No.'),
    ])
    const prompts = () =>
      env
        .stored()
        .map((entry, index) => ({ entry, index }))
        .filter(({ entry }) => entry.kind === 'prompt')
        .map(({ entry, index }) => [
          index,
          entry.harness ? 'server' : 'user',
          entry.blocks[0],
        ])

    await env.prompt('Change the page.')
    await env.prompt('And now?')
    const continues = { type: 'text', text: '[Continue with the plan.]' }
    expect(prompts()).toEqual([
      [0, 'user', { type: 'text', text: 'Change the page.' }],
      [4, 'server', continues],
      [6, 'server', continues],
      [8, 'user', { type: 'text', text: 'And now?' }],
      [10, 'server', continues],
      [12, 'server', continues],
    ])

    // The user's second message, whatever stands between the two.
    await env.prompt('And then?', { replaces: env.recorded()[1] })
    expect(prompts()).toEqual([
      [0, 'user', { type: 'text', text: 'Change the page.' }],
      [4, 'server', continues],
      [6, 'server', continues],
      [8, 'user', { type: 'text', text: 'And then?' }],
      [10, 'server', continues],
      [12, 'server', continues],
    ])
  })

  it("refuses to replace a message that isn't the user's", async () => {
    const env = setup([agent('First.')])
    await env.prompt('One.')
    const before = env.stored()

    for (const id of ['e2', 'e9', '']) {
      env.sent.length = 0
      env.session.start(env.peer, {
        prompt: 'Two.',
        apiKey: '',
        authSecret: SECRET,
        replaces: id,
      })
      expect(env.sent).toEqual([
        {
          type: 'error',
          errorType: 'bad_request',
          message: `The conversation has no message of the user "${id}".`,
        },
      ])
      expect(env.session.isProcessing).toBe(false)
    }
    env.session.sendConversationState(env.peer, SECRET)
    expect(env.stored()).toEqual(before)
  })
})

describe('the changes of the page that the editor reports', () => {
  const edit = (uuid: string): PageChanges => ({
    by: 'user',
    made: [{ label: 'Edit', kind: 'edit', uuid }],
    undone: [],
  })
  const note = (text: string) => ({ type: 'note', text })

  it('records them before the message they came with', async () => {
    const env = setup([agent('First.'), agent('Second.')])
    await env.prompt('One.')
    await env.prompt('Two.', { pageChanges: edit('p1') })

    expect(rows(env.stored())).toEqual([
      { kind: 'prompt', blocks: [{ type: 'text', text: 'One.' }] },
      { kind: 'response', blocks: [{ type: 'text', text: 'First.' }] },
      {
        kind: 'prompt',
        harness: true,
        blocks: [
          note(
            'The user changed the page since your last response: "Edit" on paragraph p1. What you read of this paragraph before is outdated.',
          ),
        ],
      },
      { kind: 'prompt', blocks: [{ type: 'text', text: 'Two.' }] },
      { kind: 'response', blocks: [{ type: 'text', text: 'Second.' }] },
    ])
    // The note is the user's message's own: the requests stay unchanged.
    expect(changes(env.transcript())).toEqual([[], []])
  })

  it('keeps them when the message is replaced', async () => {
    const env = setup([agent('First.'), agent('Second.')])
    await env.prompt('One.', { pageChanges: edit('p1') })
    await env.prompt('One, again.', { replaces: env.recorded()[0] })

    expect(rows(env.stored()).map((row) => row.blocks)).toEqual([
      [expect.objectContaining({ type: 'note' })],
      [{ type: 'text', text: 'One, again.' }],
      [{ type: 'text', text: 'First.' }],
    ])
  })

  it('records after the results what came with them', async () => {
    const env = setup(
      [
        agent(call('t1', 'read_page'), call('t2', 'write_page', { text: 'A' })),
        agent('Done.'),
      ],
      {},
      {
        // The editor reports with each result what the user did meanwhile.
        onMessage(message) {
          if (message.type !== 'tool_call') return
          queueMicrotask(() =>
            env.session.resolveToolResult(message.callId, {
              result: { success: true },
              pageChanges: edit(message.tool === 'read_page' ? 'p1' : 'p2'),
            }),
          )
          return true
        },
      },
    )
    await env.prompt('Change the page.')

    expect(rows(env.stored()).slice(2)).toEqual([
      {
        kind: 'results',
        blocks: [
          expect.objectContaining({ type: 'tool_result', tool_use_id: 't1' }),
          expect.objectContaining({ type: 'tool_result', tool_use_id: 't2' }),
        ],
      },
      {
        kind: 'prompt',
        harness: true,
        blocks: [
          note(
            [
              'While you were working, the user changed the page:',
              '- "Edit" on paragraph p1',
              '- "Edit" on paragraph p2',
              'What you read of these paragraphs before is outdated.',
            ].join('\n'),
          ),
        ],
      },
      { kind: 'response', blocks: [{ type: 'text', text: 'Done.' }] },
    ])
  })

  it('records them when the response is stopped', async () => {
    const env = setup(
      [agent(call('t1', 'write_page', { text: 'A' })), agent('Never.')],
      {},
      {
        onMessage(message) {
          if (message.type !== 'tool_call') return
          env.session.cancel(env.peer)
          queueMicrotask(() =>
            env.session.resolveToolResult(message.callId, {
              result: { success: true },
              pageChanges: edit('p1'),
            }),
          )
          return true
        },
      },
    )
    await env.prompt('Change the page.')

    expect(
      rows(env.stored())
        .slice(2)
        .map((row) => row.blocks[0]),
    ).toEqual([
      expect.objectContaining({ type: 'tool_result' }),
      expect.objectContaining({
        type: 'note',
        text: expect.stringContaining('While you were working'),
      }),
      STOPPED,
    ])
  })

  it('records them with a tool that a prompt runs', async () => {
    const env = setup(
      [agent('Found it.')],
      {},
      {
        onMessage(message) {
          if (message.type !== 'tool_call') return
          queueMicrotask(() =>
            env.session.resolveToolResult(message.callId, {
              result: { matches: [] },
              pageChanges: edit('p1'),
            }),
          )
          return true
        },
      },
    )
    await env.prompt('Search.', {
      autoExecuteTools: [{ toolName: 'search_text', params: { query: 'a' } }],
    })

    expect(rows(env.stored()).map((row) => row.blocks[0]?.type)).toEqual([
      'text',
      'tool_use',
      'tool_result',
      'note',
      'text',
    ])
  })

  it('drops a report that came with no call', async () => {
    const env = setup([agent('First.'), agent('Second.')])
    await env.prompt('One.')
    env.session.resolveToolResult('nothing', {
      result: {},
      pageChanges: edit('p1'),
    })
    await env.prompt('Two.')
    expect(
      rows(env.stored()).some((row) =>
        row.blocks.some((block) => block.type === 'note'),
      ),
    ).toBe(false)
  })
})
