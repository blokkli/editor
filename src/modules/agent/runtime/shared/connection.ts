/**
 * How a client says who it is when it opens the agent's WebSocket. A browser
 * can't give the request a header of its own, but it can name protocols: the
 * agent's, which the server answers with, and beside it the token. It isn't
 * in the URL, which servers log.
 */
const AGENT_PROTOCOL = 'blokkli-agent'

/**
 * The header with which the editor asks whether the server takes a token,
 * after a connection that didn't open. It has what the protocols have.
 */
export const TOKEN_HEADER = 'x-blokkli-agent'

/**
 * The protocols to open the WebSocket with. The token is encoded (base64url):
 * a protocol's name can't have the colons that are in it.
 */
export function protocolsFor(token: string): string[] {
  const bytes = new TextEncoder().encode(token)
  const encoded = btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
  return [AGENT_PROTOCOL, encoded]
}

/**
 * The token in the header `Sec-WebSocket-Protocol` or {@link TOKEN_HEADER},
 * or null when the header has none.
 */
export function tokenIn(header: string | null | undefined): string | null {
  const [protocol, encoded] = (header ?? '').split(',').map((v) => v.trim())
  if (protocol !== AGENT_PROTOCOL || !encoded) return null
  try {
    const binary = atob(encoded.replaceAll('-', '+').replaceAll('_', '/'))
    return new TextDecoder().decode(
      Uint8Array.from(binary, (char) => char.charCodeAt(0)),
    )
  } catch {
    return null
  }
}
