import { describe, it, expect } from 'vitest'
import type {
  ConversationStateSnapshot,
  GenericMessage,
} from '../../shared/types'
import { computeStateHash, verifyStateHash } from './security'

// ============================================================================
// computeStateHash / verifyStateHash
// ============================================================================

describe('verifyStateHash', () => {
  function snapshot(secret: string): ConversationStateSnapshot {
    const messages: GenericMessage[] = [{ role: 'user', content: 'hi' }]
    const activatedLazyTools: string[] = ['some_tool']
    return {
      messages,
      activatedLazyTools,
      hash: computeStateHash(messages, activatedLazyTools, secret),
    }
  }

  it('verifies a snapshot hashed with the same non-empty secret', () => {
    expect(verifyStateHash(snapshot('s3cr3t'), 's3cr3t')).toBe(true)
  })

  it('rejects a snapshot hashed with a different secret', () => {
    expect(verifyStateHash(snapshot('s3cr3t'), 'other')).toBe(false)
  })

  it('rejects when the secret is empty even if hashes match', () => {
    // authSecret defaults to '' when unconfigured. The token path guards this,
    // but the state-hash path must too — otherwise forged state verifies.
    expect(verifyStateHash(snapshot(''), '')).toBe(false)
  })
})
