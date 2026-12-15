import { describe, expect, it } from 'vitest'
import { missingAgentPackages } from './packages'

/** A resolver that finds only the given packages. */
function only(...installed: string[]) {
  return (id: string) =>
    Promise.resolve(installed.includes(id) ? `/node_modules/${id}` : undefined)
}

describe('missingAgentPackages', () => {
  it('names nothing when everything is installed', async () => {
    expect(
      await missingAgentPackages(
        'anthropic',
        only('turndown', 'mammoth', 'zod', '@anthropic-ai/sdk'),
      ),
    ).toEqual([])
  })

  it("names what isn't installed, the provider's SDK included", async () => {
    expect(await missingAgentPackages('openai', only('mammoth'))).toEqual([
      'turndown',
      'zod',
      'openai',
    ])
  })

  it("asks only for the configured provider's SDK", async () => {
    expect(
      await missingAgentPackages(
        'anthropic',
        only('turndown', 'mammoth', 'zod'),
      ),
    ).toEqual(['@anthropic-ai/sdk'])
  })

  it('resolves them from the module, as Nitro and Vite will', async () => {
    // All of them are dev dependencies of this repository.
    expect(await missingAgentPackages('anthropic')).toEqual([])
  })
})
