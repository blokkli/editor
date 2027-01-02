import { tryResolveModule } from '@nuxt/kit'
import type { AgentProvider } from './types'

/** The SDK each provider's server code imports. */
const PROVIDER_PACKAGES: Record<AgentProvider, string> = {
  anthropic: '@anthropic-ai/sdk',
  openai: 'openai',
}

/**
 * The agent's optional peer dependencies that aren't installed: `turndown`
 * (the web fetch, pasted and dropped content), `mammoth` (dropped Word files),
 * `zod` (the tools' schemas, the project's tools too, so one copy) and the
 * configured provider's SDK. Resolved from this module, where Nitro
 * and Vite resolve its imports: without one, the server's bundle fails, and
 * every route answers 500.
 */
export async function missingAgentPackages(
  provider: AgentProvider,
  resolve: (id: string) => Promise<string | undefined> = (id) =>
    tryResolveModule(id, new URL(import.meta.url)),
): Promise<string[]> {
  const packages = ['turndown', 'mammoth', 'zod', PROVIDER_PACKAGES[provider]]
  const resolved = await Promise.all(packages.map((id) => resolve(id)))
  return packages.filter((_, i) => !resolved[i])
}
