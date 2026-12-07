/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { GuestWatchesCard } from "../../../src/components/admin/users/GuestWatchesCard";
import { bodyText, cleanup, flush, installDomShims, mockFetch, mount } from "../../helpers/dom";

beforeAll(() => installDomShims());
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("GuestWatchesCard", () => {
  it("shows guest totals and cities on the leaderboard", async () => {
    mockFetch([
      {
        method: "GET",
        match: "/api/admin/videos/guest-watches",
        respond: {
          totals: { totalWatches: 12, uniqueGuests: 3, uniqueVideos: 8 },
          topGuests: [
            {
              ipHash: "abcdef0123456789ffff",
              watches: 5,
              lastWatchedAt: 1_700_000_000,
              city: "Austin",
              region: "Texas",
              country: "US",
            },
            {
              ipHash: "fedcba9876543210aaaa",
              watches: 2,
              lastWatchedAt: 1_700_000_100,
              city: null,
              region: null,
              country: null,
            },
          ],
        },
      },
    ]);
    mount(<GuestWatchesCard />);
    await flush();
    expect(bodyText()).toContain("Guest video watches");
    expect(bodyText()).toContain("12");
    expect(bodyText()).toContain("3");
    expect(bodyText()).toContain("8");
    expect(bodyText()).toContain("Austin, Texas");
    expect(bodyText()).toContain("abcdef012345");
    expect(bodyText()).toContain("fedcba987654");
    expect(bodyText()).toContain("5");
  });

  it("surfaces a load error", async () => {
    mockFetch([
      { method: "GET", match: "/api/admin/videos/guest-watches", respond: { error: "Forbidden" }, status: 403 },
    ]);
    mount(<GuestWatchesCard />);
    await flush();
    expect(bodyText()).toContain("Forbidden");
  });
});
