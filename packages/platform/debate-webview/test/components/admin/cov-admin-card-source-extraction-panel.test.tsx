/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { CardSourceExtractionPanel } from "../../../src/components/admin/data/CardSourceExtractionPanel";
import {
  bodyText,
  button,
  cleanup,
  clickAsync,
  flush,
  installDomShims,
  jsonResponse,
  mockFetch,
  mount,
  selectOption,
  toggle,
} from "../../helpers/dom";
import type { FetchCall } from "../../helpers/dom";

const CURSOR_KEY = "admin:card-sources-cursor";
const API = "/api/admin/debate-cards/extract-sources";

const STATS = {
  total: 1000,
  withUrl: 400,
  extracted: 300,
  viaCite: 200,
  viaSearch: 100,
  notFound: 50,
  failed: 25,
  years: [2025, 2024],
  events: ["cx", "pf", "wsdc"],
};

function page(over: Record<string, unknown> = {}) {
  return {
    done: false,
    nextAfterId: 10,
    processed: 2,
    extracted: 1,
    viaCite: 1,
    viaSearch: 0,
    notFound: 1,
    failed: 0,
    results: [
      { cardId: 1, status: "extracted", via: "cite", url: "https://a.test/x", title: "Article A", wordCount: 5 },
      { cardId: 2, status: "not_found", via: "", url: "", wordCount: 0, error: "nothing close" },
    ],
    ...over,
  };
}

beforeAll(installDomShims);
beforeEach(() => {
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("CardSourceExtractionPanel stats", () => {
  it("shows a counting placeholder, then the charts and not-tried-yet math", async () => {
    mockFetch([{ method: "GET", match: API, respond: STATS }]);
    mount(<CardSourceExtractionPanel />);
    expect(bodyText()).toContain("Counting cards…");
    await flush();
    const text = bodyText();
    expect(text).toContain("400 / 1,000 · 40%");
    expect(text).toContain("300 / 1,000 · 30%");
    expect(text).toContain("From the cited URL 200");
    expect(text).toContain("Found by QwkSearch 100");
    // 1000 - 300 extracted - 50 not found - 25 failed
    expect(text).toContain("50 not found · 25 failed · 625 not tried yet");
    expect(document.querySelector("[aria-label='Original source extracted: 30%']")).not.toBeNull();
  });

  it("surfaces the server's details when counting fails", async () => {
    mockFetch([{ method: "GET", match: API, respond: { error: "bad", details: "R2 offline" }, status: 500 }]);
    mount(<CardSourceExtractionPanel />);
    await flush();
    expect(bodyText()).toContain("R2 offline");
  });

  it("falls back to the generic message and reports network errors", async () => {
    mockFetch([{ method: "GET", match: API, respond: {}, status: 500 }]);
    mount(<CardSourceExtractionPanel />);
    await flush();
    expect(bodyText()).toContain("Counting cards failed");
    cleanup();

    globalThis.fetch = vi.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    mount(<CardSourceExtractionPanel />);
    await flush();
    expect(bodyText()).toContain("offline");
  });

  it("refreshes on demand and scopes the query by season and format", async () => {
    const { calls } = mockFetch([{ method: "GET", match: API, respond: STATS }]);
    mount(<CardSourceExtractionPanel />);
    await flush();
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`${API}?`);

    await clickAsync(button("Refresh"));
    expect(calls).toHaveLength(2);

    selectOption(document.querySelector("[aria-label='Season']")!, "2024–25");
    await flush();
    expect(calls.at(-1)!.url).toBe(`${API}?year=2024`);

    selectOption(document.querySelector("[aria-label='Format']")!, "Public Forum");
    await flush();
    expect(calls.at(-1)!.url).toBe(`${API}?year=2024&event=pf`);

    selectOption(document.querySelector("[aria-label='Format']")!, "WSDC");
    await flush();
    expect(calls.at(-1)!.url).toBe(`${API}?year=2024&event=wsdc`);
  });

  it("formats season labels across the century boundary, tiny percentages and format names", async () => {
    const { calls } = mockFetch([
      {
        method: "GET",
        match: API,
        respond: { ...STATS, total: 1000, withUrl: 5, years: [1999], events: ["ld", "cx"] },
      },
    ]);
    mount(<CardSourceExtractionPanel />);
    await flush();
    expect(bodyText()).toContain("5 / 1,000 · 0.5%");
    selectOption(document.querySelector("[aria-label='Season']")!, "1999–00");
    await flush();
    expect(calls.at(-1)!.url).toBe(`${API}?year=1999`);
    selectOption(document.querySelector("[aria-label='Format']")!, "Lincoln-Douglas");
    await flush();
    expect(calls.at(-1)!.url).toBe(`${API}?year=1999&event=ld`);
    selectOption(document.querySelector("[aria-label='Format']")!, "Policy");
    await flush();
    expect(calls.at(-1)!.url).toBe(`${API}?year=1999&event=cx`);
  });

  it("shows 0% when there are no cards", async () => {
    mockFetch([{ method: "GET", match: API, respond: { ...STATS, total: 0, withUrl: 0, extracted: 0, viaCite: 0, viaSearch: 0 } }]);
    mount(<CardSourceExtractionPanel />);
    await flush();
    expect(bodyText()).toContain("0 / 0 · 0%");
  });
});

describe("CardSourceExtractionPanel run", () => {
  it("pages through cards, accumulates progress, lists recent results and clears the cursor when done", async () => {
    const pages = [page(), page({ nextAfterId: 20, results: [{ cardId: 3, status: "extracted", via: "search", url: "https://b.test", wordCount: 9 }, { cardId: 4, status: "failed", via: "", url: "", wordCount: 0, error: "boom" }] }), page({ done: true, processed: 1, extracted: 0, viaCite: 0, notFound: 0, failed: 1, results: [] })];
    const posts: unknown[] = [];
    mockFetch([
      { method: "GET", match: API, respond: STATS },
      {
        method: "POST",
        match: API,
        respond: (call: FetchCall) => {
          posts.push(call.body);
          return pages.shift();
        },
      },
    ]);
    mount(<CardSourceExtractionPanel />);
    await flush();
    await clickAsync(button("Extract original sources"));
    await flush();

    expect(posts).toEqual([
      { afterId: 0, retryFailed: false },
      { afterId: 10, retryFailed: false },
      { afterId: 20, retryFailed: false },
    ]);
    const text = bodyText();
    expect(text).toContain("This run: 5 cards — 2 from the cited URL, 0 found by search, 2 not found, 1 failed (stopped or done)");
    expect(text).toContain("Article A");
    expect(text).toContain("nothing close");
    expect(text).toContain("boom");
    // searched vs cited labels, and the url fallback when there is no title.
    expect(text).toContain("searched");
    expect(document.querySelector("a[href='https://b.test']")?.textContent).toBe("https://b.test");
    expect(JSON.parse(window.localStorage.getItem(CURSOR_KEY)!)).toEqual({});
    expect(text).not.toContain("Resume from card");
    expect(button("Extract original sources")).toBeTruthy();
  });

  it("sends the filters and retryFailed flag, keeping a per-filter cursor between pages", async () => {
    const posts: any[] = [];
    mockFetch([
      { method: "GET", match: API, respond: STATS },
      {
        method: "POST",
        match: API,
        respond: (call: FetchCall) => {
          posts.push(call.body);
          return page({ done: posts.length >= 2, nextAfterId: 77 });
        },
      },
    ]);
    mount(<CardSourceExtractionPanel />);
    await flush();
    selectOption(document.querySelector("[aria-label='Season']")!, "2025–26");
    await flush();
    selectOption(document.querySelector("[aria-label='Format']")!, "Policy");
    await flush();
    toggle(document.querySelector("input[type=checkbox]") as HTMLInputElement);
    await clickAsync(button("Extract original sources"));
    await flush();
    expect(posts[0]).toEqual({ afterId: 0, retryFailed: true, year: 2025, event: "cx" });
    expect(posts[1].afterId).toBe(77);
  });

  it("stops after the current page, remembers where it stopped, and offers to resume or start over", async () => {
    let resolvePage!: (v: Response) => void;
    let n = 0;
    const posts: any[] = [];
    globalThis.fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      if (!init?.method) return jsonResponse(STATS);
      posts.push(JSON.parse(init.body as string));
      n += 1;
      if (n === 1) return new Promise<Response>((resolve) => (resolvePage = resolve));
      return jsonResponse(page({ done: true, nextAfterId: 99 }));
    }) as unknown as typeof fetch;

    mount(<CardSourceExtractionPanel />);
    await flush();
    await clickAsync(button("Extract original sources"));
    expect(bodyText()).toContain("Extracting…");
    expect(button("Extracting…").disabled).toBe(true);
    expect(document.querySelector("input[type=checkbox]")).toHaveProperty("disabled", true);

    await clickAsync(button("Stop"));
    expect(bodyText()).toContain("Stopping after this page…");
    await act(async () => {
      resolvePage(jsonResponse(page({ nextAfterId: 42 })));
    });
    await flush();

    expect(posts).toHaveLength(1);
    expect(bodyText()).toContain("(stopped or done)");
    expect(JSON.parse(window.localStorage.getItem(CURSOR_KEY)!)["all|all|new"]).toBe(42);
    expect(bodyText()).toContain("Resume from card #42");
    expect(button("Start over")).toBeTruthy();

    await clickAsync(button("Resume from card #42"));
    await flush();
    expect(posts[1].afterId).toBe(42);
  });

  it("starts over from card zero even when a cursor is saved", async () => {
    window.localStorage.setItem(CURSOR_KEY, JSON.stringify({ "all|all|new": 500 }));
    const posts: any[] = [];
    mockFetch([
      { method: "GET", match: API, respond: STATS },
      { method: "POST", match: API, respond: (call: FetchCall) => (posts.push(call.body), page({ done: true })) },
    ]);
    mount(<CardSourceExtractionPanel />);
    await flush();
    expect(bodyText()).toContain("Resume from card #500");
    await clickAsync(button("Start over"));
    await flush();
    expect(posts[0].afterId).toBe(0);
  });

  it("ignores a corrupt cursor store", async () => {
    window.localStorage.setItem(CURSOR_KEY, "{not json");
    mockFetch([{ method: "GET", match: API, respond: STATS }]);
    mount(<CardSourceExtractionPanel />);
    await flush();
    expect(bodyText()).not.toContain("Resume from card");
    expect(button("Extract original sources")).toBeTruthy();
  });

  it("retries transient failures with backoff, then recovers", async () => {
    const delays: number[] = [];
    const realSetTimeout = globalThis.setTimeout;
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, ms?: number, ...rest: unknown[]) => {
      if (ms && ms >= 2000) {
        delays.push(ms);
        return realSetTimeout(fn, 0);
      }
      return realSetTimeout(fn, ms, ...rest);
    }) as unknown as typeof setTimeout);
    let posts = 0;
    mockFetch([
      { method: "GET", match: API, respond: STATS },
      {
        method: "POST",
        match: API,
        respond: () => {
          posts += 1;
          if (posts === 1) return new Response("nope", { status: 502 });
          if (posts === 2) return jsonResponse({ details: "extractor busy" }, 503);
          return page({ done: true });
        },
      },
    ]);
    mount(<CardSourceExtractionPanel />);
    await flush();
    await clickAsync(button("Extract original sources"));
    await flush(10);
    expect(delays).toEqual([2000, 4000]);
    expect(posts).toBe(3);
    expect(bodyText()).not.toContain("retrying");
    expect(bodyText()).toContain("This run: 2 cards");
  });

  it("gives up after five consecutive failures and shows the error", async () => {
    const realSetTimeout = globalThis.setTimeout;
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, ms?: number, ...rest: unknown[]) =>
      ms && ms >= 2000 ? realSetTimeout(fn, 0) : realSetTimeout(fn, ms, ...rest)) as unknown as typeof setTimeout);
    const { calls } = mockFetch([
      { method: "GET", match: API, respond: STATS },
      { method: "POST", match: API, respond: { error: "kaput" }, status: 500 },
    ]);
    mount(<CardSourceExtractionPanel />);
    await flush();
    await clickAsync(button("Extract original sources"));
    await flush(15);
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(5);
    expect(bodyText()).toContain("kaput");
    expect(bodyText()).not.toContain("retrying");
    expect(button("Extract original sources")).toBeTruthy();
  });

  it("falls back to the HTTP status when an error response has no message", async () => {
    const realSetTimeout = globalThis.setTimeout;
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, ms?: number, ...rest: unknown[]) =>
      ms && ms >= 2000 ? realSetTimeout(fn, 0) : realSetTimeout(fn, ms, ...rest)) as unknown as typeof setTimeout);
    mockFetch([
      { method: "GET", match: API, respond: STATS },
      { method: "POST", match: API, respond: {}, status: 418 },
    ]);
    mount(<CardSourceExtractionPanel />);
    await flush();
    await clickAsync(button("Extract original sources"));
    await flush(15);
    expect(bodyText()).toContain("HTTP 418");
  });

  it("re-counts the chart every fifth page", async () => {
    let posts = 0;
    const { calls } = mockFetch([
      { method: "GET", match: API, respond: STATS },
      {
        method: "POST",
        match: API,
        respond: () => {
          posts += 1;
          return page({ done: posts === 6, nextAfterId: posts });
        },
      },
    ]);
    mount(<CardSourceExtractionPanel />);
    await flush();
    const before = calls.filter((c) => c.method === "GET").length;
    await clickAsync(button("Extract original sources"));
    await flush(10);
    // once at page 5 and once more when the run finishes
    expect(calls.filter((c) => c.method === "GET").length - before).toBe(2);
  });

  it("caps the recent-results list at twelve cards", async () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ cardId: 100 + i, status: "not_found", via: "", url: "", wordCount: 0, error: `miss ${i}` }));
    let posts = 0;
    mockFetch([
      { method: "GET", match: API, respond: STATS },
      { method: "POST", match: API, respond: () => (posts += 1, page({ done: posts === 2, results: many })) },
    ]);
    mount(<CardSourceExtractionPanel />);
    await flush();
    await clickAsync(button("Extract original sources"));
    await flush();
    expect(document.querySelectorAll("li")).toHaveLength(12);
    // newest page first, each page reversed
    expect(document.querySelector("li")!.textContent).toContain("miss 7");
  });
});
