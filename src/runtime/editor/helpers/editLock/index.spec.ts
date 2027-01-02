import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createEditLock,
  editLockName,
  GRACE,
  type EditLockState,
} from './index'

/**
 * A lock manager as a browser has it, for one lock and the three kinds of
 * request that the editor makes: one that waits (and can be aborted), one
 * that doesn't (`ifAvailable`), and one that takes the lock (`steal`). As in
 * the browser, a callback never runs before `request()` returns.
 */
function browserLocks() {
  type Holder = { reject: (reason: unknown) => void }
  let holder: Holder | null = null
  const queue: (() => void)[] = []

  const aborted = () => new DOMException('The request ended.', 'AbortError')

  function grant(
    callback: LockGrantedCallback<unknown>,
    resolve: (value: unknown) => void,
    reject: (reason: unknown) => void,
  ): void {
    const mine: Holder = { reject }
    holder = mine
    Promise.resolve()
      .then(() => callback({ name: 'lock', mode: 'exclusive' }))
      .then((value) => {
        // Taken by another request: that one has rejected this one.
        if (holder !== mine) return
        holder = null
        resolve(value)
        queue.shift()?.()
      })
  }

  const manager = {
    request(
      _name: string,
      options: LockOptions,
      callback: LockGrantedCallback<unknown>,
    ): Promise<unknown> {
      return new Promise((resolve, reject) => {
        if (options.steal) {
          holder?.reject(aborted())
          grant(callback, resolve, reject)
          return
        }
        if (!holder && !queue.length) {
          grant(callback, resolve, reject)
          return
        }
        if (options.ifAvailable) {
          Promise.resolve()
            .then(() => callback(null))
            .then(resolve)
          return
        }
        const turn = () => grant(callback, resolve, reject)
        queue.push(turn)
        options.signal?.addEventListener('abort', () => {
          const index = queue.indexOf(turn)
          if (index < 0) return
          queue.splice(index, 1)
          reject(aborted())
        })
      })
    },
  }

  return {
    manager: manager as unknown as LockManager,
    /** Whether a tab has the lock. */
    held: () => !!holder,
    /** How many requests wait for it. */
    waiting: () => queue.length,
  }
}

describe("the lock of a page's editor", () => {
  let locks: ReturnType<typeof browserLocks>

  /** A tab that opens the page in the editor. */
  function tab() {
    const states: EditLockState[] = []
    const lock = createEditLock(
      editLockName('node', 'a1'),
      (state) => states.push(state),
      locks.manager,
    )
    return { lock, states }
  }

  /** Lets the answers of the lock manager arrive, and the time pass. */
  const after = (milliseconds = 0) => vi.advanceTimersByTimeAsync(milliseconds)

  /** Two tabs: the first has the lock, the second was told so. */
  async function twoTabs() {
    const first = tab()
    first.lock.request()
    await after()
    const second = tab()
    second.lock.request()
    await after(GRACE)
    return { first, second }
  }

  beforeEach(() => {
    vi.useFakeTimers()
    locks = browserLocks()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('is named after the entity, whatever its language', () => {
    expect(editLockName('node', 'a1')).toBe('blokkli:edit:node:a1')
  })

  it('goes to the first tab', async () => {
    const first = tab()
    first.lock.request()
    expect(first.states).toEqual(['pending'])
    await after()
    expect(first.states).toEqual(['pending', 'held'])
    // And stays there.
    await after(GRACE * 2)
    expect(first.states).toEqual(['pending', 'held'])
  })

  it('is refused to a second tab, after a moment', async () => {
    const first = tab()
    first.lock.request()
    await after()

    const second = tab()
    second.lock.request()
    await after(GRACE - 1)
    expect(second.states).toEqual(['pending'])
    await after(1)
    expect(second.states).toEqual(['pending', 'taken'])

    // The first tab isn't told anything, and nothing waits behind it.
    expect(first.states.at(-1)).toBe('held')
    expect(locks.waiting()).toBe(0)
  })

  it('goes to a page that is reloaded', async () => {
    const before = tab()
    before.lock.request()
    await after()

    // The new document asks while the one before it still has the lock.
    const reloaded = tab()
    reloaded.lock.request()
    await after(GRACE / 2)
    before.lock.release()
    await after(GRACE)
    expect(reloaded.states).toEqual(['pending', 'held'])
  })

  it('can be taken from the tab that has it', async () => {
    const { first, second } = await twoTabs()
    second.lock.take()
    await after()
    expect(second.states.at(-1)).toBe('held')
    expect(first.states.at(-1)).toBe('taken')

    // And taken back.
    first.lock.take()
    await after()
    expect(first.states.at(-1)).toBe('held')
    expect(second.states.at(-1)).toBe('taken')
  })

  it('is asked for again without a wait, and without a word', async () => {
    const { first, second } = await twoTabs()
    second.lock.retry()
    await after()
    expect(second.states).not.toContain('held')
    expect(second.states.filter((state) => state === 'pending')).toHaveLength(1)
    expect(locks.waiting()).toBe(0)

    // The tab that had it is closed.
    first.lock.release()
    await after()
    second.lock.retry()
    await after()
    expect(second.states.at(-1)).toBe('held')
  })

  it('is free again when its tab gives it up', async () => {
    const first = tab()
    first.lock.request()
    await after()
    first.lock.release()
    await after()
    expect(locks.held()).toBe(false)

    const second = tab()
    second.lock.request()
    await after()
    expect(second.states).toEqual(['pending', 'held'])
  })

  it('is not waited for by a tab that gave up', async () => {
    const first = tab()
    first.lock.request()
    await after()

    const second = tab()
    second.lock.request()
    await after()
    second.lock.release()
    await after(GRACE * 2)
    // Nothing more is said, and the request left the browser's queue.
    expect(second.states).toEqual(['pending'])
    expect(locks.waiting()).toBe(0)

    // It doesn't get the lock later either.
    first.lock.release()
    await after()
    expect(locks.held()).toBe(false)
  })

  it('is not held by a tab that lost it and gives up', async () => {
    const { first, second } = await twoTabs()
    second.lock.take()
    await after()
    // The editor of the first tab is gone: releasing must not free the lock
    // of the second.
    first.lock.release()
    await after()
    expect(locks.held()).toBe(true)
    expect(second.states.at(-1)).toBe('held')
  })

  it('is not needed where the browser has no locks', () => {
    const states: EditLockState[] = []
    const lock = createEditLock('page', (state) => states.push(state), null)
    lock.request()
    expect(states).toEqual(['held'])
    lock.take()
    lock.retry()
    lock.release()
    expect(states).toEqual(['held', 'held', 'held'])
  })
})
