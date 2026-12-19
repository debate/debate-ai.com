/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { AdminDashboard } from "../../../src/components/admin/AdminDashboard";
import { resetAdminUserCountCache } from "../../../src/lib/admin/use-admin-user-count";
import {
  bodyText,
  button,
  change,
  cleanup,
  click,
  clickAsync,
  flush,
  installDomShims,
  mockFetch,
  mount,
  type FetchCall,
  type Route,
} from "../../helpers/dom";

// The real reader fetches the article from qwksearch; the dashboard only has
// to open it on the right URL and close it again.
vi.mock("@debate-ai/research-evidence", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/research-evidence")>()),
  SourceArticlePanel: ({ url, onClose }: { url: string; onClose: () => void }) => (
    <div data-testid="reader-panel">
      Reader for {url}
      <button onClick={onClose}>Close reader</button>
    </div>
  ),
}));

let observers: Array<{ callback: IntersectionObserverCallback; observed: Element[] }> = [];

beforeAll(() => {
  installDomShims();
  globalThis.IntersectionObserver = class {
    observed: Element[] = [];
    constructor(public callback: IntersectionObserverCallback) {
      observers.push(this);
    }
    observe(el: Element) {
      this.observed.push(el);
    }
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  } as unknown as typeof IntersectionObserver;
});
beforeEach(() => {
  resetAdminUserCountCache();
  observers = [];
  window.history.replaceState(null, "", "/admin");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const nav = () => document.querySelector<HTMLElement>("nav[aria-label='Admin sections']")!;
const SECTION_OF_TAB: Record<string, string> = {
  Overview: "Overview",
  "Round queue": "Videos",
  "Video library": "Videos",
  "Incomplete videos": "Videos",
  "YouTube sync": "Videos",
  "Topic starters": "Debate cards",
  Topics: "Debate cards",
  "Speech AI": "Videos",
  "Reference text": "Debate cards",
  "Docs edits": "Debate cards",
  Duplicates: "Debate cards",
  "Card sources": "Debate cards",
  "URL Detection": "Debate cards",
  Imports: "Debate cards",
  Buyers: "Customers",
  "Deletion requests": "Customers",
  Feedback: "Customers",
  "Service logins": "Debate cards",
  Environment: "Config",
  Site: "Config",
  Stripe: "Config",
  "API limits": "Config",
  "Rate limits": "Config",
  "Backups & exports": "Backups",
  "Video Sheets": "Backups",
};
const sectionNames = () => [...nav().querySelectorAll("button")].map((b) => b.textContent);
const groups = () =>
  [...nav().querySelectorAll<HTMLElement>("[role='group']")].map((group) => ({
    name: document.getElementById(group.getAttribute("aria-labelledby")!)!.textContent,
    sections: [...group.querySelectorAll("button")].map((b) => b.textContent),
  }));
const tabList = () => document.querySelector<HTMLElement>("[role='tablist']");
const tabNames = () => [...(tabList()?.querySelectorAll("[role='tab']") ?? [])].map((t) => t.textContent);
const tab = (name: string) =>
  [...document.querySelectorAll<HTMLElement>("[role='tab']")].find((t) => t.textContent === name)!;
/** Radix tabs select on mouse down (a bare `.click()` does not). */
const selectTab = async (name: string) => {
  act(() => {
    tab(name).dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
  });
  await flush();
};
const openTab = async (name: string) => {
  const section = SECTION_OF_TAB[name];
  if (!section) return clickAsync(button(name, nav()));
  if (button(section, nav()).getAttribute("aria-current") !== "page") await clickAsync(button(section, nav()));
  // Single-tab sections render the panel with no internal tab bar.
  if (!tabList()) return;
  await selectTab(name);
};

function queueVideo(id: string, overrides: Record<string, unknown> = {}) {
  return { id, title: `Round ${id}`, publishedAt: "2024-05-01", channel: "Chan", views: 1234, style: 2, tournament: "TOC", ...overrides };
}

/** Status endpoints every admin load hits, plus whatever the test adds first. */
function adminRoutes(extra: Route[] = []) {
  return mockFetch([
    // Must precede any `/api/admin/overview` stub — string match is substring.
    {
      method: "GET",
      match: "/api/admin/overview-estimates",
      respond: {
        generatedAt: "2026-12-15T00:00:00.000Z",
        seasonLabel: "2026–27",
        metrics: [
          {
            key: "tournamentsSeason",
            label: "Tournaments / season",
            value: 2,
            period: "2026–27",
            source: "measured",
            description: "Hosted tournaments this season.",
          },
        ],
      },
    },
    ...extra,
    // Overview is the admin home — these fire on every admin mount with no hash.
    {
      method: "GET",
      match: "/api/admin/users?",
      respond: {
        users: [],
        page: 1,
        limit: 1,
        pageCount: 1,
        matchedUsers: 0,
        totals: { users: 10, sessions: 2, activity: 3 },
      },
    },
    { method: "GET", match: "/api/admin/amplitude/monthly-users", respond: { points: [] } },
    {
      method: "GET",
      match: "/api/admin/table-export",
      respond: { formats: ["csv", "json"], groups: [{ key: "videos", label: "Videos", tables: [{ name: "videos", rows: 1234 }] }] },
    },
    {
      method: "GET",
      match: "/api/admin/video-index-sheets",
      respond: {
        configured: false,
        emailSet: false,
        privateKeySet: false,
        spreadsheetId: null,
        spreadsheetUrl: null,
      },
    },
    { method: "GET", match: "/api/admin/youtube/resync", respond: { runs: [{ id: 1, status: "success", triggeredBy: "cron", channelsSynced: 4, videosUpserted: 20, error: null }] } },
    { method: "GET", match: "/api/admin/videos/view-counts", respond: { publishedVideos: 100, queuedVideos: 23 } },
    {
      method: "GET",
      match: "/api/admin/videos/durations",
      respond: { videos: 10, withDuration: 8, withoutDuration: 2, publishedSeconds: 7200, queuedSeconds: 1800, totalSeconds: 9000 },
    },
    { method: "GET", match: "/api/admin/videos/seed", respond: { rows: 0, lastSeededAt: null, servingFrom: "json" } },
    {
      method: "GET",
      match: "/api/admin/youtube/videos?",
      respond: { videos: [queueVideo("aaa"), queueVideo("bbb", { style: 99, tournament: null })], nextCursor: "c2" },
    },
  ]);
}

describe("AdminDashboard", () => {
  it("opens on Overview, groups the sections under two headings and mirrors the tab into the hash", async () => {
    adminRoutes();
    mount(<AdminDashboard />);
    await flush();
    // The sidebar no longer carries an "Admin" heading and intro (removed in 879e2737); it opens on the section nav.
    expect(document.querySelector("aside h1")).toBeNull();
    expect(bodyText()).not.toContain("Accounts, videos, the debate card library and imports");
    expect(window.location.hash).toBe("#overview");
    expect(button("Overview", nav()).getAttribute("aria-current")).toBe("page");
    expect(document.querySelector("[data-testid='admin-overview']")).not.toBeNull();
    expect(bodyText()).toContain("Daily users");
    expect(sectionNames()).toEqual([
      "Overview",
      "Videos",
      "Debate cards",
      "Customers",
      "Users",
      "Emails",
      "Config",
      "Backups",
    ]);
    expect(groups()).toEqual([
      { name: "Debate specifics", sections: ["Overview", "Videos", "Debate cards", "Customers"] },
      { name: "General site admin", sections: ["Users", "Emails", "Config", "Backups"] },
    ]);

    await openTab("Backups & exports");
    expect(button("Backups", nav()).getAttribute("aria-current")).toBe("page");
    expect(tabNames()).toEqual(["Backups & exports", "Video Sheets"]);
    expect(window.location.hash).toBe("#backups/backups");
    expect(bodyText()).toContain("SQL backup");
    expect(bodyText()).toContain("Export tables");
    expect(bodyText()).toContain("videos");
    expect(bodyText()).toContain("1,234 rows");
    await selectTab("Video Sheets");
    expect(window.location.hash).toBe("#backups/video-sheets");
    expect(bodyText()).toContain("Video index → Google Sheets");
  });

  it("opens moderators on the Round queue because Overview is admin-only", async () => {
    adminRoutes();
    mount(<AdminDashboard isAdmin={false} />);
    await flush();
    expect(window.location.hash).toBe("#videos/queue");
    expect(button("Videos", nav()).getAttribute("aria-current")).toBe("page");
    expect(sectionNames()).not.toContain("Overview");
  });

  it("shows the total user count beside Users in the nav, for admins only", async () => {
    const overview: Route = {
      method: "GET",
      match: "/api/admin/overview",
      respond: { stats: { users: 1249, sessions: 3, files: 4, publishedVideos: 5, stagedVideos: 6 }, recentUsers: [] },
    };
    const { calls } = adminRoutes([
      overview,
      {
        method: "GET",
        match: "/api/admin/users?",
        respond: { users: [], page: 1, limit: 1, pageCount: 1, matchedUsers: 0, totals: { users: 1249 } },
      },
      { method: "GET", match: "/api/admin/amplitude/monthly-users", respond: { points: [] } },
    ]);
    mount(<AdminDashboard />);
    await flush();
    expect(button("Users", nav()).textContent).toBe("Users1,249");
    expect(nav().querySelectorAll("[data-testid='user-count-badge']")).toHaveLength(1);
    expect(calls.filter((c) => /\/api\/admin\/overview(?:\?|$)/.test(c.url))).toHaveLength(1);
    cleanup();

    resetAdminUserCountCache();
    const moderator = adminRoutes([overview]);
    mount(<AdminDashboard isAdmin={false} />);
    await flush();
    expect(button("Users", nav()).textContent).toBe("Users");
    expect(moderator.calls.some((c) => /\/api\/admin\/overview(?:\?|$)/.test(c.url))).toBe(false);
  });

  it("boosts the nav user count when preview=1", async () => {
    const { boostPreviewStat } = await import("../../../src/lib/admin/preview-stats");
    window.history.replaceState(null, "", "/admin?preview=1");
    adminRoutes([
      {
        method: "GET",
        match: "/api/admin/overview",
        respond: { stats: { users: 50, sessions: 1, files: 1, publishedVideos: 1, stagedVideos: 1 }, recentUsers: [] },
      },
      {
        method: "GET",
        match: "/api/admin/users?",
        respond: { users: [], page: 1, limit: 1, pageCount: 1, matchedUsers: 0, totals: { users: 50 } },
      },
      { method: "GET", match: "/api/admin/amplitude/monthly-users", respond: { points: [] } },
    ]);
    mount(<AdminDashboard />);
    await flush();
    expect(button("Users", nav()).textContent).toBe(`Users${boostPreviewStat(50, true).toLocaleString()}`);
  });

  it("leaves the Users entry without a badge when the count request fails", async () => {
    adminRoutes([
      { method: "GET", match: "/api/admin/overview", respond: { error: "boom" }, status: 500 },
      {
        method: "GET",
        match: "/api/admin/users?",
        respond: { users: [], page: 1, limit: 1, pageCount: 1, matchedUsers: 0, totals: {} },
      },
      { method: "GET", match: "/api/admin/amplitude/monthly-users", respond: { points: [] } },
    ]);
    mount(<AdminDashboard />);
    await flush();
    expect(button("Users", nav()).textContent).toBe("Users");
    expect(document.querySelector("[data-testid='user-count-badge']")).toBeNull();
  });

  it("follows the URL hash, including later hash changes", async () => {
    adminRoutes();
    window.history.replaceState(null, "", "/admin#cards");
    mount(<AdminDashboard />);
    await flush();
    // #cards defaults to the first Debate-cards tab (Duplicates after #2620).
    expect(bodyText()).toContain("Near-duplicate buckets");

    window.history.replaceState(null, "", "/admin#imports");
    act(() => {
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await flush();
    expect(window.location.hash).toBe("#cards/imports");
    expect(bodyText()).toContain("Scrape openCaselist speech docs");
    // The openCaselist sync lives in the Topic starters section.
    expect(bodyText()).not.toContain("Sync Topic Starters from openCaselist");
  });

  it("puts the openCaselist sync in the Topic starters section, for admins only", async () => {
    const routes = [
      { method: "GET", match: "/api/admin/topic-starters/changes", respond: { changes: [] } },
      { method: "GET", match: "/api/admin/topic-starters", respond: { items: [] } },
    ];
    adminRoutes(routes);
    window.history.replaceState(null, "", "/admin#topic-starters");
    mount(<AdminDashboard />);
    await flush();
    expect(bodyText()).toContain("Changes waiting for approval");
    expect(bodyText()).toContain("Public Topic Starters");
    expect(bodyText()).toContain("Sync Topic Starters from openCaselist");
    cleanup();

    adminRoutes(routes);
    mount(<AdminDashboard isAdmin={false} />);
    await flush();
    expect(bodyText()).toContain("Public Topic Starters");
    expect(bodyText()).not.toContain("Sync Topic Starters from openCaselist");
  });

  it("lists buyers with their plan, top-ups and file purchases", async () => {
    adminRoutes([
      {
        method: "GET",
        match: "/api/admin/buyers",
        respond: {
          buyers: [
            {
              userId: "u1",
              name: "Pat Coach",
              email: "pat@example.com",
              plan: "Debate AI Research Team",
              status: "active",
              activeSubscription: true,
              currentPeriodEnd: "2026-12-01T00:00:00.000Z",
              cancelAtPeriodEnd: true,
              topUpCents: 0,
              filesBought: 0,
              fileSpendCents: 0,
              lastPurchaseAt: "2026-03-01T00:00:00.000Z",
            },
            {
              userId: "u2",
              name: "Sam Debater",
              email: "sam@example.com",
              plan: null,
              status: null,
              activeSubscription: false,
              currentPeriodEnd: null,
              cancelAtPeriodEnd: false,
              topUpCents: 3000,
              filesBought: 2,
              fileSpendCents: 450,
              lastPurchaseAt: "2026-05-02T00:00:00.000Z",
            },
          ],
          totals: { buyers: 2, activeSubscribers: 1, monthlyRecurringCents: 4900, topUpCents: 3000, filesSold: 2, fileSalesCents: 450 },
        },
      },
    ]);
    window.history.replaceState(null, "", "/admin#buyers");
    mount(<AdminDashboard />);
    await flush();
    const text = bodyText();
    expect(text).toContain("Active subscribers");
    expect(text).toContain("$49.00 / month");
    expect(text).toContain("Pat Coach");
    expect(text).toContain("Debate AI Research Team");
    expect(text).toContain("canceling");
    expect(text).toContain("$30.00");
    expect(text).toContain("2 · $4.50");

    await clickAsync(button("Subscribers"));
    expect(bodyText()).toContain("Pat Coach");
    expect(bodyText()).not.toContain("Sam Debater");
  });

  it("works the deletion request queue: mark done with a note, then reopen", async () => {
    const { calls } = adminRoutes([
      {
        method: "GET",
        match: "/api/admin/deletion-requests",
        respond: {
          requests: [
            {
              id: 7,
              userId: "u1",
              name: "Pat Coach",
              email: "pat@example.com",
              scope: "part",
              categories: ["flows", "comments"],
              details: "Only the 2025 flows",
              status: "pending",
              createdAt: "2026-11-01T00:00:00.000Z",
            },
            {
              id: 3,
              userId: "u2",
              name: "Sam Debater",
              email: "sam@example.com",
              scope: "all",
              categories: [],
              details: "",
              status: "done",
              createdAt: "2026-10-01T00:00:00.000Z",
            },
          ],
        },
      },
      {
        method: "PATCH",
        match: "/api/admin/deletion-requests",
        respond: (call: FetchCall) => ({ request: { id: (call.body as { id: number }).id, status: (call.body as { status: string }).status } }),
      },
    ]);
    window.history.replaceState(null, "", "/admin#deletion-requests");
    mount(<AdminDashboard />);
    await flush();
    let text = bodyText();
    expect(text).toContain("Pending (1)");
    expect(text).toContain("Pat Coach");
    expect(text).toContain("Flows and round data, Comments and forum posts");
    expect(text).toContain("Only the 2025 flows");
    // Worked requests are hidden until "All".
    expect(text).not.toContain("Sam Debater");

    change(document.querySelector<HTMLInputElement>("input[aria-label='Note to Pat Coach']")!, "Removed.");
    await clickAsync(button("Mark done"));
    expect(calls.find((c) => c.method === "PATCH")!.body).toEqual({ id: 7, status: "done", note: "Removed." });
    text = bodyText();
    expect(text).toContain("Pending (0)");
    expect(text).toContain("No pending deletion requests.");

    await clickAsync(button("All"));
    expect(bodyText()).toContain("Sam Debater");
    expect(bodyText()).toContain("Everything");
    const reopen = document.querySelector<HTMLElement>("[data-request-id='7']")!;
    await clickAsync(button("Reopen", reopen));
    expect(calls.filter((c) => c.method === "PATCH").at(-1)!.body).toEqual({ id: 7, status: "pending", note: "" });
    expect(bodyText()).toContain("Pending (1)");
  });

  it("shows moderators only the content sections", async () => {
    const { calls } = adminRoutes();
    mount(<AdminDashboard isAdmin={false} />);
    await flush();
    expect(document.querySelector("aside h1")).toBeNull();
    expect(sectionNames()).toEqual(["Videos", "Debate cards", "Users"]);
    expect(groups()).toEqual([
      { name: "Debate specifics", sections: ["Videos", "Debate cards"] },
      { name: "General site admin", sections: ["Users"] },
    ]);
    await clickAsync(button("Videos", nav()));
    expect(tabNames()).toEqual(["Round queue", "Video library", "Incomplete videos", "YouTube sync"]);
    await clickAsync(button("Debate cards", nav()));
    expect(tabNames()).toEqual([
      "Topic starters",
      "Reference text",
      "Docs edits",
      "Synergy MDX",
      "Paper concert",
      "Authors URL audit",
      "Authors Shared Cites",
    ]);
    await clickAsync(button("Videos", nav()));
    expect(calls.some((c) => c.url.includes("/resync"))).toBe(false);
    expect(bodyText()).toContain("Queued rounds waiting to be published");

    await openTab("Video library");
    expect(bodyText()).toContain("Reports & takedowns");
  });

  it("puts school claims at the bottom of Users, and old School claims links open it there", async () => {
    adminRoutes([
      { method: "GET", match: "/api/admin/school-claims", respond: { claims: [] } },
      { method: "GET", match: "/api/admin/users", respond: { error: "nope" }, status: 500 },
      { method: "GET", match: "/api/admin/moderators", respond: { admins: [], moderators: [] } },
      {
        method: "GET",
        match: "/api/admin/videos/guest-watches",
        respond: {
          totals: { totalWatches: 0, uniqueGuests: 0, uniqueVideos: 0, totalWatchSeconds: 0 },
          daily: [],
          days: 30,
        },
      },
      {
        method: "GET",
        match: "/api/admin/debater-level/activity",
        respond: { activityKinds: [], debaters: [] },
      },
    ]);
    window.history.replaceState(null, "", "/admin#schools");
    mount(<AdminDashboard />);
    await flush();
    expect(window.location.hash).toBe("#users");
    expect(button("Users", nav()).getAttribute("aria-current")).toBe("page");
    expect(sectionNames()).not.toContain("School claims");
    const section = document.querySelector("section")!;
    const claims = document.getElementById("school-claims")!;
    expect(claims.textContent).toContain("School claims");
    expect(section.lastElementChild).toBe(claims);
    // Amplitude daily-users chart lives on Overview now; Users keeps the usage strip + other cards.
    expect(bodyText()).not.toContain("Daily users");
    expect(bodyText()).toContain("Guest video watches");
    expect(bodyText()).toContain("Debater Level activity");
    expect(document.querySelector("[data-testid='usage-summary-tiles']")).not.toBeNull();
    const cardTitles = Array.from(
      section.querySelectorAll('[data-slot="card-title"]'),
    ).map((el) => el.textContent ?? "");
    // Guest watches sits below the Users table (and Debater Level), above Moderators.
    expect(cardTitles.indexOf("Debater Level activity")).toBeLessThan(
      cardTitles.indexOf("Guest video watches"),
    );
    const usageTiles = document.querySelector("[data-testid='usage-summary-tiles']")!;
    const guestCard = document.querySelector("[data-testid='guest-watches-card']")!;
    expect(usageTiles.compareDocumentPosition(guestCard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const usersHeading = Array.from(section.querySelectorAll("h2, h3, [data-slot='card-title']")).find(
      (el) => /users/i.test(el.textContent ?? "") && el.textContent !== "Guest video watches",
    );
    // Prefer the Users table card when present; otherwise ensure guest follows Debater Level.
    const debaterTitle = Array.from(
      section.querySelectorAll('[data-slot="card-title"]'),
    ).find((el) => el.textContent === "Debater Level activity")!;
    expect(
      debaterTitle.compareDocumentPosition(guestCard) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    if (usersHeading) {
      expect(
        usersHeading.compareDocumentPosition(guestCard) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
    expect(
      guestCard.compareDocumentPosition(claims) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows moderators only the school claims under Users", async () => {
    const { calls } = adminRoutes([{ method: "GET", match: "/api/admin/school-claims", respond: { claims: [] } }]);
    window.history.replaceState(null, "", "/admin#users");
    mount(<AdminDashboard isAdmin={false} />);
    await flush();
    expect(bodyText()).toContain("Coaches and administrators claiming a school's page");
    expect(document.getElementById("school-claims")).not.toBeNull();
    expect(calls.some((c) => c.url.includes("/api/admin/users"))).toBe(false);
    expect(calls.some((c) => c.url.includes("/api/admin/moderators"))).toBe(false);
    expect(sectionNames()).not.toContain("Overview");
    expect(bodyText()).not.toContain("Daily users");
    expect(bodyText()).not.toContain("Guest video watches");
    expect(bodyText()).not.toContain("Debater Level activity");
    expect(calls.some((c) => c.url.includes("/api/admin/amplitude"))).toBe(false);
    expect(calls.some((c) => c.url.includes("/api/admin/videos/guest-watches"))).toBe(false);
    expect(calls.some((c) => c.url.includes("/api/admin/debater-level/activity"))).toBe(false);
  });

  it("gives moderators the YouTube channel sync but not the other YouTube jobs", async () => {
    const { calls } = adminRoutes([
      { method: "GET", match: "/api/admin/youtube/channels", respond: { channels: [] } },
    ]);
    window.history.replaceState(null, "", "/admin#youtube");
    mount(<AdminDashboard isAdmin={false} />);
    await flush();
    const text = bodyText();
    expect(text).toContain("Resync YouTube rounds");
    expect(text).toContain("Subscribed YouTube channels");
    expect(text).not.toContain("Resync video view counts");
    expect(text).not.toContain("Seed videos");
    expect(calls.some((c) => c.url.includes("/api/admin/youtube/resync"))).toBe(true);
    expect(calls.some((c) => c.url.includes("/api/admin/videos/"))).toBe(false);
  });

  it("renders the round queue and publishes, deletes and pages through it", async () => {
    const { calls } = adminRoutes([
      { method: "POST", match: "/api/admin/youtube/videos/aaa", respond: { ok: true } },
      { method: "DELETE", match: "/api/admin/youtube/videos/bbb", respond: { error: "Delete refused" }, status: 500 },
      { method: "GET", match: "cursor=c2", respond: { videos: [queueVideo("ccc")], nextCursor: null } },
    ]);
    mount(<AdminDashboard />);
    await flush();
    await openTab("Round queue");
    let text = bodyText();
    expect(text).toContain("Round aaa");
    expect(text).toContain("PF");
    expect(text).toContain("Unknown");
    expect(text).toContain("1.2k views");

    // Scrolling the sentinel into view loads the next page.
    const observer = observers.at(-1)!;
    await act(async () => {
      observer.callback([{ isIntersecting: true } as IntersectionObserverEntry], observer as unknown as IntersectionObserver);
    });
    await flush();
    expect(calls.some((c) => c.url === "/api/admin/youtube/videos?cursor=c2")).toBe(true);
    expect(bodyText()).toContain("Round ccc");

    const publishButtons = [...document.querySelectorAll("button")].filter((b) => b.textContent === "Publish");
    await clickAsync(publishButtons[0]);
    expect(bodyText()).not.toContain("Round aaa");

    await clickAsync(button("Delete"));
    text = bodyText();
    expect(text).toContain("Delete refused");
    expect(text).toContain("Round bbb");
  });

  it("publishes all and deduplicates the queue", async () => {
    const { calls } = adminRoutes([
      { method: "POST", match: "/publish-all", respond: { published: 5, skipped: 2 }, once: true },
      { method: "POST", match: "/publish-all", respond: { published: 3 }, once: true },
      { method: "POST", match: "/publish-all", respond: { error: "Publish all exploded" }, status: 500 },
      { method: "POST", match: "/dedupe", respond: { removed: 1 }, once: true },
      { method: "POST", match: "/dedupe", respond: { removed: 0 } },
    ]);
    mount(<AdminDashboard />);
    await flush();
    await openTab("Round queue");

    await clickAsync(button("Publish all"));
    expect(bodyText()).toContain("Published 5; skipped 2 already in the library (kept the existing versions).");
    await clickAsync(button("Publish all"));
    expect(bodyText()).toContain("Published 3.");
    await clickAsync(button("Deduplicate"));
    expect(bodyText()).toContain("Removed 1 duplicate queued video (matched by YouTube ID or title); kept the older copies.");
    await clickAsync(button("Deduplicate"));
    expect(bodyText()).toContain("No duplicates — no queued video matches the library or another queued video by YouTube ID or title.");
    await clickAsync(button("Publish all"));
    expect(bodyText()).toContain("Publish all exploded");
    expect(calls.filter((c) => c.url.startsWith("/api/admin/youtube/videos/publish-all?"))).toHaveLength(3);
  });

  it("shows the empty queue", async () => {
    mockFetch([{ method: "GET", match: "/api/admin/youtube/videos?", respond: { videos: [] } }]);
    mount(<AdminDashboard />);
    await flush();
    await openTab("Round queue");
    expect(bodyText()).toContain("No videos to review — run a resync to populate this list.");
    expect(button("Publish all").disabled).toBe(true);
  });

  it("shows the YouTube sync status cards", async () => {
    adminRoutes();
    mount(<AdminDashboard />);
    await flush();
    await openTab("YouTube sync");
    const text = bodyText();
    expect(text).toContain("Last run (scheduled): success — 20 new videos (0 rounds, 0 lectures) from 4 channels");
    expect(text).toContain("Up to 123 videos to check");
    expect(text).toContain("8 of 10 videos have a duration · 2h 30m total (2h 0m published, 0h 30m queued)");
    expect(text).toContain("Subscribed YouTube channels");
  });

  it("resyncs rounds with the cutoff date and surfaces a failure", async () => {
    const { calls } = adminRoutes([
      { method: "POST", match: "/api/admin/youtube/resync", respond: { runId: 7, channelsSynced: 3, videosUpserted: 9 }, once: true },
      { method: "POST", match: "/api/admin/youtube/resync", respond: { details: "Quota exceeded" }, status: 429 },
    ]);
    mount(<AdminDashboard />);
    await flush();
    await openTab("YouTube sync");
    change(document.getElementById("resync-cutoff")!, "2024-01-01");
    await clickAsync(button("Resync videos"));
    expect(calls.find((c) => c.method === "POST" && c.url.endsWith("/resync"))!.body).toEqual({ publishedAfter: "2024-01-01" });
    expect(bodyText()).toContain("Last run: success — 9 new videos (0 rounds, 0 lectures) from 3 channels");
    await clickAsync(button("Resync videos"));
    expect(bodyText()).toContain("Quota exceeded");
  });

  it("shows a failed previous run", async () => {
    adminRoutes([{ method: "GET", match: "/api/admin/youtube/resync", respond: { runs: [{ id: 2, status: "error", channelsSynced: 0, videosUpserted: 0, error: "API key revoked" }] } }]);
    mount(<AdminDashboard />);
    await flush();
    await openTab("YouTube sync");
    expect(bodyText()).toContain("Last run: failed");
    expect(bodyText()).toContain("API key revoked");
  });

  it("resyncs view counts and summarises availability", async () => {
    adminRoutes([
      {
        method: "POST",
        match: "/api/admin/videos/view-counts",
        once: true,
        respond: { updated: 5, videosChecked: 1200, missing: 2, availability: { available: 3, private: 1, notEmbeddable: 1, removed: 2 } },
      },
      { method: "POST", match: "/api/admin/videos/view-counts", once: true, respond: { updated: 0, videosChecked: 10, missing: 0 } },
      { method: "POST", match: "/api/admin/videos/view-counts", respond: { error: "View sync failed" }, status: 500 },
    ]);
    mount(<AdminDashboard />);
    await flush();
    await openTab("YouTube sync");
    await clickAsync(button("Resync view counts"));
    expect(bodyText()).toContain(
      `Updated 5 of ${(1200).toLocaleString()} view counts, 2 unavailable on YouTube. — availability: 3 available, 1 private, 1 not embeddable, 2 removed.`,
    );
    await clickAsync(button("Resync view counts"));
    expect(bodyText()).toContain("All 10 view counts were already current.");
    await clickAsync(button("Resync view counts"));
    expect(bodyText()).toContain("View sync failed");
  });

  it("pages through duration fetches until the cursor runs out", async () => {
    const status = { videos: 10, withDuration: 10, withoutDuration: 0, publishedSeconds: 3600, queuedSeconds: 0, totalSeconds: 3600 };
    const { calls } = adminRoutes([
      { method: "POST", match: "/api/admin/videos/durations", once: true, respond: { checked: 5, stored: 4, missing: 1, nextCursor: "v5", status } },
      { method: "POST", match: "/api/admin/videos/durations", once: true, respond: { checked: 5, stored: 5, missing: 0, nextCursor: null, status } },
      { method: "POST", match: "/api/admin/videos/durations", respond: { error: "Quota" }, status: 403 },
    ]);
    mount(<AdminDashboard />);
    await flush();
    await openTab("YouTube sync");
    await clickAsync(button("Fetch missing durations"));
    await flush();
    const posts = calls.filter((c) => c.method === "POST" && c.url.endsWith("/durations"));
    expect(posts.map((c) => c.body)).toEqual([
      { after: null, refresh: false },
      { after: "v5", refresh: false },
    ]);
    expect(bodyText()).toContain("Stored 9 of 10 checked, 1 unavailable on YouTube.");
    expect(bodyText()).toContain("10 of 10 videos have a duration · 1h 0m total");

    await clickAsync(button("Refetch all"));
    expect(calls.at(-1)!.body).toEqual({ after: null, refresh: true });
    expect(bodyText()).toContain("Quota");
  });

  it("seeds videos and recomputes stacks", async () => {
    adminRoutes([
      { method: "POST", match: "/api/admin/videos/seed", once: true, respond: { rows: 10, statements: 3, durationMs: 1500 } },
      { method: "POST", match: "/api/admin/videos/seed", respond: { error: "Seed broke" }, status: 500 },
      { method: "POST", match: "/api/admin/videos/recompute-stacks", once: true, respond: { rows: 50, updated: 4 } },
      { method: "POST", match: "/api/admin/videos/recompute-stacks", respond: { details: "Stack broke" }, status: 500 },
    ]);
    mount(<AdminDashboard />);
    await flush();
    await openTab("YouTube sync");
    expect(bodyText()).toContain("Not seeded yet — the public feed is serving from the JSON fallback.");
    await clickAsync(button("Seed videos"));
    expect(bodyText()).toContain("Seeded 10 videos in 1.5s (3 statements).");
    await clickAsync(button("Seed videos"));
    expect(bodyText()).toContain("Seed broke");

    await clickAsync(button("Recompute stacks"));
    expect(bodyText()).toContain("Updated 4 of 50 videos.");
    await clickAsync(button("Recompute stacks"));
    expect(bodyText()).toContain("Stack broke");
  });

  it("extracts card URLs across pages and keeps a capped sample", async () => {
    const { calls } = adminRoutes([
      {
        method: "POST",
        match: "/extract-urls",
        once: true,
        respond: { processed: 100, withUrl: 60, updated: 10, nextAfterId: 100, done: false, demoUrls: ["https://a.example/1", "https://a.example/2"] },
      },
      { method: "POST", match: "/extract-urls", once: true, respond: { processed: 20, withUrl: 5, updated: 1, nextAfterId: 120, done: true, demoUrls: ["https://a.example/3"] } },
      { method: "POST", match: "/extract-urls", respond: { error: "Parser crashed" }, status: 500 },
    ]);
    mount(<AdminDashboard />);
    await flush();
    await openTab("Card sources");
    await clickAsync(button("Extract URLs"));
    await flush();
    expect(calls.filter((c) => c.url.endsWith("/extract-urls")).map((c) => c.body)).toEqual([
      { afterId: 0, limit: 100 },
      { afterId: 100, limit: 100 },
    ]);
    const text = bodyText();
    expect(text).toContain("Parsed 120 cards — 65 with a URL, 11 updated (done)");
    expect(text).toContain("Sample URLs found:");
    expect(text).toContain("https://a.example/3");

    await clickAsync(button("Extract URLs"));
    expect(bodyText()).toContain("Parser crashed");
  });

  it("validates card URLs page by page", async () => {
    adminRoutes([
      { method: "POST", match: "/validate-urls", once: true, respond: { checked: 100, valid: 90, invalid: 8, errors: 2, nextAfterId: 100, done: true } },
      { method: "POST", match: "/validate-urls", respond: { details: "HEAD blocked" }, status: 500 },
    ]);
    mount(<AdminDashboard />);
    await flush();
    await openTab("Card sources");
    click(button("Validate URLs"));
    await vi.waitFor(() =>
      expect(bodyText()).toContain("Checked 100 cards with URLs: 90 valid, 8 invalid, 2 errors."),
    );
    expect(bodyText()).toContain("Checked 100 — 90 valid, 8 invalid, 2 errors (done)");

    await clickAsync(button("Validate URLs"));
    expect(bodyText()).toContain("HEAD blocked");
  });

  it("purges the reuse-check log", async () => {
    adminRoutes([
      { method: "POST", match: "/evidence-reuse-check-log/purge", once: true, respond: { purgedCount: 0 } },
      { method: "POST", match: "/evidence-reuse-check-log/purge", once: true, respond: { purgedCount: 1 } },
      { method: "POST", match: "/evidence-reuse-check-log/purge", once: true, respond: { purgedCount: 7 } },
      { method: "POST", match: "/evidence-reuse-check-log/purge", respond: { error: "Purge failed hard" }, status: 500 },
    ]);
    mount(<AdminDashboard />);
    await flush();
    await openTab("Card sources");
    await clickAsync(button("Purge old entries now"));
    expect(bodyText()).toContain("No expired rows to purge.");
    await clickAsync(button("Purge old entries now"));
    expect(bodyText()).toContain("Purged 1 row older than the retention window.");
    await clickAsync(button("Purge old entries now"));
    expect(bodyText()).toContain("Purged 7 rows older than the retention window.");
    await clickAsync(button("Purge old entries now"));
    expect(bodyText()).toContain("Purge failed hard");
  });

  it("loads URL-detection stats and pages through detected URLs", async () => {
    const urls = Array.from({ length: 2 }, (_, i) => ({
      id: i + 1,
      userId: `user-${i}`,
      url: `https://site.example/${i}`,
      normalizedUrl: `site.example/${i}`,
      title: i === 0 ? "First page" : null,
      favicon: null,
      visitCount: 3,
      lastVisitedAt: 1_700_000_000_000,
      createdAt: 1_690_000_000_000,
      userName: i === 0 ? "Ada" : null,
      userEmail: i === 0 ? "ada@example.com" : null,
    }));
    const { calls } = adminRoutes([
      {
        method: "GET",
        match: "/api/admin/url-detection/stats",
        respond: { totalUrls: 1500, uniqueUsers: 12, totalVisits: 9000, periodDays: 30, topUrls: [
          { url: "https://top.example", title: null, visitCount: 77, lastVisitedAt: 1_700_000_000_000, userEmail: "bo@example.com" },
          { url: "https://news.example/2026/story", title: "A story", visitCount: 5, lastVisitedAt: 1_700_000_000_000, userEmail: null },
        ] },
      },
      { method: "GET", match: "offset=50", respond: { urls: urls.slice(1), total: 120 } },
      { method: "GET", match: "/api/admin/url-detection?", respond: { urls, total: 120 } },
    ]);
    mount(<AdminDashboard />);
    await flush();
    await openTab("URL Detection");
    let text = bodyText();
    expect(calls.some((c) => c.url === "/api/admin/url-detection/stats?sinceDays=30")).toBe(true);
    expect(calls.some((c) => c.url === "/api/admin/url-detection?limit=50&offset=0&sinceDays=30")).toBe(true);
    expect(text).toContain((1500).toLocaleString());
    expect(text).toContain("Most Visited URLs");
    expect(text).toContain("https://top.example");
    expect(text).toContain("77 visits");
    expect(text).toContain("First page");
    expect(text).toContain("ada@example.com");
    expect(text).toContain("Ada");
    expect(text).toContain("user-1");
    expect(text).toContain("Checked by bo@example.com");

    // Article rows open in reader mode; a bare homepage gets no reader button.
    const readerButtons = Array.from(document.querySelectorAll<HTMLButtonElement>("button[title='Open in reader mode']"));
    expect(readerButtons).toHaveLength(3);
    await clickAsync(readerButtons[0]);
    expect(document.querySelector("[data-testid='reader-panel']")?.textContent).toContain("https://news.example/2026/story");
    await clickAsync(button("Close reader"));
    expect(document.querySelector("[data-testid='reader-panel']")).toBeNull();
    expect(text).toContain("Load more (2 of 120)");

    await clickAsync(button(/Load more/));
    expect(calls.some((c) => c.url.includes("offset=50"))).toBe(true);

    change(document.querySelector("input[placeholder='Search URL or title…']")!, "site");
    change(document.querySelector("input[placeholder='Filter by user ID or email…']")!, "user-0");
    await flush();
    await clickAsync(button("Search"));
    expect(calls.some((c) => c.url.includes("search=site") && c.url.includes("userId=user-0"))).toBe(true);

    const before = calls.length;
    await clickAsync(button("Refresh stats"));
    expect(calls.length).toBeGreaterThan(before);
    text = bodyText();
    expect(text).toContain("over the last 30 days");
  });

  it("reports a URL-detection failure and an empty list", async () => {
    adminRoutes([
      { method: "GET", match: "/api/admin/url-detection/stats", respond: {}, status: 500 },
      { method: "GET", match: "/api/admin/url-detection?", respond: {}, status: 503 },
    ]);
    mount(<AdminDashboard />);
    await flush();
    await openTab("URL Detection");
    expect(bodyText()).toContain("Request failed: 503");
    expect(bodyText()).toContain("No URLs found.");
  });
});

describe("AdminDashboard merged sections", () => {
  const LEGACY_HASHES: Array<[string, string, string]> = [
    ["queue", "#videos/queue", "Round queue"],
    ["library", "#videos/library", "Video library"],
    ["incomplete", "#videos/incomplete", "Incomplete videos"],
    ["youtube", "#videos/youtube", "YouTube sync"],
    ["topic-starters", "#cards/topic-starters", "Topic starters"],
    ["topics", "#cards/topics", "Topics"],
    ["speech-ai", "#videos/speech-ai", "Speech AI"],
    ["reference-text", "#cards/reference-text", "Reference text"],
    ["docs-edits", "#cards/docs-edits", "Docs edits"],
    ["synergy-mdx", "#cards/synergy-mdx", "Synergy MDX"],
    ["paper-concert", "#cards/paper-concert", "Paper concert"],
    ["authors-url-audit", "#cards/authors-url-audit", "Authors URL audit"],
    ["authors-shared-cites", "#cards/authors-shared-cites", "Authors Shared Cites"],
    ["content", "#cards/topic-starters", "Topic starters"],
    ["content/topic-starters", "#cards/topic-starters", "Topic starters"],
    ["content/reference-text", "#cards/reference-text", "Reference text"],
    ["content/docs-edits", "#cards/docs-edits", "Docs edits"],
    ["content/synergy-mdx", "#cards/synergy-mdx", "Synergy MDX"],
    ["content/paper-concert", "#cards/paper-concert", "Paper concert"],
    ["content/authors-url-audit", "#cards/authors-url-audit", "Authors URL audit"],
    ["content/authors-shared-cites", "#cards/authors-shared-cites", "Authors Shared Cites"],
    ["cards", "#cards/duplicates", "Duplicates"],
    ["url-detection", "#cards/url-detection", "URL Detection"],
    ["imports", "#cards/imports", "Imports"],
    ["duplicates", "#cards/duplicates", "Duplicates"],
    ["sources", "#cards/sources", "Card sources"],
    ["buyers", "#customers/buyers", "Buyers"],
    ["deletion-requests", "#customers/deletion-requests", "Deletion requests"],
    ["feedback", "#customers/feedback", "Feedback"],
    ["service-logins", "#cards/service-logins", "Service logins"],
    ["settings/service-logins", "#cards/service-logins", "Service logins"],
    ["environment", "#config/environment", "Environment"],
    ["settings/environment", "#config/environment", "Environment"],
    ["settings", "#config/environment", "Environment"],
    ["stripe", "#config/stripe", "Stripe"],
    ["api-limits", "#config/api-limits", "API limits"],
    ["rate-limits", "#config/rate-limits", "Rate limits"],
  ];

  it.each(LEGACY_HASHES)("redirects the old #%s link to %s with that tab selected", async (legacy, canonical, tabName) => {
    adminRoutes();
    window.history.replaceState(null, "", `/admin#${legacy}`);
    mount(<AdminDashboard />);
    await flush();
    expect(window.location.hash).toBe(canonical);
    expect(tab(tabName).getAttribute("aria-selected")).toBe("true");
  });

  it.each(["backups", "settings/backups"])("redirects the old #%s link to the Backups section", async (legacy) => {
    adminRoutes();
    window.history.replaceState(null, "", `/admin#${legacy}`);
    mount(<AdminDashboard />);
    await flush();
    expect(window.location.hash).toBe("#backups/backups");
    expect(button("Backups", nav()).getAttribute("aria-current")).toBe("page");
    expect(tab("Backups & exports").getAttribute("aria-selected")).toBe("true");
  });

  it("keeps the single-tab sections on a bare hash and opens a section on its first tab", async () => {
    adminRoutes();
    window.history.replaceState(null, "", "/admin#users");
    mount(<AdminDashboard />);
    await flush();
    expect(window.location.hash).toBe("#users");
    expect(tabList()).toBeNull();
    cleanup();

    window.history.replaceState(null, "", "/admin#config");
    mount(<AdminDashboard />);
    await flush();
    expect(window.location.hash).toBe("#config/environment");
    expect(tab("Environment").getAttribute("aria-selected")).toBe("true");
    cleanup();

    window.history.replaceState(null, "", "/admin#emails");
    mount(<AdminDashboard />);
    await flush();
    expect(window.location.hash).toBe("#emails");
    expect(button("Emails", nav()).getAttribute("aria-current")).toBe("page");
    expect(tab("Previews").getAttribute("aria-selected")).toBe("true");
    expect(tabNames()).toEqual(["Previews", "Digest", "Lists", "Compose and send"]);
  });

  it("falls back to the first tab when the hash names a tab outside the section", async () => {
    adminRoutes();
    window.history.replaceState(null, "", "/admin#videos/buyers");
    mount(<AdminDashboard />);
    await flush();
    expect(window.location.hash).toBe("#videos/queue");
  });

  it("keeps the selected tab in the URL and follows later hash changes", async () => {
    adminRoutes();
    mount(<AdminDashboard />);
    await flush();
    await clickAsync(button("Videos", nav()));
    await selectTab("Incomplete videos");
    expect(window.location.hash).toBe("#videos/incomplete");

    await clickAsync(button("Customers", nav()));
    expect(window.location.hash).toBe("#customers/buyers");
    await selectTab("Feedback");
    expect(window.location.hash).toBe("#customers/feedback");

    window.history.replaceState(null, "", "/admin#videos/youtube");
    act(() => {
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await flush();
    expect(button("Videos", nav()).getAttribute("aria-current")).toBe("page");
    expect(tab("YouTube sync").getAttribute("aria-selected")).toBe("true");
  });

  it("lets keyboard users move between tabs and activate one", async () => {
    adminRoutes();
    window.history.replaceState(null, "", "/admin#videos/queue");
    mount(<AdminDashboard />);
    await flush();
    expect(tabList()!.getAttribute("aria-label")).toBe("Videos tabs");

    act(() => tab("Round queue").focus());
    act(() => {
      tab("Round queue").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    });
    await flush();
    expect(document.activeElement).toBe(tab("Video library"));
    expect(window.location.hash).toBe("#videos/queue");

    act(() => {
      tab("Video library").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
    await flush();
    expect(window.location.hash).toBe("#videos/library");
    expect(tab("Video library").getAttribute("aria-selected")).toBe("true");
    expect(document.querySelector("[role='tabpanel']")).not.toBeNull();

    act(() => {
      tab("Video library").dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true, cancelable: true }));
    });
    await flush();
    expect(document.activeElement).toBe(tab("Speech AI"));
  });

  it("shows Backups as its own section and Environment under Config", async () => {
    adminRoutes();
    mount(<AdminDashboard />);
    await flush();
    await openTab("Backups & exports");
    expect(button("Backups", nav()).getAttribute("aria-current")).toBe("page");
    expect(bodyText()).toContain("SQL backup");
    expect(bodyText()).not.toContain("Cloudflare Worker's environment variables");
    await openTab("Environment");
    expect(button("Config", nav()).getAttribute("aria-current")).toBe("page");
    expect(tabNames()).toEqual(["Environment", "Site", "Stripe", "API limits", "Rate limits"]);
    expect(bodyText()).not.toContain("SQL backup");
    expect(bodyText()).toContain("Cloudflare Worker's environment variables");
  });

  it("hides admin-only tabs and sections from moderators, including by hash", async () => {
    adminRoutes();
    window.history.replaceState(null, "", "/admin#settings/backups");
    mount(<AdminDashboard isAdmin={false} />);
    await flush();
    expect(sectionNames()).not.toContain("Backups");
    expect(sectionNames()).not.toContain("Emails");
    expect(sectionNames()).not.toContain("Customers");
    expect(sectionNames()).not.toContain("Config");
    expect(sectionNames()).not.toContain("Content");
    expect(sectionNames()).toContain("Debate cards");
    expect(bodyText()).not.toContain("SQL backup");
    expect(button("Videos", nav()).getAttribute("aria-current")).toBe("page");
  });
});

describe("AdminDashboard config section", () => {
  const siteConfig = {
    readOnly: false,
    needsSetup: false,
    parts: [
      {
        key: "site",
        description: "The site name and domain.",
        groups: [
          {
            title: "Identity",
            items: [
              {
                id: "site.app_name",
                label: "Site name",
                value: "Debate AI",
                editValue: "Debate AI",
                source: "packages/platform/debate-webview/src/lib/config/site.ts · APP_NAME",
                origin: "code",
                input: "text",
                required: true,
              },
              {
                id: "site.next_public_app_url",
                label: "Base URL override",
                value: "not set",
                editValue: "",
                source: "environment variable NEXT_PUBLIC_APP_URL",
                origin: "env",
                input: "url",
                note: "Build-time.",
              },
            ],
          },
        ],
      },
      {
        key: "stripe",
        description: "Stripe Payment Links.",
        groups: [
          {
            title: "Plans",
            items: [
              {
                id: "stripe.plan.pro-vip.paymentLink",
                label: "Pro VIP · Payment Link",
                value: "https://buy.stripe.com/abc",
                editValue: "https://buy.stripe.com/abc",
                source: "packages/platform/debate-webview/src/lib/stripe/plans.ts · PLANS[pro-vip].paymentLink",
                origin: "code",
                input: "url",
              },
            ],
          },
        ],
      },
      {
        key: "api-limits",
        description: "Plan limits.",
        groups: [
          {
            title: "Free",
            items: [
              {
                id: "limits.free.llmRequestsPerDay",
                label: "AI requests",
                value: "10 / day",
                editValue: "10",
                source: "limits.ts · TIER_LIMITS[free]",
                origin: "code",
                input: "number",
              },
            ],
          },
        ],
      },
      { key: "rate-limits", description: "Rate limits.", groups: [] },
    ],
  };
  const configRoute = (extra: Partial<Route> = {}): Route => ({ method: "GET", match: "/api/admin/site-config", respond: siteConfig, ...extra });
  const credsRoute = (): Route => ({
    method: "GET",
    match: "/api/admin/env/credentials",
    respond: { status: { github: { set: true }, cloudflare: { set: true } } },
  });

  it("sits under General site admin with Environment first, then Site, Stripe, API limits and Rate limits", async () => {
    adminRoutes([configRoute(), credsRoute()]);
    window.history.replaceState(null, "", "/admin#config");
    mount(<AdminDashboard />);
    await flush();
    expect(groups().find((group) => group.name === "General site admin")!.sections).toContain("Config");
    expect(window.location.hash).toBe("#config/environment");
    expect(tabNames()).toEqual(["Environment", "Site", "Stripe", "API limits", "Rate limits"]);
  });

  it("shows each value in an editable control with where it comes from", async () => {
    const { calls } = adminRoutes([configRoute(), credsRoute()]);
    window.history.replaceState(null, "", "/admin#config/site");
    mount(<AdminDashboard />);
    await flush();
    const text = bodyText();
    expect(text).toContain("Site name");
    expect(text).toContain("Source: packages/platform/debate-webview/src/lib/config/site.ts · APP_NAME");
    expect(text).toContain("Source: environment variable NEXT_PUBLIC_APP_URL");
    expect(text).toContain("In git");
    expect(text).toContain("Environment");
    const panel = document.getElementById("config-site")!;
    const nameInput = panel.querySelector("#site-config-site\\.app_name") as HTMLInputElement;
    expect(nameInput?.value).toBe("Debate AI");
    expect(panel.querySelectorAll("input").length).toBeGreaterThan(0);
    expect(panel.textContent).toContain("Save");
    expect(calls.filter((call) => call.url.includes("/api/admin/site-config")).map((call) => call.method)).toContain("GET");
  });

  it("opens the Stripe tab from its hash and switches tabs", async () => {
    adminRoutes([configRoute(), credsRoute()]);
    window.history.replaceState(null, "", "/admin#config/stripe");
    mount(<AdminDashboard />);
    await flush();
    expect(tab("Stripe").getAttribute("aria-selected")).toBe("true");
    const stripeInput = document.getElementById("site-config-stripe.plan.pro-vip.paymentLink") as HTMLInputElement | null;
    expect(stripeInput?.value).toBe("https://buy.stripe.com/abc");
    expect(bodyText()).not.toContain("Site name");

    await selectTab("API limits");
    expect(window.location.hash).toBe("#config/api-limits");
    expect(bodyText()).toContain("AI requests");
    expect(document.getElementById("site-config-stripe.plan.pro-vip.paymentLink")).toBeNull();
  });

  it("reports a load failure", async () => {
    adminRoutes([configRoute({ respond: { error: "Forbidden" }, status: 403 }), credsRoute()]);
    window.history.replaceState(null, "", "/admin#config/site");
    mount(<AdminDashboard />);
    await flush();
    expect(bodyText()).toContain("Forbidden");
  });

  it("hides Config from moderators, even by hash", async () => {
    const { calls } = adminRoutes([configRoute(), credsRoute()]);
    window.history.replaceState(null, "", "/admin#config/stripe");
    mount(<AdminDashboard isAdmin={false} />);
    await flush();
    expect(sectionNames()).not.toContain("Config");
    expect(bodyText()).not.toContain("https://buy.stripe.com/abc");
    expect(calls.some((call) => call.url.includes("/api/admin/site-config"))).toBe(false);
  });
});
