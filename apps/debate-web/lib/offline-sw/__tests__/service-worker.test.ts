/**
 * Regression tests for the offline service worker's build-swap behaviour.
 *
 * The worker is a module with top-level side effects (it reads `self` and
 * registers its listeners on import), so each test builds a fake
 * `ServiceWorkerGlobalScope` plus a fake CacheStorage, installs them as
 * globals, and re-imports the module to capture the listeners it registers.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

type Listener = (event: any) => void;

class FakeCache {
  entries = new Map<string, Response>();
  async put(request: Request | string, response: Response) {
    this.entries.set(typeof request === "string" ? request : request.url, response);
  }
  async match(request: Request | string) {
    return this.entries.get(typeof request === "string" ? request : request.url);
  }
  async matchAll(request: Request | string, options: { ignoreSearch?: boolean } = {}) {
    const key = (url: string) => {
      const parsed = new URL(url, ORIGIN);
      return options.ignoreSearch ? parsed.origin + parsed.pathname : parsed.href;
    };
    const wanted = key(typeof request === "string" ? request : request.url);
    return [...this.entries].filter(([url]) => key(url) === wanted).map(([, response]) => response);
  }
}

class FakeCacheStorage {
  caches = new Map<string, FakeCache>();
  async open(name: string) {
    const existing = this.caches.get(name);
    if (existing) return existing;
    const created = new FakeCache();
    this.caches.set(name, created);
    return created;
  }
  async keys() {
    return [...this.caches.keys()];
  }
  async delete(name: string) {
    return this.caches.delete(name);
  }
  /** The whole-origin search the worker must never use. */
  async match(request: Request | string) {
    for (const cache of this.caches.values()) {
      const hit = await cache.match(request);
      if (hit) return hit;
    }
    return undefined;
  }
}

const ORIGIN = "https://debate-ai.com";

/**
 * @param windowClients how many pages are open when the worker installs
 * @param fileList the build's precache manifest
 */
async function loadWorker(windowClients: number, fileList: string[] = []) {
  const listeners = new Map<string, Listener>();
  const skipWaiting = vi.fn();
  const claim = vi.fn(async () => {});
  const cacheStorage = new FakeCacheStorage();

  const scope = {
    location: new URL(`${ORIGIN}/service-worker.js`),
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
    skipWaiting,
    clients: {
      claim,
      matchAll: async () => Array.from({ length: windowClients }, (_, i) => ({ id: `w${i}` })),
    },
  };

  vi.stubGlobal("self", scope);
  vi.stubGlobal("caches", cacheStorage);
  vi.resetModules();
  vi.doMock("../app-file-list", () => ({ APP_FILE_LIST: fileList }));
  await import("../service-worker");

  /** Runs a registered listener and awaits whatever it passed to waitUntil. */
  const dispatch = async (type: string, event: Record<string, unknown> = {}) => {
    const pending: Promise<unknown>[] = [];
    let responded: Promise<Response> | undefined;
    listeners.get(type)?.({
      ...event,
      waitUntil: (p: Promise<unknown>) => pending.push(p),
      respondWith: (p: Promise<Response>) => {
        responded = p;
      },
    });
    await Promise.all(pending);
    return responded;
  };

  return { dispatch, skipWaiting, claim, cacheStorage };
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("precached")));
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("install", () => {
  it("does not take over pages that are already running another build", async () => {
    // The crash this guards against: skipping the wait activates this worker
    // under a page from the previous build, `onActivate` deletes the cache that
    // page's chunks came from, and its next lazy import 404s — surfacing as
    // `Cannot access '<name>' before initialization` from the component that
    // rendered next.
    const { dispatch, skipWaiting } = await loadWorker(1);
    await dispatch("install");
    expect(skipWaiting).not.toHaveBeenCalled();
  });

  it("takes over immediately when no page is open", async () => {
    const { dispatch, skipWaiting } = await loadWorker(0);
    await dispatch("install");
    expect(skipWaiting).toHaveBeenCalledTimes(1);
  });

  it("still precaches the build's assets when it has to wait", async () => {
    const { dispatch, cacheStorage } = await loadWorker(1);
    await dispatch("install");
    const [cache] = [...cacheStorage.caches.values()];
    expect(cache.entries.has("/")).toBe(true);
  });

  it("tolerates assets the build no longer serves, quietly", async () => {
    // A 404 used to reject `cache.add` and log "Cache.add() failed … Response
    // status 404" once per missing file; now the asset is simply skipped.
    const list = ["/assets/ok.js", "/assets/gone.js", "/assets/flaky.js"];
    const { dispatch, cacheStorage, skipWaiting } = await loadWorker(0, list);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/assets/gone.js") return new Response("nope", { status: 404 });
        if (url === "/assets/flaky.js") throw new TypeError("Failed to fetch");
        return new Response(`body:${url}`);
      }),
    );

    await dispatch("install");

    const [cache] = [...cacheStorage.caches.values()];
    expect([...cache.entries.keys()].sort()).toEqual(["/", "/assets/ok.js"]);
    expect(skipWaiting).toHaveBeenCalledTimes(1);
    expect(console.warn).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  });

  it("does not precache redirects or error pages as the app shell", async () => {
    const { dispatch, cacheStorage } = await loadWorker(0);
    const redirected = new Response("login");
    Object.defineProperty(redirected, "redirected", { value: true });
    vi.stubGlobal("fetch", vi.fn(async () => redirected));
    await dispatch("install");
    const [cache] = [...cacheStorage.caches.values()];
    expect(cache.entries.size).toBe(0);
  });

  it("bypasses the HTTP cache when precaching", async () => {
    const { dispatch } = await loadWorker(0, ["/assets/a.js"]);
    const fetchMock = vi.fn(async () => new Response("x"));
    vi.stubGlobal("fetch", fetchMock);
    await dispatch("install");
    expect(fetchMock).toHaveBeenCalledWith("/assets/a.js", { cache: "reload" });
  });
});

describe("activate", () => {
  it("drops every cache but this build's and claims the remaining pages", async () => {
    const { dispatch, claim, cacheStorage } = await loadWorker(0);
    await cacheStorage.open("debate-ai-0.0.0-previousbuild");
    await cacheStorage.open("debate-ai-0.9.0");
    await dispatch("install");
    await dispatch("activate");
    expect([...cacheStorage.caches.keys()]).toHaveLength(1);
    expect(claim).toHaveBeenCalledTimes(1);
  });

  it("leaves caches that belong to other code alone", async () => {
    const { dispatch, cacheStorage } = await loadWorker(0);
    await cacheStorage.open("debate-ai-models");
    await cacheStorage.open("transformers-cache");
    await cacheStorage.open("debate-ai-0.0.0-previousbuild");
    await dispatch("install");
    await dispatch("activate");
    const names = [...cacheStorage.caches.keys()];
    expect(names).toContain("debate-ai-models");
    expect(names).toContain("transformers-cache");
    expect(names).not.toContain("debate-ai-0.0.0-previousbuild");
    expect(names).toHaveLength(3);
  });
});

describe("fetch", () => {
  // A precached path (so `isImmutableAsset` sends it down the cache-first
  // branch) that every build re-emits under the same name.
  const assetRequest = () => new Request(`${ORIGIN}/site.webmanifest`);

  it("ignores an older build's cache entry for a shared path", async () => {
    // `/site.webmanifest` (like the app shell and the icons) keeps its path
    // across builds, so an origin-wide `caches.match` would answer it from
    // whichever cache was created first — the previous build's.
    const { dispatch, cacheStorage } = await loadWorker(0, ["/site.webmanifest"]);
    const stale = await cacheStorage.open("debate-ai-0.0.0-previousbuild");
    await stale.put(assetRequest(), new Response("previous build"));

    const fetchMock = vi.fn(async () => new Response("current build"));
    vi.stubGlobal("fetch", fetchMock);

    const responded = await dispatch("fetch", { request: assetRequest() });
    expect(await responded!.text()).toBe("current build");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("serves this build's own cache entry without hitting the network", async () => {
    const { dispatch, cacheStorage } = await loadWorker(0, ["/site.webmanifest"]);
    await dispatch("install");
    const [current] = [...cacheStorage.caches.values()];
    await current.put(assetRequest(), new Response("current build"));

    const fetchMock = vi.fn(async () => new Response("network"));
    vi.stubGlobal("fetch", fetchMock);

    const responded = await dispatch("fetch", { request: assetRequest() });
    expect(await responded!.text()).toBe("current build");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("failed page loads", () => {
  // `new Request()` refuses `mode: "navigate"`, so build the shape the
  // worker reads.
  const navigation = (aborted = false, path = "/vcx27/aff/aff-case/some-case") =>
    ({
      url: `${ORIGIN}${path}`,
      method: "GET",
      mode: "navigate",
      destination: "document",
      headers: new Headers({ accept: "text/html" }),
      signal: { aborted },
    }) as unknown as Request;

  it("retries a navigation once after a dropped connection", async () => {
    const { dispatch } = await loadWorker(0);
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(new Response("page", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const responded = await dispatch("fetch", { request: navigation() });
    expect(await responded!.text()).toBe("page");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shows the offline page instead of a network error when nothing is cached", async () => {
    const { dispatch } = await loadWorker(0);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    const responded = await dispatch("fetch", { request: navigation() });
    expect(responded!.status).toBe(503);
    expect(responded!.headers.get("content-type")).toContain("text/html");
    expect(await responded!.text()).toContain("Try again");
  });

  it("prefers the cached app shell over the offline page", async () => {
    const { dispatch } = await loadWorker(0);
    await dispatch("install");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    const responded = await dispatch("fetch", { request: navigation() });
    expect(await responded!.text()).toBe("precached");
  });

  it("stays quiet about a navigation the page abandoned", async () => {
    const { dispatch } = await loadWorker(0);
    const fetchMock = vi.fn().mockRejectedValue(new DOMException("aborted", "AbortError"));
    vi.stubGlobal("fetch", fetchMock);

    const responded = await dispatch("fetch", { request: navigation(true) });
    expect(responded!.type).toBe("error");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(console.warn).not.toHaveBeenCalled();
  });

  const html = (body: string) => new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });

  async function withCachedPages(entries: Record<string, Response>) {
    const worker = await loadWorker(0);
    await worker.dispatch("install");
    const [current] = [...worker.cacheStorage.caches.values()];
    for (const [path, response] of Object.entries(entries)) await current.put(`${ORIGIN}${path}`, response);
    return worker;
  }

  it("serves this build's copy of the page under another query rather than the app shell", async () => {
    const { dispatch } = await withCachedPages({ "/research/cards": html("cards page") });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    const responded = await dispatch("fetch", { request: navigation(false, "/research/cards?q=jones") });
    expect(await responded!.text()).toBe("cards page");
  });

  it("never serves a cached RSC payload as a page", async () => {
    const rsc = new Response("0:[]", { headers: { "content-type": "text/x-component" } });
    const { dispatch } = await withCachedPages({ "/research/cards?_rsc=abc": rsc });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    const responded = await dispatch("fetch", { request: navigation(false, "/research/cards") });
    expect(await responded!.text()).toBe("precached");
  });

  it("serves the cached page when the origin answers a page load with a server error", async () => {
    const { dispatch } = await withCachedPages({ "/research/cards": html("cards page") });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("overloaded", { status: 503 })));

    const responded = await dispatch("fetch", { request: navigation(false, "/research/cards") });
    expect(await responded!.text()).toBe("cards page");
  });

  it("passes a server error through when this page was never cached, rather than another route's shell", async () => {
    const { dispatch } = await withCachedPages({});
    vi.stubGlobal("fetch", vi.fn(async () => new Response("overloaded", { status: 503 })));

    const responded = await dispatch("fetch", { request: navigation(false, "/research/cards") });
    expect(responded!.status).toBe(503);
    expect(await responded!.text()).toBe("overloaded");
  });

  it("retries a dropped RSC / soft document fetch once (journal-sized payloads)", async () => {
    const { dispatch } = await loadWorker(0);
    const rsc = {
      url: `${ORIGIN}/journal/activism`,
      method: "GET",
      mode: "cors",
      destination: "",
      headers: new Headers({ accept: "text/x-component" }),
      signal: { aborted: false },
    } as unknown as Request;
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(new Response("rsc-ok", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const responded = await dispatch("fetch", { request: rsc });
    expect(await responded!.text()).toBe("rsc-ok");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it("serves a cached journal HTML page when a soft document fetch fails twice", async () => {
    const { dispatch } = await withCachedPages({
      "/journal/activism": html("journal page"),
    });
    const soft = {
      url: `${ORIGIN}/journal/activism`,
      method: "GET",
      mode: "cors",
      destination: "",
      headers: new Headers({ accept: "text/html" }),
      signal: { aborted: false },
    } as unknown as Request;
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    const responded = await dispatch("fetch", { request: soft });
    expect(await responded!.text()).toBe("journal page");
  });
});

describe("stale-while-revalidate APIs", () => {
  const videosRequest = () => new Request(`${ORIGIN}/api/videos?page=1`);

  it("serves a cached public API response immediately and revalidates", async () => {
    const { dispatch, cacheStorage } = await loadWorker(0);
    await dispatch("install");
    const [current] = [...cacheStorage.caches.values()];
    await current.put(videosRequest(), new Response(JSON.stringify({ stale: true }), { status: 200 }));

    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ fresh: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const responded = await dispatch("fetch", { request: videosRequest() });
    expect(await responded!.json()).toEqual({ stale: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // The revalidate is fire-and-forget via waitUntil; give it a turn to put.
    await vi.waitFor(async () => {
      const updated = await current.match(videosRequest());
      expect(await updated!.json()).toEqual({ fresh: true });
    });
  });

  it("waits on the network for a public API cold miss", async () => {
    const { dispatch } = await loadWorker(0);
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ cold: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const responded = await dispatch("fetch", { request: videosRequest() });
    expect(await responded!.json()).toEqual({ cold: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps auth APIs on the network-first path (no stale-first answer)", async () => {
    const { dispatch, cacheStorage } = await loadWorker(0);
    await dispatch("install");
    const auth = new Request(`${ORIGIN}/api/auth/session`);
    const [current] = [...cacheStorage.caches.values()];
    await current.put(auth, new Response(JSON.stringify({ stale: true }), { status: 200 }));

    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ fresh: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const responded = await dispatch("fetch", { request: auth });
    expect(await responded!.json()).toEqual({ fresh: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("request gating", () => {
  it("does not respondWith for same-origin GETs that are neither documents nor build assets", async () => {
    // The old catch-all pass-through answered these with Response.error() on
    // failure, which logged "SW : Network fetch failed" for paths like
    // /brand-assets/… preloads on journal pages.
    const { dispatch } = await loadWorker(0);
    const odd = new Request(`${ORIGIN}/brand-assets/debate-icons/brand/logo.png`);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    const responded = await dispatch("fetch", { request: odd });
    expect(responded).toBeUndefined();
    expect(console.warn).not.toHaveBeenCalled();
  });

  it("leaves Purpose: preload requests to the browser", async () => {
    const { dispatch } = await loadWorker(0, ["/site.webmanifest"]);
    const preload = new Request(`${ORIGIN}/site.webmanifest`, {
      headers: { Purpose: "preload" },
    });
    const fetchMock = vi.fn(async () => new Response("network"));
    vi.stubGlobal("fetch", fetchMock);

    const responded = await dispatch("fetch", { request: preload });
    expect(responded).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
