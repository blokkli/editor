import { describe, expect, it, vi } from 'vitest'
import type { Peer } from 'crossws'
import { send } from './socket'

function connection(bufferedAmount?: number) {
  const peer = {
    websocket: { bufferedAmount },
    send: vi.fn(),
    terminate: vi.fn(),
  }
  return { ...peer, peer: peer as unknown as Peer }
}

describe('a message to a client', () => {
  // Not every server says how much waits.
  it.each([undefined, 0, 32_000_000])(
    'is sent while it reads what it gets (%s bytes wait)',
    (waiting) => {
      const client = connection(waiting)
      send(client.peer, { type: 'done' })
      expect(client.send).toHaveBeenCalledExactlyOnceWith('{"type":"done"}')
      expect(client.terminate).not.toHaveBeenCalled()
    },
  )

  it('ends the connection when it leaves too much unread', () => {
    const client = connection(32_000_001)
    send(client.peer, { type: 'done' })
    expect(client.send).not.toHaveBeenCalled()
    expect(client.terminate).toHaveBeenCalledOnce()
  })
})
