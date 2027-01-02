import { createHmac } from 'node:crypto'
import { deflateRawSync } from 'node:zlib'
import { describe, it, expect } from 'vitest'
import { packState, unpackState } from './storedState'
import type { StoredState } from './storedState'

const state: Omit<StoredState, 'version'> = {
  entries: [
    {
      id: 'e1',
      kind: 'prompt',
      blocks: [{ type: 'text', text: 'Read the "page".' }],
    },
    {
      id: 'e2',
      kind: 'response',
      blocks: [{ type: 'tool_use', id: 't1', name: 'read_page', input: {} }],
    },
    {
      id: 'e3',
      kind: 'results',
      blocks: [
        { type: 'tool_result', tool_use_id: 't1', content: '{"text":"Old"}' },
      ],
    },
    {
      id: 'e4',
      kind: 'prompt',
      harness: true,
      blocks: [{ type: 'text', text: '[Continue with the plan.]' }],
    },
  ],
  lastId: 4,
  turnsBefore: 0,
  reasoningFrom: 0,
  refusedBefore: 0,
  headHash: 'a'.repeat(64),
}

describe('the stored state', () => {
  it('comes back as it was packed', () => {
    const packed = packState(state, 's3cr3t')
    expect(Object.keys(packed).sort()).toEqual(['hash', 'state'])
    expect(unpackState(packed, 's3cr3t')).toEqual({ version: 1, ...state })
  })

  it('keeps the plan that an entry recorded', () => {
    const plan = {
      title: 'Two changes',
      steps: [
        {
          label: 'First',
          description: 'Write the first.',
          status: 'in_progress' as const,
        },
      ],
      stepHasWork: true,
    }
    const withPlan = {
      ...state,
      entries: [
        ...state.entries,
        { id: 'e5', kind: 'results' as const, blocks: [], plan },
        { id: 'e6', kind: 'results' as const, blocks: [], plan: null },
      ],
    }
    expect(unpackState(packState(withPlan, 's3cr3t'), 's3cr3t')).toEqual({
      version: 1,
      ...withPlan,
    })
  })

  it('keeps the handle of a refused call, and the call a retry made', () => {
    const withRefusal = {
      ...state,
      refusedBefore: 1,
      entries: [
        ...state.entries,
        {
          id: 'e5',
          kind: 'results' as const,
          blocks: [
            {
              type: 'tool_result' as const,
              tool_use_id: 't1',
              content: '{"error":"No."}',
              is_error: true,
              refused: { handle: 'r2' },
            },
            {
              type: 'tool_result' as const,
              tool_use_id: 't2',
              content: '{"error":"Still no."}',
              is_error: true,
              refused: {
                handle: 'r3',
                call: { name: 'write_page', input: { text: 'Five' } },
              },
            },
          ],
        },
      ],
    }
    expect(unpackState(packState(withRefusal, 's3cr3t'), 's3cr3t')).toEqual({
      version: 1,
      ...withRefusal,
    })
  })

  it('keeps the reasoning of a response, and from where it is sent', () => {
    const withReasoning = {
      ...state,
      reasoningFrom: 3,
      entries: [
        ...state.entries,
        {
          id: 'e5',
          kind: 'response' as const,
          blocks: [
            {
              type: 'reasoning' as const,
              provider: 'anthropic',
              block: { type: 'thinking', thinking: '', signature: 'c2ln' },
            },
            { type: 'text' as const, text: 'Done.' },
          ],
        },
      ],
    }
    expect(unpackState(packState(withReasoning, 's3cr3t'), 's3cr3t')).toEqual({
      version: 1,
      ...withReasoning,
    })
  })

  it('has no hash of a head before the first request', () => {
    const fresh = {
      entries: [],
      lastId: 0,
      turnsBefore: 0,
      reasoningFrom: 0,
      refusedBefore: 0,
      headHash: null,
    }
    expect(unpackState(packState(fresh, 's3cr3t'), 's3cr3t')).toEqual({
      version: 1,
      ...fresh,
    })
  })

  it('is one string without anything to escape', () => {
    const { state: packed, hash } = packState(state, 's3cr3t')
    expect(packed).toMatch(/^[A-Z0-9+/]+=*$/i)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(JSON.stringify(packed)).toBe(`"${packed}"`)
  })

  it('is smaller than its JSON', () => {
    const long = {
      ...state,
      entries: Array.from({ length: 200 }, (_, i) => ({
        ...state.entries[2]!,
        id: `e${i}`,
      })),
    }
    const packed = packState(long, 's3cr3t')
    expect(packed.state.length).toBeLessThan(JSON.stringify(long).length / 10)
  })

  describe('that is refused', () => {
    const secret = 's3cr3t'
    // What another version of the server could have signed.
    const signed = (packed: string) => ({
      state: packed,
      hash: createHmac('sha256', secret).update(packed).digest('hex'),
    })
    const packed = (value: unknown) =>
      signed(deflateRawSync(JSON.stringify(value)).toString('base64'))

    it('says that the signature does not fit, with another secret', () => {
      expect(unpackState(packState(state, secret), 'other')).toBe('signature')
    })

    it('says so without a secret, even if it was packed without one', () => {
      // The secret is '' when none is configured: such a signature is one
      // that anyone can compute.
      expect(unpackState(packState(state, ''), '')).toBe('signature')
    })

    it('says so when any of it changed', () => {
      const first = packState(state, secret)
      // Another state, validly packed, with the first one's signature.
      const other = packState({ ...state, lastId: 5 }, secret)
      const changed = [
        { ...first, state: other.state },
        { ...first, hash: other.hash },
        { ...first, hash: 'not hex' },
        { ...first, hash: '' },
      ]
      expect(changed.map((snapshot) => unpackState(snapshot, secret))).toEqual([
        'signature',
        'signature',
        'signature',
        'signature',
      ])
    })

    it('says so before anything of the string is read', () => {
      // Not a state at all, and not signed by this server.
      expect(
        unpackState(
          { state: 'bm90IGRlZmxhdGVk', hash: 'a'.repeat(64) },
          secret,
        ),
      ).toBe('signature')
    })

    it('reads what the helpers of this spec pack', () => {
      expect(unpackState(packed({ version: 1, ...state }), secret)).toEqual({
        version: 1,
        ...state,
      })
    })

    it('says that a newer server stored it', () => {
      expect(unpackState(packed({ version: 2, ...state }), secret)).toBe(
        'newer',
      )
      // Whatever else it has by then.
      expect(unpackState(packed({ version: 7, log: [] }), secret)).toBe('newer')
    })

    it('says that it can not be read, when it is no state', () => {
      expect(unpackState(signed('bm90IGRlZmxhdGVk'), secret)).toBe('unreadable')
      expect(
        unpackState(
          signed(deflateRawSync('not json').toString('base64')),
          secret,
        ),
      ).toBe('unreadable')
      expect(unpackState(packed(null), secret)).toBe('unreadable')
      expect(unpackState(packed('a state'), secret)).toBe('unreadable')
      // Without a version, or with one that is no number.
      expect(
        unpackState(packed({ messages: [], activatedLazyTools: [] }), secret),
      ).toBe('unreadable')
      expect(unpackState(packed({ ...state, version: '2' }), secret)).toBe(
        'unreadable',
      )
    })

    it('says so of an older version', () => {
      expect(unpackState(packed({ version: 0, ...state }), secret)).toBe(
        'unreadable',
      )
    })

    it('says so of this version in another form', () => {
      // What was stored before the head's hash was.
      const { headHash: _, ...before } = state
      // And before the place from which reasoning is sent was.
      const { reasoningFrom: __, ...earlier } = state
      // And before the refused calls were counted.
      const { refusedBefore: ___, ...older } = state
      const forms = [
        before,
        earlier,
        older,
        { ...state, entries: [{ id: 'e1', kind: 'note', blocks: [] }] },
      ]
      expect(
        forms.map((form) =>
          unpackState(packed({ version: 1, ...form }), secret),
        ),
      ).toEqual(['unreadable', 'unreadable', 'unreadable', 'unreadable'])
    })
  })
})
