import type { LogMessage } from '#blokkli/editor/providers/debug'
import type { BlokkliApp } from '#blokkli/editor/types/app'

export interface BlokkliGlobalWindowObject {
  messages: LogMessage[]

  /**
   * The full editor API (the object returned by `useBlokkli()`).
   *
   * Assigned while an editor is open (see `setApp`, `unsetApp`) so E2E tests
   * can both drive the editor (mutations, event bus) and assert against live
   * state. The sandbox frontend's
   * `test-cases` feature augments this interface with a `test` namespace.
   *
   * The assignment is a test-only seam: its call site (in `EditProvider.vue`)
   * is wrapped in `blokkli-test-only` markers and stripped from the published
   * library during the dist build, so `.app` is never set in a real bundle.
   */
  app?: BlokkliApp
}

export function useGlobalBlokkliObject() {
  function init() {
    if (typeof window !== 'undefined') {
      if (!window.__BLOKKLI__) {
        window.__BLOKKLI__ = {
          messages: [],
        }
      }
    }
  }

  function pushMessage(message: LogMessage) {
    if (typeof window !== 'undefined' && window.__BLOKKLI__) {
      window.__BLOKKLI__.messages.push(message)
      // Limit to 1000 messages - keep only the most recent
      if (window.__BLOKKLI__.messages.length > 1000) {
        window.__BLOKKLI__.messages = window.__BLOKKLI__.messages.slice(-1000)
      }
    }
  }

  function getMessages(): LogMessage[] {
    if (typeof window !== 'undefined' && window.__BLOKKLI__) {
      return window.__BLOKKLI__.messages
    }
    return []
  }

  /**
   * Expose the editor API on `window.__BLOKKLI__.app` for E2E tests. The call
   * site is wrapped in `blokkli-test-only` markers and stripped from the
   * published library during the dist build — see the `app` field doc above.
   */
  function setApp(app: BlokkliApp) {
    if (typeof window !== 'undefined' && window.__BLOKKLI__) {
      window.__BLOKKLI__.app = app
    }
  }

  /**
   * Takes the editor API away again when its editor closes: `.app` says that
   * an editor is open. Unless another editor has set its own by then (after a
   * switch of the language, the new editor is there before the old one goes).
   */
  function unsetApp(app: BlokkliApp) {
    if (typeof window !== 'undefined' && window.__BLOKKLI__?.app === app) {
      delete window.__BLOKKLI__.app
    }
  }

  function cleanup() {
    if (typeof window !== 'undefined') {
      delete window.__BLOKKLI__
    }
  }

  return {
    init,
    pushMessage,
    getMessages,
    setApp,
    unsetApp,
    cleanup,
  }
}

declare global {
  interface Window {
    __BLOKKLI__?: BlokkliGlobalWindowObject
  }
}
