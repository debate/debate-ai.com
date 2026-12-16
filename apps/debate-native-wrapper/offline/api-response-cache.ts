/**
 * IndexedDB stale-while-revalidate cache for the offline host's `/api` proxy.
 *
 * The bundled offline page has no service worker (`configureHost({ serviceWorker:
 * false })`), so Cache Storage never sees these fetches. On an older phone the
 * live-site round-trip for every catalogue request is the cold-start tax; this
 * store answers a repeat GET from IndexedDB immediately and refreshes in the
 * background the same way the live site's service worker does for SWR APIs.
 *
 * Auth / admin / billing paths are never stored — same denylist as
 * `apps/debate-web/lib/offline-sw/api-cache.ts`.
 */

const DB_NAME = "debate-ai-offline-api"
const DB_VERSION = 1
const STORE = "responses"

/** Path prefixes that must never be answered from a stale IndexedDB entry. */
const NETWORK_FIRST_API_PREFIXES = [
  "/api/auth",
  "/api/admin",
  "/api/account",
  "/api/stripe",
  "/api/billing",
  "/api/checkout",
  "/api/webhooks",
  "/api/mcp",
  "/api/collab",
  "/api/emails",
  "/api/downloads/click",
  "/api/videos/watch-beacon",
] as const

/** Drop entries older than a week so a forgotten phone does not serve forever. */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

type CachedEntry = {
  url: string
  status: number
  statusText: string
  headers: [string, string][]
  body: ArrayBuffer
  storedAt: number
}

export function isCacheableApiRequest(request: Request, pathname: string): boolean {
  if (request.method !== "GET") return false
  if (!pathname.startsWith("/api/")) return false
  for (const prefix of NETWORK_FIRST_API_PREFIXES) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) return false
  }
  return true
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null)
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onerror = () => resolve(null)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: "url" })
        }
      }
      req.onsuccess = () => resolve(req.result)
    } catch {
      resolve(null)
    }
  })
}

async function idbGet(url: string): Promise<CachedEntry | null> {
  const db = await openDb()
  if (!db) return null
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, "readonly")
      const req = tx.objectStore(STORE).get(url)
      req.onerror = () => resolve(null)
      req.onsuccess = () => {
        const entry = (req.result as CachedEntry | undefined) ?? null
        if (!entry) {
          resolve(null)
          return
        }
        if (Date.now() - entry.storedAt > MAX_AGE_MS) {
          void idbDelete(url)
          resolve(null)
          return
        }
        resolve(entry)
      }
    } catch {
      resolve(null)
    }
  })
}

async function idbPut(entry: CachedEntry): Promise<void> {
  const db = await openDb()
  if (!db) return
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite")
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
      tx.objectStore(STORE).put(entry)
    } catch {
      resolve()
    }
  })
}

async function idbDelete(url: string): Promise<void> {
  const db = await openDb()
  if (!db) return
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite")
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
      tx.objectStore(STORE).delete(url)
    } catch {
      resolve()
    }
  })
}

function entryToResponse(entry: CachedEntry): Response {
  return new Response(entry.body.slice(0), {
    status: entry.status,
    statusText: entry.statusText,
    headers: new Headers(entry.headers),
  })
}

async function responseToEntry(url: string, response: Response): Promise<CachedEntry | null> {
  try {
    const body = await response.clone().arrayBuffer()
    return {
      url,
      status: response.status,
      statusText: response.statusText,
      headers: [...response.headers.entries()],
      body,
      storedAt: Date.now(),
    }
  } catch {
    return null
  }
}

/**
 * Fetches `request` with stale-while-revalidate over IndexedDB when the path
 * is a public catalogue GET. Non-cacheable requests pass straight through.
 */
export async function fetchWithApiCache(
  request: Request,
  pathname: string,
  nativeFetch: typeof fetch,
): Promise<Response> {
  if (!isCacheableApiRequest(request, pathname)) {
    return nativeFetch(request)
  }

  const cacheKey = request.url
  const cached = await idbGet(cacheKey)

  const refresh = async (): Promise<Response | undefined> => {
    try {
      const networkResponse = await nativeFetch(request)
      if (networkResponse.ok) {
        const entry = await responseToEntry(cacheKey, networkResponse)
        if (entry) void idbPut(entry)
      }
      return networkResponse
    } catch {
      return undefined
    }
  }

  if (cached) {
    void refresh()
    return entryToResponse(cached)
  }

  const networkResponse = await refresh()
  if (networkResponse) return networkResponse
  throw new TypeError("Failed to fetch")
}
