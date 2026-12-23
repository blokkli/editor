import { describe, expect, it } from 'vitest'
import { protocolsFor, tokenIn } from './connection'

describe('the token in the protocols of the WebSocket', () => {
  // The last ones need the characters in which base64url differs.
  it.each(['1766480000:abc:agent:0f3c', 'ü:é:agent:1', '>>>???', '~~~'])(
    'arrives as it was: %s',
    (token) => {
      const protocols = protocolsFor(token)
      // What a protocol's name can have (RFC 6455: a token of HTTP).
      for (const protocol of protocols) {
        expect(protocol).toMatch(/^[\w!#$%&'*+.^`|~-]+$/)
      }
      expect(tokenIn(protocols.join(', '))).toBe(token)
      expect(tokenIn(protocols.join(','))).toBe(token)
    },
  )

  it.each([
    null,
    undefined,
    '',
    'blokkli-agent',
    'blokkli-agent, ',
    'blokkli-agent, not*base64',
    'vite-hmr, dG9rZW4',
  ])('is null without one: %s', (header) => {
    expect(tokenIn(header)).toBeNull()
  })
})
