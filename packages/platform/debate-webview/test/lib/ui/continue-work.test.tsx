/** @vitest-environment jsdom */
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import {
  ContinueWork,
  ContinueWorkStrip,
  RECENT_WORK_URL,
  parseRecentWork,
  recentKindLabel,
  relativeTime,
  type RecentWorkItem,
} from "../../../src/lib/ui/features/ContinueWork";
import { RECENT_WORK_REFRESH_MIN_MS } from "../../../src/lib/ui/features/recent-work";
import { cleanup, flush, installDomShims, jsonResponse, mockFetch, mount } from "../../helpers/dom";

const NOW = Date.parse("2024-06-10T12:00:00.000Z");
const ITEMS: RecentWorkItem[] = [
  { id: 7, kind: "flows", title: "Octas flow", updatedAt: "2024-06-10T11:55:00.000Z", href: "/debate?flowId=7" },
  { id: 3, kind: "docs", title: "Aff case", updatedAt: "2024-06-08T12:00:00.000Z", href: "/reason-editor?doc=3" },
];

beforeAll(() => installDomShims());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  setVisibility("visible");
});

/** jsdom's `document.visibilityState` is read-only; shadow it on the instance. */
function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
}

/** Shows the tab again at `at` ms (Date.now), firing `visibilitychange`. */
async function showTabAt(at: number) {
  vi.spyOn(Date, "now").mockReturnValue(at);
  setVisibility("visible");
  document.dispatchEvent(new Event("visibilitychange"));
  await flush();
}

/** Focuses the window at `at` ms (Date.now) without changing visibility, as a side-by-side window does. */
async function focusWindowAt(at: number) {
  vi.spyOn(Date, "now").mockReturnValue(at);
  window.dispatchEvent(new Event("focus"));
  await flush();
}

function tileTitles(): string[] {
  return Array.from(document.querySelectorAll<HTMLAnchorElement>('[data-testid="continue-work"] .da-marquee-track > a')).map(
    (a) => a.title,
  );
}

const NEWER: RecentWorkItem = {
  id: 11,
  kind: "rounds",
  title: "Semis round",
  updatedAt: "2024-06-10T11:59:00.000Z",
  href: "/debate?roundId=11",
};

describe("relativeTime", () => {
  it("covers minutes, hours, yesterday, days and falls back to a date", () => {
    expect(relativeTime("2024-06-10T12:00:00.000Z", NOW)).toBe("just now");
    expect(relativeTime("2024-06-10T11:55:00.000Z", NOW)).toBe("5 min ago");
    expect(relativeTime("2024-06-10T09:00:00.000Z", NOW)).toBe("3 h ago");
    expect(relativeTime("2024-06-09T10:00:00.000Z", NOW)).toBe("yesterday");
    expect(relativeTime("2024-06-06T12:00:00.000Z", NOW)).toBe("4 days ago");
    expect(relativeTime("2024-01-01T12:00:00.000Z", NOW)).toMatch(/2024/);
  });

  it("treats future timestamps as just now and bad input as blank", () => {
    expect(relativeTime("2024-06-11T00:00:00.000Z", NOW)).toBe("just now");
    expect(relativeTime("not a date", NOW)).toBe("");
  });
});

describe("parseRecentWork", () => {
  it("keeps well-formed items and drops malformed ones", () => {
    const body = { items: [...ITEMS, { id: "x", kind: "docs", title: "t", updatedAt: "", href: "/" }, { id: 1, kind: "toolRecords", title: "t", updatedAt: "", href: "/" }, { id: 2, kind: "docs", title: "t", updatedAt: "", href: null }, null] };
    expect(parseRecentWork(body)).toEqual(ITEMS);
  });

  it("returns nothing for a non-object or missing items", () => {
    expect(parseRecentWork(null)).toEqual([]);
    expect(parseRecentWork({ error: "nope" })).toEqual([]);
  });
});

describe("ContinueWorkStrip", () => {
  it("renders nothing for an empty list", () => {
    expect(renderToStaticMarkup(<ContinueWorkStrip items={[]} />)).toBe("");
  });

  it("renders one linked tile per item with its kind and title", () => {
    const html = renderToStaticMarkup(<ContinueWorkStrip items={ITEMS} now={NOW} />);
    // The section is named for screen readers only; there is no visible label or heading.
    expect(html).toContain('aria-label="Continue where you left off"');
    expect(html).not.toMatch(/>Continue where you left off</);
    expect(html).toContain("da-marquee");
    expect(html).toContain('href="/debate?flowId=7"');
    expect(html).toContain('href="/reason-editor?doc=3"');
    expect(html).toContain(recentKindLabel("flows"));
    expect(html).toContain("Octas flow");
    expect(html).toContain("Aff case");
    expect(html).not.toContain("5 min ago");
    expect(html).not.toContain("2 days ago");
  });

  it("auto-scrolls tiles in a marquee (children drawn twice for the loop)", () => {
    const html = renderToStaticMarkup(<ContinueWorkStrip items={ITEMS} now={NOW} />);
    expect(html).toContain("da-marquee-track");
    // Marquee duplicates the track so the loop can wrap; two Aff case links.
    expect(html.match(/href="\/reason-editor\?doc=3"/g)?.length).toBe(2);
  });

  it("labels every kind", () => {
    expect([recentKindLabel("docs"), recentKindLabel("flows"), recentKindLabel("rounds"), recentKindLabel("practiceRounds")]).toEqual(["Doc", "Flow", "Round", "vs AI"]);
  });
});

describe("ContinueWork", () => {
  it("fetches the recent feed and shows the tiles", async () => {
    const { calls } = mockFetch([{ match: "saved-data/recent", respond: { items: ITEMS } }]);
    mount(<ContinueWork />);
    await flush();
    expect(calls[0].url).toBe(RECENT_WORK_URL);
    expect(document.querySelector('[data-testid="continue-work"]')).not.toBeNull();
    expect(document.querySelectorAll('[data-testid="continue-work"] .da-marquee-track a')).toHaveLength(4);
  });

  it("stays hidden when signed out", async () => {
    mockFetch([{ match: "saved-data/recent", respond: { error: "Sign in" }, status: 401 }]);
    mount(<ContinueWork />);
    await flush();
    expect(document.querySelector('[data-testid="continue-work"]')).toBeNull();
  });

  it("stays hidden when the fetch rejects", async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    mount(<ContinueWork />);
    await flush();
    expect(document.querySelector('[data-testid="continue-work"]')).toBeNull();
  });

  it("reloads when the tab is shown again, so work saved in another tab appears", async () => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    let feed: RecentWorkItem[] = ITEMS;
    const { calls } = mockFetch([{ match: "saved-data/recent", respond: () => ({ items: feed }) }]);
    mount(<ContinueWork />);
    await flush();
    expect(tileTitles()).toEqual(["Octas flow", "Aff case"]);

    feed = [NEWER, ...ITEMS];
    setVisibility("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    await flush();
    expect(calls).toHaveLength(1);

    await showTabAt(NOW + RECENT_WORK_REFRESH_MIN_MS);
    expect(calls).toHaveLength(2);
    expect(calls[1].url).toBe(RECENT_WORK_URL);
    expect(tileTitles()).toEqual(["Semis round", "Octas flow", "Aff case"]);
  });

  it("doesn't refetch when the tab comes back within the minimum gap", async () => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    const { calls } = mockFetch([{ match: "saved-data/recent", respond: { items: ITEMS } }]);
    mount(<ContinueWork />);
    await flush();
    await showTabAt(NOW + RECENT_WORK_REFRESH_MIN_MS - 1);
    expect(calls).toHaveLength(1);
    await showTabAt(NOW + RECENT_WORK_REFRESH_MIN_MS);
    expect(calls).toHaveLength(2);
    // The gap restarts from the last load.
    await showTabAt(NOW + RECENT_WORK_REFRESH_MIN_MS + 1_000);
    expect(calls).toHaveLength(2);
  });

  it("keeps the tiles when a refresh fails, and hides them once signed out", async () => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    let answer: () => Response | Promise<Response> = () => jsonResponse({ items: ITEMS });
    globalThis.fetch = vi.fn(async () => answer()) as unknown as typeof fetch;
    mount(<ContinueWork />);
    await flush();
    expect(tileTitles()).toHaveLength(2);

    answer = () => jsonResponse({ error: "boom" }, 500);
    await showTabAt(NOW + RECENT_WORK_REFRESH_MIN_MS);
    expect(tileTitles()).toEqual(["Octas flow", "Aff case"]);

    answer = () => {
      throw new Error("offline");
    };
    await showTabAt(NOW + 2 * RECENT_WORK_REFRESH_MIN_MS);
    expect(tileTitles()).toEqual(["Octas flow", "Aff case"]);

    answer = () => jsonResponse({ error: "Sign in" }, 401);
    await showTabAt(NOW + 3 * RECENT_WORK_REFRESH_MIN_MS);
    expect(document.querySelector('[data-testid="continue-work"]')).toBeNull();
  });

  it("lets only the newest request update the tiles and aborts the one it replaces", async () => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    const pending: Array<{ signal?: AbortSignal | null; resolve: (r: Response) => void }> = [];
    globalThis.fetch = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((resolve) => {
          pending.push({ signal: init?.signal, resolve });
        }),
    ) as unknown as typeof fetch;
    mount(<ContinueWork />);
    await flush();
    await showTabAt(NOW + RECENT_WORK_REFRESH_MIN_MS);
    expect(pending).toHaveLength(2);
    expect(pending[0].signal?.aborted).toBe(true);
    expect(pending[1].signal?.aborted).toBe(false);

    pending[1].resolve(jsonResponse({ items: [NEWER] }));
    await flush();
    pending[0].resolve(jsonResponse({ items: ITEMS }));
    await flush();
    expect(tileTitles()).toEqual(["Semis round"]);
  });

  it("reloads when its window regains focus, so work saved in a side-by-side window appears", async () => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    let feed: RecentWorkItem[] = ITEMS;
    const { calls } = mockFetch([{ match: "saved-data/recent", respond: () => ({ items: feed }) }]);
    mount(<ContinueWork />);
    await flush();
    expect(tileTitles()).toEqual(["Octas flow", "Aff case"]);

    feed = [NEWER, ...ITEMS];
    await focusWindowAt(NOW + RECENT_WORK_REFRESH_MIN_MS - 1);
    expect(calls).toHaveLength(1);
    await focusWindowAt(NOW + RECENT_WORK_REFRESH_MIN_MS);
    expect(calls).toHaveLength(2);
    expect(calls[1].url).toBe(RECENT_WORK_URL);
    expect(tileTitles()).toEqual(["Semis round", "Octas flow", "Aff case"]);
  });

  it("ignores focus while the page is hidden", async () => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    const { calls } = mockFetch([{ match: "saved-data/recent", respond: { items: ITEMS } }]);
    mount(<ContinueWork />);
    await flush();
    setVisibility("hidden");
    await focusWindowAt(NOW + RECENT_WORK_REFRESH_MIN_MS);
    expect(calls).toHaveLength(1);
  });

  it("loads once when showing the tab fires both visibilitychange and focus", async () => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    const { calls } = mockFetch([{ match: "saved-data/recent", respond: { items: ITEMS } }]);
    mount(<ContinueWork />);
    await flush();
    await showTabAt(NOW + RECENT_WORK_REFRESH_MIN_MS);
    await focusWindowAt(NOW + RECENT_WORK_REFRESH_MIN_MS + 5);
    expect(calls).toHaveLength(2);
  });

  it("stops listening and aborts its request when unmounted", async () => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    let signal: AbortSignal | null | undefined;
    const fetchMock = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>(() => {
          signal = init?.signal;
        }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    mount(<ContinueWork />);
    await flush();
    cleanup();
    expect(signal?.aborted).toBe(true);
    await showTabAt(NOW + RECENT_WORK_REFRESH_MIN_MS);
    await focusWindowAt(NOW + 2 * RECENT_WORK_REFRESH_MIN_MS);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
