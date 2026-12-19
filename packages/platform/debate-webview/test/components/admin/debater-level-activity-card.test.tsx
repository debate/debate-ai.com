/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { DebaterLevelActivityCard } from "../../../src/components/admin/users/DebaterLevelActivityCard";
import { bodyText, cleanup, flush, installDomShims, mockFetch, mount } from "../../helpers/dom";

beforeAll(() => installDomShims());
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("DebaterLevelActivityCard", () => {
  it("renders each debater's activity counts", async () => {
    mockFetch([
      {
        method: "GET",
        match: "/api/admin/debater-level/activity",
        respond: {
          activityKinds: [
            { kind: "card_cut", label: "Cut a card" },
            { kind: "drill_practiced", label: "Practiced a drill" },
            { kind: "practice_win", label: "Won a practice round" },
          ],
          debaters: [
            {
              userId: "u1",
              name: "Alex Kim",
              email: "alex@example.com",
              totalXp: 120,
              counts: { card_cut: 4, drill_practiced: 2, practice_win: 1 },
              updatedAt: "2026-03-02T00:00:00.000Z",
            },
          ],
        },
      },
    ]);
    mount(<DebaterLevelActivityCard />);
    await flush();
    expect(bodyText()).toContain("Debater Level activity");
    expect(bodyText()).toContain("Alex Kim");
    expect(bodyText()).toContain("alex@example.com");
    expect(bodyText()).toContain("120");
    expect(bodyText()).toContain("4");
    expect(bodyText()).toContain("2");
    expect(bodyText()).toContain("1");
  });

  it("surfaces a load error", async () => {
    mockFetch([
      {
        method: "GET",
        match: "/api/admin/debater-level/activity",
        respond: { error: "Forbidden" },
        status: 403,
      },
    ]);
    mount(<DebaterLevelActivityCard />);
    await flush();
    expect(bodyText()).toContain("Forbidden");
  });
});
