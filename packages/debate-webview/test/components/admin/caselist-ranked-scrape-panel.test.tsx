/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { CaselistRankedScrapePanel } from "../../../src/components/admin/data/CaselistRankedScrapePanel";
import { bodyText, button, cleanup, clickAsync, flush, installDomShims, mockFetch, mount } from "../../helpers/dom";
import type { FetchCall } from "../../helpers/dom";

const QUEUE = "/api/admin/caselist-ranked-scrape";
const SYNC = "/api/admin/caselist-team-sync";

const teams = [
  { dataset: "hscx", school: "Walter Payton", team: "Bernstein & Rosen", rank: 1 },
  { dataset: "hspf", school: "Harker", team: "Kim & Lee", rank: 1 },
];

/** Long waits (file pacing, rate-limit backoff) elapse instantly. */
function skipLongWaits() {
  const real = globalThis.setTimeout;
  vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, ms?: number, ...rest: unknown[]) => {
    return real(fn as TimerHandler, ms && ms >= 2000 ? 0 : ms, ...(rest as []));
  }) as unknown as typeof setTimeout);
}

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("CaselistRankedScrapePanel", () => {
  it("shows the current season and how many ranked teams are left", async () => {
    mockFetch([
      { method: "GET", match: QUEUE, respond: { configured: false, season: 2026, remaining: 2, skipped: 3, teams } },
    ]);
    mount(<CaselistRankedScrapePanel />);
    await flush();
    expect(bodyText()).toContain("openCaselist is not configured");
    expect(bodyText()).toContain("2026–27: 2 teams left, 3 already saved");
    expect(button("Start scrape").disabled).toBe(true);
  });

  it("syncs the highest-ranked team first, current season only, then stores its .docx", async () => {
    skipLongWaits();
    const bodies: unknown[] = [];
    mockFetch([
      { method: "GET", match: QUEUE, respond: { configured: true, season: 2026, remaining: 2, skipped: 0, teams } },
      {
        method: "POST",
        match: SYNC,
        respond: (call: FetchCall) => {
          bodies.push(call.body);
          const body = call.body as { action?: string; school?: string };
          if (body.action === "pages" && body.school === "Walter Payton") {
            return { pages: [{ id: "p" }], pendingFiles: ["hspolicy26/WalterPayton/BeRo/file.docx"] };
          }
          return { pages: [], pendingFiles: [] };
        },
      },
    ]);
    mount(<CaselistRankedScrapePanel />);
    await flush();
    await clickAsync(button("Start scrape"));
    await flush(8);
    expect(bodies).toEqual([
      { action: "pages", dataset: "hscx", school: "Walter Payton", team: "Bernstein & Rosen", maxSeasons: 1 },
      { action: "file", path: "hspolicy26/WalterPayton/BeRo/file.docx" },
      { action: "pages", dataset: "hspf", school: "Harker", team: "Kim & Lee", maxSeasons: 1 },
    ]);
    expect(bodyText()).toContain("1 page, 1 .docx to store.");
    expect(bodyText()).toContain("No openCaselist page this season.");
  });
});
