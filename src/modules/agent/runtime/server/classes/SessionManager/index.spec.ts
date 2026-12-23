import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Peer } from 'crossws'
import type { ServerMessage } from '../../../shared/types'
import { SessionManager } from '.'

vi.mock('#blokkli-build/agent-server', () => ({
  createMockProvider: null,
  enableMock: false,
  contextCeiling: 150_000,
  debugPrompt: false,
  allowedFetchOrigins: [],
  toolDefinitions: [],
  provider: { name: 'none' },
  models: [],
  skills: [],
  systemPrompts: [],
}))

const MINUTE = 60_000

/** A connection, with what was sent to it and whether it was closed. */
function connection(id = 'a') {
  const sent: ServerMessage[] = []
  const close = vi.fn()
  const peer = {
    id,
    websocket: {},
    send: (data: string) => sent.push(JSON.parse(data) as ServerMessage),
    close,
  } as unknown as Peer
  return { peer, sent, close }
}

describe('the sessions of the connections', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('ends the session of a conversation when another begins', () => {
    const manager = new SessionManager([])
    const { peer, sent } = connection()
    const first = manager.create(peer)
    const next = first.successor()
    manager.replace(peer.id, next)

    expect(manager.get(peer.id)).toBe(next)
    // The one before sends nothing more.
    first.cancel(peer)
    expect(sent).toEqual([])
    next.cancel(peer)
    expect(sent).toEqual([{ type: 'done' }])
  })

  it('ends the session with its connection', () => {
    const manager = new SessionManager([])
    const { peer, sent } = connection()
    const session = manager.create(peer)
    manager.cleanup(peer.id)

    expect(manager.get(peer.id)).toBeUndefined()
    session.cancel(peer)
    expect(sent).toEqual([])
  })

  it('closes a connection that sent nothing for five minutes', () => {
    const manager = new SessionManager([])
    const idle = connection('idle')
    const awake = connection('awake')
    const session = manager.create(idle.peer)
    manager.create(awake.peer)

    for (let minute = 0; minute < 7; minute++) {
      vi.advanceTimersByTime(MINUTE)
      // A ping.
      manager.touch(awake.peer.id)
    }

    expect(idle.close).toHaveBeenCalledTimes(1)
    expect(manager.get(idle.peer.id)).toBeUndefined()
    session.cancel(idle.peer)
    expect(idle.sent).toEqual([])

    expect(awake.close).not.toHaveBeenCalled()
    expect(manager.get(awake.peer.id)).toBeDefined()
  })
})
