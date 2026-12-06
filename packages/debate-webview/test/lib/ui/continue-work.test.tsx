/** @vitest-environment jsdom */
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import {
  ContinueWork,
  ContinueWorkStrip,
  RECENT_WORK_MANAGE_HREF,
  RECENT_WORK_URL,
  parseRecentWork,
  recentKindLabel,
  relativeTime,
  type RecentWorkItem,
} from "../../../src/lib/ui/features/ContinueWork";
import { cleanup, flush, installDomShims, mockFetch, mount } from "../../helpers/dom";

const NOW = Date.parse("2024-06-10T12:00:00.000Z");
const ITEMS: RecentWorkItem[] = [
  { id: 7, kind: "flows", title: "Octas flow", updatedAt: "2024-06-10T11:55:00.000Z", href: "/debate?flowId=7" },
  { id: 3, kind: "docs", title: "Aff case", updatedAt: "2024-06-08T12:00:00.000Z", href: "/reason-editor?doc=3" },
];

beforeAll(() => installDomShims());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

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
    const body = { items: [...ITEMS, { id: "x", kind: "docs", title: "t", updatedAt: "", href: "/" }, { id: 1, kind: "drills", title: "t", updatedAt: "", href: "/" }, { id: 2, kind: "docs", title: "t", updatedAt: "", href: null }, null] };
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

  it("renders one linked tile per item with its kind, title and age, plus a Manage link", () => {
    const html = renderToStaticMarkup(<ContinueWorkStrip items={ITEMS} now={NOW} />);
    // Heading is screen-reader only (no visible section label).
    expect(html).toMatch(/<h2[^>]*class="[^"]*sr-only[^"]*"[^>]*>Continue where you left off<\/h2>/);
    expect(html).not.toMatch(/text-sm font-semibold[^"]*"[^>]*>Continue where you left off/);
    expect(html).toContain("da-marquee");
    expect(html).toContain('href="/debate?flowId=7"');
    expect(html).toContain('href="/reason-editor?doc=3"');
    expect(html).toContain(recentKindLabel("flows"));
    expect(html).toContain("5 min ago");
    expect(html).toContain("2 days ago");
    expect(html).toContain(`href="${RECENT_WORK_MANAGE_HREF}"`);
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
});
