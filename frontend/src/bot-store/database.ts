export function incompatible() {
  return new DOMException('Incompatible or damaged local bot checkpoint.', 'DataError')
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open('darwins-drones-bots', 2)
    let blocked = false
    request.onblocked = () => {
      blocked = true
      reject(new Error('Bot storage is blocked by another tab.'))
    }
    request.onupgradeneeded = event => {
      // Older clients must not write v1 records after the upgrade.
      if (event.oldVersion !== 0) return
      const db = request.result
      db.createObjectStore('bots', { keyPath: 'id' })
      db.createObjectStore('checkpoints')
      db.createObjectStore('levels', { keyPath: ['id', 'revision'] })
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      if (blocked) request.result.close()
      else resolve(request.result)
    }
  })
}

export function read<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

/** Undefined when the browser can't read this one record. Left alone, the error would end the whole transaction. */
export function tryRead<T>(request: IDBRequest<T>): Promise<T | undefined> {
  return new Promise(resolve => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = event => {
      event.preventDefault()
      resolve(undefined)
    }
  })
}

export async function transaction<T>(
  stores: string[],
  mode: IDBTransactionMode,
  run: (tx: IDBTransaction) => Promise<T>,
): Promise<T> {
  let db: IDBDatabase | undefined
  try {
    db = await openDatabase()
    const tx = db.transaction(stores, mode)
    const committed = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error ?? new Error('Bot storage transaction aborted.'))
    })
    // Individual requests can succeed even when the final commit fails.
    const [result] = await Promise.all([run(tx), committed])
    return result
  } catch (error) {
    if (error instanceof DOMException) {
      if (error.name === 'QuotaExceededError') {
        throw new DOMException('Local bot storage quota exceeded.', error.name)
      }
      if (error.name === 'ConflictError' || error.name === 'DataError') throw error
      // These names can mean that the browser refuses storage, but only while opening it.
      if (!db && (error.name === 'SecurityError' || error.name === 'UnknownError')) throw error
    }
    throw new Error('Local bot storage unavailable.', { cause: error })
  } finally {
    db?.close()
  }
}
