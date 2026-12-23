/**
 * The images of the conversations, in the browser's IndexedDB: the
 * conversation only names them, and this is where a reload finds them. They
 * are there for this browser's user only, until the conversation is deleted
 * or they are 30 days old.
 *
 * The browser may refuse the database (a private window, a full disk) or
 * delete it at any time. So nothing here fails: an image that can't be
 * stored or found isn't there.
 */

const DATABASE = 'blokkli-agent'
const IMAGES = 'images'
const STORED_AT = 'storedAt'

const MAX_AGE = 30 * 24 * 60 * 60 * 1000

/** A database that another tab blocks never answers. */
const MAX_WAIT = 3000

type StoredImage = {
  conversation: string
  id: string
  blob: Blob
  storedAt: number
}

export type ImageStore = {
  put: (conversation: string, images: Map<string, Blob>) => Promise<void>
  /** The images of these ids that are there. */
  get: (conversation: string, ids: string[]) => Promise<Map<string, Blob>>
  remove: (conversation: string) => Promise<void>
}

export function createImageStore(): ImageStore {
  let opened: Promise<IDBDatabase> | null = null

  function database(): Promise<IDBDatabase> {
    opened ??= open(() => {
      opened = null
    }).catch((e) => {
      // The next image tries again.
      opened = null
      throw e
    })
    return opened
  }

  /**
   * Runs `work` in a transaction and resolves with what it made, once it's
   * complete. Transactions run in the order in which they were asked for.
   */
  async function run<T>(
    mode: IDBTransactionMode,
    fallback: T,
    work: (images: IDBObjectStore) => T,
  ): Promise<T> {
    let timeout: ReturnType<typeof setTimeout> | undefined
    try {
      return await Promise.race([
        database().then((db) => {
          const transaction = db.transaction(IMAGES, mode)
          const result = work(transaction.objectStore(IMAGES))
          return completed(transaction).then(() => result)
        }),
        new Promise<never>((_resolve, reject) => {
          timeout = setTimeout(
            () => reject(new Error('The database does not answer.')),
            MAX_WAIT,
          )
        }),
      ])
    } catch (e) {
      console.warn("[blokkli agent] The browser's image store failed:", e)
      return fallback
    } finally {
      clearTimeout(timeout)
    }
  }

  return {
    put: (conversation, images) =>
      run('readwrite', undefined, (store) => {
        const storedAt = Date.now()
        for (const [id, blob] of images) {
          store.put({ conversation, id, blob, storedAt } satisfies StoredImage)
        }
      }),

    get: (conversation, ids) =>
      run('readonly', new Map<string, Blob>(), (store) => {
        const found = new Map<string, Blob>()
        for (const id of ids) {
          const request: IDBRequest<StoredImage | undefined> = store.get([
            conversation,
            id,
          ])
          request.onsuccess = () => {
            if (request.result) found.set(id, request.result.blob)
          }
        }
        return found
      }),

    remove: (conversation) =>
      run('readwrite', undefined, (store) => {
        // An array sorts after every string: all ids of the conversation.
        store.delete(IDBKeyRange.bound([conversation], [conversation, []]))
      }),
  }
}

function open(onClose: () => void): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => {
      request.result
        .createObjectStore(IMAGES, { keyPath: ['conversation', 'id'] })
        .createIndex(STORED_AT, STORED_AT)
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      db.onclose = onClose
      // Another tab deletes the database, or has a newer version of it.
      db.onversionchange = () => {
        db.close()
        onClose()
      }
      resolve(db)
      // Before the first read, which has to wait for the promise.
      removeExpired(db)
    }
  })
}

function removeExpired(db: IDBDatabase): void {
  const store = db.transaction(IMAGES, 'readwrite').objectStore(IMAGES)
  const expired = IDBKeyRange.upperBound(Date.now() - MAX_AGE)
  const request = store.index(STORED_AT).openCursor(expired)
  request.onsuccess = () => {
    const cursor = request.result
    if (!cursor) return
    cursor.delete()
    cursor.continue()
  }
}

function completed(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
}
