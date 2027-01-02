/**
 * One editor per page and browser.
 *
 * Two editors on the same page don't work: each change is saved at once, but
 * only the editor that made it gets the new state, so the other one shows a
 * page that no longer is what is stored. An editor therefore holds a lock of
 * the browser (the Web Locks API) for as long as it's open. A second tab that
 * opens the same page in the editor doesn't get the lock, and so no editor,
 * until its user takes the lock: then the first tab loses it, and its editor
 * closes.
 *
 * The browser gives a lock to one holder per origin and browser profile, and
 * releases it when its tab is closed. So this covers the tabs, windows and
 * frames of one browser: not a second browser, a private window or another
 * device. Without the API (a site on `http` other than `localhost`), every
 * tab gets its editor.
 */

export type EditLockState =
  /** Asking for the lock. */
  | 'pending'
  /** This tab has the lock: its editor is the only one. */
  | 'held'
  /** Another tab has it. */
  | 'taken'

export type EditLock = {
  /**
   * Asks for the lock, without taking it from a tab that has it. The answer
   * comes after a moment at most ({@link GRACE}).
   */
  request: () => void
  /**
   * Asks again without waiting, and says nothing unless it gets the lock: for
   * a tab that was told that another one has it.
   */
  retry: () => void
  /** Takes the lock from the tab that has it. */
  take: () => void
  /** Gives the lock up, or the wait for it. */
  release: () => void
}

/**
 * How long a request waits for a lock that is held, in milliseconds. A page
 * that is reloaded asks while the document before it may still have the lock:
 * that one goes within the time. Another tab's editor doesn't.
 */
export const GRACE = 500

/** The lock of an entity's editor: its edit state covers every language. */
export function editLockName(entityType: string, entityUuid: string): string {
  return `blokkli:edit:${entityType}:${entityUuid}`
}

/**
 * The lock of one editor. `onChange` is told what this tab has, also when
 * another tab takes the lock away. `locks` is the browser's lock manager, or
 * null where it has none: the editor then opens without a lock.
 */
export function createEditLock(
  name: string,
  onChange: (state: EditLockState) => void,
  locks: LockManager | null = globalThis.navigator?.locks ?? null,
): EditLock {
  // What an earlier request still reports is no longer true.
  let current = 0
  // Releases the lock that this tab holds.
  let releaseHeld: (() => void) | null = null
  // The request that waits for the lock, and what ends its wait.
  let waiting: {
    controller: AbortController
    timer: ReturnType<typeof setTimeout>
  } | null = null

  /** Ends what an earlier request has or waits for. */
  function giveUp(): number {
    if (waiting) {
      clearTimeout(waiting.timer)
      // Out of the browser's queue: it would get the lock later, for nobody.
      waiting.controller.abort()
      waiting = null
    }
    releaseHeld?.()
    releaseHeld = null
    return ++current
  }

  function ask(options: LockOptions): void {
    const attempt = giveUp()
    if (!locks) {
      onChange('held')
      return
    }
    locks
      .request(name, options, (lock) => {
        // Given up meanwhile: the lock is released at once.
        if (attempt !== current) return
        if (waiting) {
          clearTimeout(waiting.timer)
          waiting = null
        }
        // Only a request that doesn't wait is answered without a lock.
        if (!lock) {
          onChange('taken')
          return
        }
        onChange('held')
        // Held until this promise settles.
        return new Promise<void>((resolve) => {
          releaseHeld = resolve
        })
      })
      .catch(() => {
        // The wait ended without the lock, or another tab took it.
        if (attempt !== current) return
        waiting = null
        releaseHeld = null
        onChange('taken')
      })
  }

  return {
    request() {
      if (!locks) {
        ask({})
        return
      }
      onChange('pending')
      const controller = new AbortController()
      ask({ signal: controller.signal })
      waiting = {
        controller,
        timer: setTimeout(() => controller.abort(), GRACE),
      }
    },
    retry() {
      ask({ ifAvailable: true })
    },
    take() {
      ask({ steal: true })
    },
    release() {
      giveUp()
    },
  }
}
