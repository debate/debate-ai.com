/**
 * @fileoverview A tiny in-memory IndexedDB: just the surface the local caches
 * use (`open`, one keyPath object store per database, `put`/`get`/`getAll`/
 * `delete`/`clear` inside a transaction). Callbacks fire on timers, after the
 * code under test has attached its handlers, like the real thing.
 */

type Fail = { on: "open" | "tx"; error: Error } | null;

export interface FakeIndexedDb {
  factory: IDBFactory;
  /** Rows by database name, then key. */
  databases: Map<string, Map<unknown, Record<string, unknown>>>;
  fail: Fail;
  setFail(next: Fail): void;
}

export function createFakeIndexedDb(): FakeIndexedDb {
  const databases = new Map<string, Map<unknown, Record<string, unknown>>>();
  const keyPaths = new Map<string, string>();
  const state: FakeIndexedDb = {
    databases,
    fail: null,
    setFail(next) {
      state.fail = next;
    },
    factory: {
      open(name: string) {
        const request: Record<string, unknown> = { result: undefined, error: null };
        setTimeout(() => {
          if (state.fail?.on === "open") {
            request.error = state.fail.error;
            (request.onerror as (() => void) | undefined)?.();
            return;
          }
          const fresh = !databases.has(name);
          if (fresh) databases.set(name, new Map());
          const rows = databases.get(name)!;
          const database = {
            createObjectStore(_store: string, options: { keyPath: string }) {
              keyPaths.set(name, options.keyPath);
              return {};
            },
            transaction(_store: string) {
              const keyPath = keyPaths.get(name) ?? "id";
              const tx: Record<string, unknown> = { error: null };
              const requests: (() => void)[] = [];
              const make = <T>(run: () => T) => {
                const req: Record<string, unknown> = { result: undefined, error: null };
                requests.push(() => {
                  if (state.fail?.on === "tx") {
                    tx.error = state.fail.error;
                    (tx.onerror as (() => void) | undefined)?.();
                    return;
                  }
                  req.result = run();
                  (req.onsuccess as (() => void) | undefined)?.();
                });
                return req;
              };
              tx.objectStore = () => ({
                put: (row: Record<string, unknown>) => make(() => (rows.set(row[keyPath], row), row[keyPath])),
                get: (key: unknown) => make(() => rows.get(key)),
                getAll: () => make(() => [...rows.values()]),
                delete: (key: unknown) => make(() => void rows.delete(key)),
                clear: () => make(() => void rows.clear()),
              });
              setTimeout(() => {
                for (const run of requests) run();
                if (state.fail?.on !== "tx") (tx.oncomplete as (() => void) | undefined)?.();
              }, 0);
              return tx;
            },
          };
          request.result = database;
          if (fresh) (request.onupgradeneeded as (() => void) | undefined)?.();
          (request.onsuccess as (() => void) | undefined)?.();
        }, 0);
        return request as unknown as IDBOpenDBRequest;
      },
    } as unknown as IDBFactory,
  };
  return state;
}
