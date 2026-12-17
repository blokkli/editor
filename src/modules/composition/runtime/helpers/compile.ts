import type { BlokkliAdapter } from '#blokkli/editor/adapter'
import {
  COMPOSITION_COMPILE_ROUTE,
  type CompositionCompileResponse,
} from '../shared/format'

/** The route takes a token for five minutes: a new one after four. */
const TOKEN_LIFETIME = 4 * 60 * 1000

let cachedToken: { value: string; at: number } | null = null

async function getToken(
  adapter: BlokkliAdapter<any>,
  fresh: boolean,
): Promise<string | null> {
  if (!fresh && cachedToken && Date.now() - cachedToken.at < TOKEN_LIFETIME) {
    return cachedToken.value
  }
  const value = (await adapter.getAuthToken?.('composition')) ?? null
  cachedToken = value ? { value, at: Date.now() } : null
  return value
}

/**
 * Whether the user gets a token for compositions. None where they may not
 * write compositions, or where the site has no secret for tokens.
 */
export async function hasCompileToken(
  adapter: BlokkliAdapter<any>,
): Promise<boolean> {
  return !!(await getToken(adapter, false))
}

function isUnauthorized(error: unknown): boolean {
  const e = error as { statusCode?: number; response?: { status?: number } }
  return e?.statusCode === 401 || e?.response?.status === 401
}

/**
 * Compiles, checks and signs a source on Nuxt's server, with a token for
 * compositions: the agent's tools and "Compile again" both. Null when the user
 * gets no token (they may not write compositions). Throws when the route
 * can't be reached or has no key.
 */
export async function compileSource(
  adapter: BlokkliAdapter<any>,
  source: string,
): Promise<CompositionCompileResponse | null> {
  const post = (authToken: string) =>
    $fetch<CompositionCompileResponse>(COMPOSITION_COMPILE_ROUTE, {
      method: 'POST',
      body: { authToken, source },
    })

  const token = await getToken(adapter, false)
  if (!token) return null
  try {
    return await post(token)
  } catch (error) {
    // The token expired early, or the secret changed: once more with a new one.
    if (!isUnauthorized(error)) throw error
    const fresh = await getToken(adapter, true)
    if (!fresh) return null
    return post(fresh)
  }
}
