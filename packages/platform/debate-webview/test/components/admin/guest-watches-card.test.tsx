/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GuestWatchesCard } from "../../../src/components/admin/users/GuestWatchesCard";
import {
  bodyText,
  button,
  cleanup,
  flush,
  installDomShims,
  mockFetch,
  mount,
  selectOption,
} from "../../helpers/dom";

beforeAll(() => installDomShims());
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const daily = [
  { label: "2026-03-15", watches: 2 },
  { label: "2026-03-16", watches: 5 },
  { label: "2026-03-17", watches: 1 },
];

describe("GuestWatchesCard", () => {
  it("shows guest totals and a daily watches line chart", async () => {
    mockFetch([
      {
        method: "GET",
        match: "/api/admin/videos/guest-watches",
        respond: {
          totals: {
            totalWatches: 12,
            uniqueGuests: 3,
            uniqueVideos: 8,
            totalWatchSeconds: 7200,
          },
          daily,
          days: 30,
        },
      },
    ]);
    mount(<GuestWatchesCard />);
    await flush();
    expect(document.querySelector("[data-testid='guest-watches-card']")).not.toBeNull();
    expect(bodyText()).toContain("Guest video watches");
    expect(bodyText()).toContain("Users table above");
    expect(bodyText()).toContain("12");
    expect(bodyText()).toContain("3");
    expect(bodyText()).toContain("8");
    expect(bodyText()).toContain("Hours");
    expect(bodyText()).toContain("2.0");
    expect(document.querySelector("[data-testid='guest-watches-summary']")).not.toBeNull();
    expect(bodyText()).toContain("Latest");
    expect(bodyText()).toContain("Peak");
    expect(bodyText()).toContain("Average");
    expect(bodyText()).toContain("Active days");
    const svg = document.querySelector("svg[role=img]")!;
    expect(svg.getAttribute("aria-label")).toBe("Guest video watches per day");
    // One visible marker + one hit-target circle per point.
    expect(svg.querySelectorAll("circle")).toHaveLength(6);
    expect(svg.querySelector("polyline")!.getAttribute("points")!.split(" ")).toHaveLength(3);
    expect(svg.querySelector("path")).not.toBeNull();
    expect([...svg.querySelectorAll("title")].map((title) => title.textContent)).toEqual([
      "Mar 15, 2026: 2 watches",
      "Mar 16, 2026: 5 watches",
      "Mar 17, 2026: 1 watches",
    ]);
  });

  it("re-queries when the lookback window changes", async () => {
    const { calls } = mockFetch([
      {
        method: "GET",
        match: /\/api\/admin\/videos\/guest-watches/,
        respond: ({ url }: { url: string }) => ({
          totals: { totalWatches: 1, uniqueGuests: 1, uniqueVideos: 1, totalWatchSeconds: 0 },
          daily: [{ label: "2026-03-17", watches: 1 }],
          days: Number(new URL(url, "http://x").searchParams.get("days")),
        }),
      },
    ]);
    mount(<GuestWatchesCard />);
    await flush();
    expect(calls[0].url).toContain("days=30");

    selectOption(document.querySelector("[aria-label=Days]")!, "7 days");
    await flush();
    expect(calls[1].url).toContain("days=7");
  });

  it("says so when there are no guest watches yet", async () => {
    mockFetch([
      {
        method: "GET",
        match: "/api/admin/videos/guest-watches",
        respond: {
          totals: { totalWatches: 0, uniqueGuests: 0, uniqueVideos: 0, totalWatchSeconds: 0 },
          daily: [
            { label: "2026-03-16", watches: 0 },
            { label: "2026-03-17", watches: 0 },
          ],
          days: 30,
        },
      },
    ]);
    mount(<GuestWatchesCard />);
    await flush();
    expect(bodyText()).toContain("No guest watches recorded yet.");
    expect(document.querySelector("svg[role=img]")).toBeNull();
  });

  it("surfaces a load error", async () => {
    mockFetch([
      { method: "GET", match: "/api/admin/videos/guest-watches", respond: { error: "Forbidden" }, status: 403 },
    ]);
    mount(<GuestWatchesCard />);
    await flush();
    expect(bodyText()).toContain("Forbidden");
  });

  it("reloads on Refresh", async () => {
    const { calls } = mockFetch([
      {
        method: "GET",
        match: /\/api\/admin\/videos\/guest-watches/,
        respond: {
          totals: { totalWatches: 1, uniqueGuests: 1, uniqueVideos: 1, totalWatchSeconds: 0 },
          daily: [{ label: "2026-03-17", watches: 1 }],
          days: 30,
        },
      },
    ]);
    mount(<GuestWatchesCard />);
    await flush();
    expect(calls).toHaveLength(1);
    button("Refresh").click();
    await flush();
    expect(calls).toHaveLength(2);
  });
});
