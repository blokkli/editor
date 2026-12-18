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
  activatedLazyTools: ['search_text'],
}

describe('the stored state', () => {
  it('comes back as it was packed', () => {
    const packed = packState(state, 's3cr3t')
    expect(Object.keys(packed).sort()).toEqual(['hash', 'state'])
    expect(unpackState(packed, 's3cr3t')).toEqual({ version: 1, ...state })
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

  it('is refused with another secret', () => {
    expect(unpackState(packState(state, 's3cr3t'), 'other')).toBeNull()
  })

  it('is refused without a secret, even if it was packed without one', () => {
    // The secret is '' when none is configured: such a signature is one
    // that anyone can compute.
    expect(unpackState(packState(state, ''), '')).toBeNull()
  })

  it('is refused when any of it changed', () => {
    const packed = packState(state, 's3cr3t')
    // Another state, validly packed, with the first one's signature.
    const other = packState({ ...state, activatedLazyTools: [] }, 's3cr3t')
    expect(unpackState({ ...packed, state: other.state }, 's3cr3t')).toBeNull()
    expect(unpackState({ ...packed, hash: other.hash }, 's3cr3t')).toBeNull()
    expect(unpackState({ ...packed, hash: 'not hex' }, 's3cr3t')).toBeNull()
    expect(unpackState({ ...packed, hash: '' }, 's3cr3t')).toBeNull()
  })

  it('is refused when it is signed but not a state of this version', () => {
    const secret = 's3cr3t'
    // What another version of the server could have signed.
    const signed = (packed: string) => ({
      state: packed,
      hash: createHmac('sha256', secret).update(packed).digest('hex'),
    })
    const packed = (value: unknown) =>
      signed(deflateRawSync(JSON.stringify(value)).toString('base64'))

    // The helpers pack as the server does.
    expect(unpackState(packed({ version: 1, ...state }), secret)).toEqual({
      version: 1,
      ...state,
    })

    expect(unpackState(signed('bm90IGRlZmxhdGVk'), secret)).toBeNull()
    expect(
      unpackState(
        signed(deflateRawSync('not json').toString('base64')),
        secret,
      ),
    ).toBeNull()
    expect(
      unpackState(packed({ messages: [], activatedLazyTools: [] }), secret),
    ).toBeNull()
    expect(unpackState(packed({ version: 2, ...state }), secret)).toBeNull()
    expect(
      unpackState(
        packed({
          version: 1,
          ...state,
          entries: [{ id: 'e1', kind: 'note', blocks: [] }],
        }),
        secret,
      ),
    ).toBeNull()
  })
})
