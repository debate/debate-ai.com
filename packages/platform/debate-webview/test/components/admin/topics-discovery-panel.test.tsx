/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { TopicsDiscoveryPanel } from "../../../src/components/admin/topics/TopicsDiscoveryPanel";
import {
  bodyText,
  button,
  cleanup,
  clickAsync,
  flush,
  installDomShims,
  mockFetch,
  mount,
} from "../../helpers/dom";

beforeAll(() => {
  installDomShims();
});
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const CANDIDATE = {
  id: "tc_1",
  year: 2027,
  format: "ld" as const,
  topic: "Resolved: De-extinction is unethical.",
  topic_name: "De-Extinction",
  start_month: "November",
};

describe("TopicsDiscoveryPanel", () => {
  it("runs Find new topics and Approves the selected candidate", async () => {
    const { calls } = mockFetch([
      {
        method: "POST",
        match: "/api/admin/topics/discover",
        respond: { candidates: [CANDIDATE], searches: [{ query: "ld" }], existingYears: [2027], warnings: [] },
      },
      {
        method: "POST",
        match: "/api/admin/topics/approve",
        respond: { approved: 1, years: [2027], topics: [] },
      },
    ]);

    mount(<TopicsDiscoveryPanel />);
    await clickAsync(button("Find new topics"));
    expect(bodyText()).toContain("De-Extinction");
    expect(bodyText()).toContain("Found 1 candidate");

    await clickAsync(button("Approve selected (1)"));
    await flush();
    expect(calls.some((c) => c.method === "POST" && c.url === "/api/admin/topics/approve")).toBe(true);
    const approve = calls.find((c) => c.url === "/api/admin/topics/approve");
    expect(JSON.parse(String(approve?.init?.body))).toEqual({ candidates: [CANDIDATE] });
    expect(bodyText()).toContain("Approved 1 topic");
  });

  it("shows the discover error from the API", async () => {
    mockFetch([
      {
        method: "POST",
        match: "/api/admin/topics/discover",
        respond: { error: "AI features are not configured" },
        status: 503,
      },
    ]);
    mount(<TopicsDiscoveryPanel />);
    await clickAsync(button("Find new topics"));
    expect(bodyText()).toContain("AI features are not configured");
  });

  it("runs Check NSDA topics and surfaces the catalog diff plus potential pairs", async () => {
    const { calls } = mockFetch([
      {
        method: "POST",
        match: "/api/admin/topics/check-nsda",
        respond: {
          candidates: [CANDIDATE],
          potentialTopics: [
            {
              id: "np_1",
              format: "ld",
              year: 2027,
              cycle: "nov-dec",
              cycleLabel: "November/December",
              option: 2,
              topic: "Resolved: The United States ought to vest ecosystems with legal rights.",
              announceDisplay: "October 1, 2026 · 9:00 a.m. CT",
              announceAtIso: "2026-10-01T15:00:00.000Z",
            },
          ],
          extractedCount: 4,
          matchedCount: 3,
          existingYears: [2027],
          warnings: [],
          sourceUrl: "https://www.speechanddebate.org/topics/",
          pageTextChars: 1200,
        },
      },
    ]);

    mount(<TopicsDiscoveryPanel />);
    await clickAsync(button("Check NSDA topics"));
    expect(calls.some((c) => c.method === "POST" && c.url === "/api/admin/topics/check-nsda")).toBe(
      true,
    );
    expect(bodyText()).toContain("De-Extinction");
    expect(bodyText()).toContain("NSDA check: 1 new catalog candidate");
    expect(bodyText()).toContain("already in catalog 3");
    expect(bodyText()).toContain("Upcoming potential LD / PF topics");
    expect(bodyText()).toContain("vest ecosystems with legal rights");
    expect(bodyText()).toContain("October 1, 2026 · 9:00 a.m. CT");
  });
});
