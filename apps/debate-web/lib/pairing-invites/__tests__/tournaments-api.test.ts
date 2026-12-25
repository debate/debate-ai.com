/**
 * @fileoverview The hosted+live tournaments client pairing invites use.
 * Hosted reads are stubbed so this file does not need a Tabroom D1; live
 * Tabroom is a fixture fetch, including a failed live read that must not
 * drop a hosted pairing.
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const hosted = vi.hoisted(() => vi.fn());
vi.mock("@/lib/tournaments/handler", () => ({
  handleTabroomRequest: (request: Request) => hosted(new URL(request.url).pathname.replace(/^\/api\/tabroom/, "")),
}));

import { createTournamentsApi } from "../tournaments-api";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

beforeEach(() => {
  hosted.mockReset();
});

describe("createTournamentsApi", () => {
  it("merges hosted and live tournament lists and skips a failed live read", async () => {
    hosted.mockImplementation(async (path: string) => {
      if (path === "/pages/invite/upcoming") return json([{ id: 1, name: "Hosted Open" }]);
      return json(null, 404);
    });
    const liveFetch = vi.fn(async (url: string) => {
      if (String(url).endsWith("/pages/invite/upcoming")) {
        return json([{ tournId: 2, name: "Live Open" }, { id: 1, name: "Hosted Open" }]);
      }
      throw new Error("live down");
    });

    const api = createTournamentsApi({ liveFetch: liveFetch as unknown as typeof fetch });
    expect(await api.listTournaments()).toEqual(
      expect.arrayContaining([
        { id: 1, name: "Hosted Open" },
        { id: 2, name: "Live Open" },
      ]),
    );
  });

  it("falls back to live rounds when the hosted copy is empty", async () => {
    hosted.mockResolvedValue(json([]));
    const liveFetch = vi.fn(async () =>
      json([{ id: 11, name: 3, label: "Round 3", Event: { abbr: "PF", name: "Public Forum" } }]),
    );
    const api = createTournamentsApi({ liveFetch: liveFetch as unknown as typeof fetch });
    expect(await api.listPublishedRounds(9)).toEqual([
      { id: 11, name: 3, label: "Round 3", eventAbbr: "PF", eventName: "Public Forum" },
    ]);
  });

  it("uses a hosted schematic when it has sections, otherwise the live results path", async () => {
    hosted.mockImplementation(async (path: string) => {
      if (path.includes("/results")) return json({ Sections: {} });
      return json({ Sections: { "1": { id: 1 } } });
    });
    const liveFetch = vi.fn(async () => json({ Sections: { live: { id: 2 } } }));
    const api = createTournamentsApi({ liveFetch: liveFetch as unknown as typeof fetch });
    expect(await api.getRoundSchematic(1, "PF", 3)).toMatchObject({ Sections: { "1": { id: 1 } } });

    hosted.mockResolvedValue(json({}));
    expect(await api.getRoundSchematic(1, "PF", 3)).toMatchObject({ Sections: { live: { id: 2 } } });
  });
});
