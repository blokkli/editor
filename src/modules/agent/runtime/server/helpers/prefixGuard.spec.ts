import { describe, it, expect } from 'vitest'
import { PrefixGuard, type GuardedRequest } from './prefixGuard'
import type { GenericMessage } from '../../shared/types'

const tool = (name: string, description = `What ${name} does`) => ({
  name,
  description,
  input_schema: { type: 'object', properties: {} },
})

function request(overrides: Partial<GuardedRequest> = {}): GuardedRequest {
  return {
    model: 'model-a',
    systemPrompt: [
      { text: '## Role\n\nYou edit pages.', cacheHint: '1h' },
      { text: '## Additional Tools\n\n- search' },
    ],
    tools: [tool('add'), tool('read')],
    messages: [{ role: 'user', content: 'Hello' }],
    ...overrides,
  }
}

const read: GenericMessage[] = [
  { role: 'user', content: 'Hello' },
  {
    role: 'assistant',
    content: [
      { type: 'text', text: 'Reading.' },
      { type: 'tool_use', id: 'a', name: 'read', input: {} },
    ],
  },
  {
    role: 'user',
    content: [{ type: 'tool_result', tool_use_id: 'a', content: '{"n":1}' }],
  },
]

describe('PrefixGuard', () => {
  it('has nothing to compare the first request to', () => {
    const guard = new PrefixGuard()
    expect(guard.check(request())).toEqual({
      unchanged: true,
      baseline: 'new',
      changes: [],
    })
  })

  it('accepts a request that begins with the one before', () => {
    const guard = new PrefixGuard()
    guard.check(request())
    expect(guard.check(request({ messages: read }))).toEqual({
      unchanged: true,
      changes: [],
    })
  })

  it('accepts the same request again', () => {
    const guard = new PrefixGuard()
    guard.check(request({ messages: read }))
    expect(guard.check(request({ messages: read })).unchanged).toBe(true)
  })

  it('treats a string and a single text block as the same content', () => {
    const guard = new PrefixGuard()
    guard.check(request())
    const verdict = guard.check(
      request({
        messages: [
          { role: 'user', content: [{ type: 'text', text: 'Hello' }] },
          { role: 'assistant', content: 'Hi' },
          { role: 'user', content: 'More' },
        ],
      }),
    )
    expect(verdict.unchanged).toBe(true)
  })

  it('accepts blocks added to the last user message', () => {
    const guard = new PrefixGuard()
    guard.check(request({ messages: read }))
    const extended = [
      ...read.slice(0, 2),
      {
        role: 'user' as const,
        content: [
          {
            type: 'tool_result' as const,
            tool_use_id: 'a',
            content: '{"n":1}',
          },
          { type: 'text' as const, text: 'And now?' },
        ],
      },
    ]
    expect(guard.check(request({ messages: extended })).unchanged).toBe(true)
  })

  it('reports blocks added to an earlier message', () => {
    const guard = new PrefixGuard()
    guard.check(request({ messages: read }))
    const verdict = guard.check(
      request({
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Hello' },
              { type: 'text', text: 'A note' },
            ],
          },
          ...read.slice(1),
        ],
      }),
    )
    expect(verdict).toEqual({
      unchanged: false,
      changes: [
        { part: 'messages', detail: 'message 0 (user) has a block more' },
      ],
    })
  })

  it('reports a rewritten tool result, and only the first change', () => {
    const guard = new PrefixGuard()
    guard.check(request({ messages: read }))
    const verdict = guard.check(
      request({
        messages: [
          read[0]!,
          {
            role: 'assistant',
            content: [
              { type: 'text', text: 'Reading.' },
              {
                type: 'tool_use',
                id: 'a',
                name: 'read',
                input: { _pruned: true },
              },
            ],
          },
          {
            role: 'user',
            content: [
              {
                type: 'tool_result',
                tool_use_id: 'a',
                content: '{"stale":true}',
              },
            ],
          },
          { role: 'assistant', content: 'Done.' },
          { role: 'user', content: 'Thanks' },
        ],
      }),
    )
    expect(verdict).toEqual({
      unchanged: false,
      changes: [
        {
          part: 'messages',
          detail: 'message 1 (assistant), block 1 (tool_use) differs',
        },
      ],
    })
  })

  it('reports a message that is gone', () => {
    const guard = new PrefixGuard()
    guard.check(request({ messages: read }))
    const verdict = guard.check(request({ messages: read.slice(0, 1) }))
    expect(verdict.changes).toEqual([
      { part: 'messages', detail: 'message 1 (assistant) is gone' },
    ])
  })

  // Where the cache's breakpoints are is no part of what the model reads.
  it("doesn't count a breakpoint that moved", () => {
    const guard = new PrefixGuard()
    guard.check(request())
    const verdict = guard.check(
      request({
        systemPrompt: [
          { text: '## Role\n\nYou edit pages.' },
          { text: '## Additional Tools\n\n- search', cacheHint: '1h' },
        ],
      }),
    )
    expect(verdict).toEqual({ unchanged: true, changes: [] })
  })

  it('reports a changed system prompt by its first changed section', () => {
    const guard = new PrefixGuard()
    guard.check(request())
    const verdict = guard.check(
      request({
        systemPrompt: [
          { text: '## Role\n\nYou edit pages.', cacheHint: '1h' },
          { text: '## Additional Tools\n\n- nothing' },
          { text: '## PLAN MODE ENABLED\n\nStep 1' },
        ],
      }),
    )
    expect(verdict).toEqual({
      unchanged: false,
      changes: [
        { part: 'system', detail: 'block 1 ("## Additional Tools") differs' },
      ],
    })
  })

  it('reports a system prompt that got longer or shorter', () => {
    const guard = new PrefixGuard()
    guard.check(request())
    const longer = guard.check(
      request({
        systemPrompt: [
          ...request().systemPrompt,
          { text: '## PLAN MODE ENABLED\n\nStep 1' },
        ],
      }),
    )
    expect(longer.changes).toEqual([
      { part: 'system', detail: 'block 2 ("## PLAN MODE ENABLED") is new' },
    ])
    const shorter = guard.check(request())
    expect(shorter.changes).toEqual([
      { part: 'system', detail: 'block 2 ("## PLAN MODE ENABLED") is gone' },
    ])
  })

  it('ignores where the cache hints are', () => {
    const guard = new PrefixGuard()
    guard.check(request())
    const verdict = guard.check(
      request({
        systemPrompt: request().systemPrompt.map((b) => ({ text: b.text })),
      }),
    )
    expect(verdict.unchanged).toBe(true)
  })

  it('reports added, removed and changed tools', () => {
    const guard = new PrefixGuard()
    guard.check(request())
    const verdict = guard.check(
      request({
        tools: [tool('add', 'Another description'), tool('search')],
      }),
    )
    expect(verdict.changes).toEqual([
      {
        part: 'tools',
        detail: 'added: search; removed: read; changed: add',
      },
    ])
  })

  it('reports tools in another order', () => {
    const guard = new PrefixGuard()
    guard.check(request())
    const verdict = guard.check(request({ tools: [tool('read'), tool('add')] }))
    expect(verdict.changes).toEqual([
      { part: 'tools', detail: 'the order changed' },
    ])
  })

  it('reports another model', () => {
    const guard = new PrefixGuard()
    guard.check(request())
    const verdict = guard.check(request({ model: 'model-b' }))
    expect(verdict.changes).toEqual([
      { part: 'model', detail: 'model-a became model-b' },
    ])
  })

  it('reports every part that changed', () => {
    const guard = new PrefixGuard()
    guard.check(request({ messages: read }))
    const verdict = guard.check(
      request({
        systemPrompt: [{ text: 'Other' }],
        tools: [tool('add')],
        messages: [{ role: 'user', content: 'Other' }],
      }),
    )
    expect(verdict.changes.map((c) => c.part)).toEqual([
      'system',
      'tools',
      'messages',
    ])
  })

  it('compares each request with the one right before it', () => {
    const guard = new PrefixGuard()
    guard.check(request())
    guard.check(request({ tools: [tool('add')] }))
    expect(guard.check(request({ tools: [tool('add')] })).unchanged).toBe(true)
  })

  it('compares nothing after a reset', () => {
    const guard = new PrefixGuard()
    guard.check(request({ messages: read }))
    guard.reset('restored')
    const verdict = guard.check(
      request({
        model: 'model-b',
        systemPrompt: [{ text: 'Other' }],
        tools: [],
        messages: [{ role: 'user', content: 'Other' }],
      }),
    )
    expect(verdict).toEqual({
      unchanged: true,
      baseline: 'restored',
      changes: [],
    })
  })

  it('says when a restored conversation goes on with another head', () => {
    const guard = new PrefixGuard()
    guard.check(request({ messages: read }))
    guard.reset('restored')
    guard.rebuilt()
    expect(guard.check(request({ messages: read }))).toEqual({
      unchanged: true,
      baseline: 'rebuilt',
      changes: [],
    })
    // The request after it is compared again.
    expect(guard.check(request({ messages: read }))).toEqual({
      unchanged: true,
      changes: [],
    })
  })

  it('reports another head of a conversation that was not restored', () => {
    const fresh = new PrefixGuard()
    fresh.rebuilt()
    expect(fresh.check(request({ messages: read })).baseline).toBe('new')

    const running = new PrefixGuard()
    running.check(request({ messages: read }))
    running.rebuilt()
    expect(
      running.check(request({ model: 'model-b', messages: read })),
    ).toEqual({
      unchanged: false,
      changes: [{ part: 'model', detail: 'model-a became model-b' }],
    })
  })

  describe('reasoning that is left out from now on', () => {
    const thought = (signature: string) => ({
      type: 'reasoning' as const,
      provider: 'anthropic',
      block: { type: 'thinking', thinking: '', signature },
    })
    const reasoned: GenericMessage[] = [
      { role: 'user', content: 'Hello' },
      {
        role: 'assistant',
        content: [thought('s1'), { type: 'text', text: 'Hello.' }],
      },
      { role: 'user', content: 'Go on' },
    ]
    const without: GenericMessage[] = [
      { role: 'user', content: 'Hello' },
      { role: 'assistant', content: [{ type: 'text', text: 'Hello.' }] },
      { role: 'user', content: 'Go on' },
    ]

    it('is a change of the earlier messages', () => {
      const guard = new PrefixGuard()
      guard.check(request({ messages: reasoned }))
      expect(guard.check(request({ messages: without }))).toEqual({
        unchanged: false,
        changes: [
          {
            part: 'messages',
            detail: 'message 1 (assistant), block 0 (reasoning) differs',
          },
        ],
      })
    })

    it('is none when the guard was told, and everything else has to stay', () => {
      const guard = new PrefixGuard()
      guard.check(request({ messages: reasoned }))
      guard.stripped()
      expect(guard.check(request({ messages: without }))).toEqual({
        unchanged: true,
        baseline: 'stripped',
        changes: [],
      })

      guard.check(request({ messages: reasoned }))
      guard.stripped()
      const other: GenericMessage[] = [
        without[0]!,
        { role: 'assistant', content: [{ type: 'text', text: 'Hi.' }] },
        without[2]!,
      ]
      expect(guard.check(request({ messages: other }))).toEqual({
        unchanged: false,
        baseline: 'stripped',
        changes: [
          {
            part: 'messages',
            detail: 'message 1 (assistant), block 0 (text) differs',
          },
        ],
      })
    })

    it('keeps the reason a request already has nothing before it', () => {
      const guard = new PrefixGuard()
      guard.stripped()
      expect(guard.check(request({ messages: without })).baseline).toBe('new')

      guard.truncated(1)
      guard.stripped()
      expect(guard.check(request({ messages: without })).baseline).toBe(
        'truncated',
      )
    })
  })

  it('compares a request without making it the one before the next', () => {
    const guard = new PrefixGuard()
    guard.check(request({ messages: read }))
    // The request for a summary: the conversation, and the request at its
    // end. It isn't recorded, so the next request doesn't have it.
    const asked: GenericMessage[] = [
      ...read.slice(0, 2),
      {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: 'a', content: '{"n":1}' },
          { type: 'text', text: '[Write a summary.]' },
        ],
      },
    ]
    expect(guard.compare(request({ messages: asked }))).toEqual({
      unchanged: true,
      changes: [],
    })
    expect(
      guard.check(
        request({ messages: [...read, { role: 'assistant', content: 'Ok' }] }),
      ),
    ).toEqual({ unchanged: true, changes: [] })
  })

  it('reports what a compared request changed', () => {
    const guard = new PrefixGuard()
    guard.check(request({ messages: read }))
    expect(guard.compare(request({ messages: read.slice(1) })).changes).toEqual(
      [{ part: 'messages', detail: "message 0 (user) is now the assistant's" }],
    )
  })

  it('compares no message after a cut, but everything before them', () => {
    const guard = new PrefixGuard()
    guard.check(request({ messages: read }))
    guard.cut()
    expect(
      guard.check(
        request({ messages: [{ role: 'user', content: 'The summary.' }] }),
      ),
    ).toEqual({ unchanged: true, baseline: 'cut', changes: [] })

    // The system prompt and the tools are still the conversation's.
    guard.cut()
    expect(
      guard.check(
        request({
          tools: [tool('read')],
          messages: [{ role: 'user', content: 'Another summary.' }],
        }),
      ),
    ).toEqual({
      unchanged: false,
      baseline: 'cut',
      changes: [{ part: 'tools', detail: 'removed: add' }],
    })
  })

  it('compares only the kept messages after a truncation', () => {
    const guard = new PrefixGuard()
    guard.check(request({ messages: read }))
    guard.truncated(2)
    const verdict = guard.check(
      request({
        messages: [
          ...read.slice(0, 2),
          { role: 'user', content: 'Something else' },
        ],
      }),
    )
    expect(verdict).toEqual({
      unchanged: true,
      baseline: 'truncated',
      changes: [],
    })
  })

  it('still reports a change of what a truncation kept', () => {
    const guard = new PrefixGuard()
    guard.check(request({ messages: read }))
    guard.truncated(2)
    const verdict = guard.check(
      request({
        tools: [tool('add')],
        messages: [
          { role: 'user', content: 'Hello!' },
          read[1]!,
          { role: 'user', content: 'Something else' },
        ],
      }),
    )
    expect(verdict).toEqual({
      unchanged: false,
      baseline: 'truncated',
      changes: [
        { part: 'tools', detail: 'removed: read' },
        {
          part: 'messages',
          detail: 'message 0 (user), block 0 (text) differs',
        },
      ],
    })
  })

  it('keeps a truncation that cut to before the last request', () => {
    const guard = new PrefixGuard()
    guard.check(request())
    // The turn went on (a response, a tool result) and was then cut back to
    // its second message: the last request only had the first.
    guard.truncated(2)
    const verdict = guard.check(
      request({
        messages: [
          { role: 'user', content: 'Hello' },
          { role: 'assistant', content: 'Hi' },
          { role: 'user', content: 'Again' },
        ],
      }),
    )
    expect(verdict.unchanged).toBe(true)
  })
})
