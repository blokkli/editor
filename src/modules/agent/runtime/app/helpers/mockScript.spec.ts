import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MockScript } from '#blokkli/agent/shared/types'
import { readMockStream } from './mockScript'

function withScript(script: MockScript | undefined): void {
  vi.stubGlobal('window', { __BLOKKLI_AGENT_MOCK_SCRIPT__: script })
}

describe('readMockStream', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('is nothing without a script', () => {
    withScript(undefined)
    expect(readMockStream(0)).toBeUndefined()
  })

  it('streams no edits for a script without an entry', () => {
    withScript([{ type: 'agent', content: 'Hello.' }])
    expect(readMockStream(0)).toMatchObject({ content: '' })
  })

  it("replays a script's one entry for every request", () => {
    withScript([{ type: 'stream', content: 'one', cutOff: true }])
    expect(readMockStream(0)).toMatchObject({ content: 'one', cutOff: true })
    expect(readMockStream(3)).toMatchObject({ content: 'one', cutOff: true })
  })

  it("gives a rewrite's requests the entries in their order, then the last one", () => {
    withScript([
      { type: 'stream', content: 'first pass' },
      { type: 'agent', content: 'Done.' },
      { type: 'stream', content: 'retry', error: 'Overloaded' },
    ])
    expect(readMockStream(0)).toMatchObject({ content: 'first pass' })
    expect(readMockStream(0)?.error).toBeUndefined()
    expect(readMockStream(1)).toMatchObject({
      content: 'retry',
      error: 'Overloaded',
    })
    expect(readMockStream(2)).toMatchObject({ content: 'retry' })
  })
})
