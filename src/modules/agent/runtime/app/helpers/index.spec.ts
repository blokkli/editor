import { describe, expect, it } from 'vitest'
import type { McpToolDefinition } from '#blokkli/agent/app/types'
import type { BlokkliAdapter } from '#blokkli/editor/adapter'
import type { BlokkliApp } from '#blokkli/editor/types/app'
import { getToolInfoForServer } from './index'

/**
 * The tools that the editor names to the server become the tools of the
 * conversation's head, which every conversation of a site shares in the
 * cache. So the list depends on what the site has, never on who the user is:
 * a tool that only some users may use is named for all of them, and refuses
 * when it's called.
 */
describe('getToolInfoForServer', () => {
  const tool = (name: string, more: Partial<McpToolDefinition> = {}) =>
    ({ name, ...more }) as McpToolDefinition

  /** An editor whose user has these permissions. */
  const app = (...permissions: string[]) =>
    ({
      permissions: {
        hasPermission: (name: string) => permissions.includes(name),
      },
    }) as unknown as BlokkliApp

  const adapter = {
    updateFieldValue: () => Promise.resolve(),
  } as unknown as BlokkliAdapter<unknown>

  it("leaves out a tool whose methods the adapter doesn't have", async () => {
    const tools = [
      tool('read'),
      tool('write', {
        requiredAdapterMethods: ['updateFieldValue'] as never,
      }),
      tool('compile', {
        requiredAdapterMethods: ['updateFieldValue', 'getAuthToken'] as never,
      }),
    ]

    expect(await getToolInfoForServer(tools, app(), adapter)).toEqual([
      'read',
      'write',
    ])
  })

  it("leaves out a tool that the site doesn't have", async () => {
    const tools = [
      tool('read'),
      tool('readability', { isAvailable: () => false }),
      tool('search', { isAvailable: () => Promise.resolve(false) }),
      tool('charts', { isAvailable: () => Promise.resolve(true) }),
    ]

    expect(await getToolInfoForServer(tools, app(), adapter)).toEqual([
      'read',
      'charts',
    ])
  })

  it('names the same tools whatever the user may do', async () => {
    // A tool for which the user needs a permission has no `isAvailable`: it
    // checks when it's called.
    const tools = [tool('read'), tool('write_restricted')]

    expect(await getToolInfoForServer(tools, app(), adapter)).toEqual(
      await getToolInfoForServer(tools, app('write_restricted'), adapter),
    )
  })
})
