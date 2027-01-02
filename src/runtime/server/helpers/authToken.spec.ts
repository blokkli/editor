import { describe, it, expect } from 'vitest'
import { createHmac } from 'node:crypto'
import { createAuthToken, validateAuthToken } from './authToken'

describe('validateAuthToken', () => {
  const SECRET = 's3cr3t'
  const now = () => Math.floor(Date.now() / 1000)

  function makeToken(
    timestamp: number,
    { secret = SECRET, nonce = 'n0nce', purpose = 'agent' } = {},
  ): string {
    const payload = `${timestamp}:${nonce}:${purpose}`
    const hmac = createHmac('sha256', secret).update(payload).digest('hex')
    return `${payload}:${hmac}`
  }

  it('accepts a fresh, correctly signed token for its purpose', () => {
    expect(validateAuthToken(makeToken(now()), SECRET, 'agent')).toBe(true)
  })

  it('rejects a token for another purpose', () => {
    const token = makeToken(now(), { purpose: 'composition' })
    expect(validateAuthToken(token, SECRET, 'agent')).toBe(false)
    expect(validateAuthToken(token, SECRET, 'composition')).toBe(true)
  })

  it('rejects a token whose purpose was changed', () => {
    const [timestamp, nonce, , hmac] = makeToken(now(), {
      purpose: 'composition',
    }).split(':')
    expect(
      validateAuthToken(`${timestamp}:${nonce}:agent:${hmac}`, SECRET, 'agent'),
    ).toBe(false)
  })

  it('rejects a token whose nonce was changed', () => {
    const [timestamp, , purpose, hmac] = makeToken(now()).split(':')
    expect(
      validateAuthToken(
        `${timestamp}:other:${purpose}:${hmac}`,
        SECRET,
        'agent',
      ),
    ).toBe(false)
  })

  it('rejects an expired token', () => {
    expect(validateAuthToken(makeToken(now() - 301), SECRET, 'agent')).toBe(
      false,
    )
  })

  it('rejects a token signed with a different secret', () => {
    const token = makeToken(now(), { secret: 'other' })
    expect(validateAuthToken(token, SECRET, 'agent')).toBe(false)
  })

  it('rejects the formats without a purpose', () => {
    const timestamp = now()
    const withNonce = `${timestamp}:n0nce`
    const hmac = createHmac('sha256', SECRET).update(withNonce).digest('hex')
    expect(validateAuthToken(`${withNonce}:${hmac}`, SECRET, 'agent')).toBe(
      false,
    )
    const bare = createHmac('sha256', SECRET)
      .update(String(timestamp))
      .digest('hex')
    expect(validateAuthToken(`${timestamp}:${bare}`, SECRET, 'agent')).toBe(
      false,
    )
  })

  it('rejects an empty secret, an empty purpose, or a malformed token', () => {
    const token = makeToken(now())
    expect(validateAuthToken(token, '', 'agent')).toBe(false)
    expect(validateAuthToken(token, SECRET, '')).toBe(false)
    expect(validateAuthToken('', SECRET, 'agent')).toBe(false)
    expect(validateAuthToken(undefined, SECRET, 'agent')).toBe(false)
    expect(validateAuthToken('no-colon', SECRET, 'agent')).toBe(false)
    expect(validateAuthToken('x:n0nce:agent:abcd', SECRET, 'agent')).toBe(false)
  })
})

describe('createAuthToken', () => {
  it('makes a token that validates, for its purpose only', () => {
    const token = createAuthToken('s3cr3t', 'composition')
    expect(validateAuthToken(token, 's3cr3t', 'composition')).toBe(true)
    expect(validateAuthToken(token, 's3cr3t', 'agent')).toBe(false)
    expect(validateAuthToken(token, 'other', 'composition')).toBe(false)
  })

  it('makes a new one each time', () => {
    expect(createAuthToken('s3cr3t', 'composition')).not.toBe(
      createAuthToken('s3cr3t', 'composition'),
    )
  })
})
