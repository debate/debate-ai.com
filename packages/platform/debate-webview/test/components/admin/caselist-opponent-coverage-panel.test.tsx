/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { CaselistOpponentCoveragePanel } from "../../../src/components/admin/data/CaselistOpponentCoveragePanel";
import { bodyText, button, cleanup, clickAsync, flush, installDomShims, jsonResponse, mount } from "../../helpers/dom";

const API = "/api/admin/caselist-team-sync";

const LIST = [
  { slug: "hspolicy26", label: "HS Policy 2026-27", dataset: "hscx", pages: 3, rounds: 40 },
  { slug: "ndtceda26", label: "NDT/CEDA 2026-27", dataset: null, pages: 1, rounds: 5 },
];

function coverage(over: Record<string, unknown> = {}) {
  return {
    ...LIST[0],
    withOpponent: 30,
    noOpponent: 10,
    paired: 12,
    unpaired: 18,
    fullDebates: 6,
    unmatched: [{ roundId: 5, school: "Walter Payton", team: "BeRo", side: "A", tournament: "Glenbrooks", round: "3", opponent: "Westwood GL" }],
    ...over,
  };
}

type Handler = (body: Record<string, any>) => Response | Promise<Response>;

/** Answers each POST to the endpoint from `handler`, recording the bodies. */
function install(handler: Handler) {
  const bodies: Record<string, any>[] = [];
  globalThis.fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}"));
    bodies.push(body);
    return handler(body);
  }) as unknown as typeof fetch;
  return bodies;
}

function skipLongWaits() {
  const delays: number[] = [];
  const real = globalThis.setTimeout;
  vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, ms?: number, ...rest: unknown[]) => {
    if (ms && ms >= 2000) {
      delays.push(ms);
      return real(fn, 0);
    }
    return real(fn, ms, ...rest);
  }) as unknown as typeof setTimeout);
  return delays;
}

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("CaselistOpponentCoveragePanel", () => {
  it("lists the synced caselists, and says so when there are none", async () => {
    install(() => jsonResponse({ caselists: LIST }));
    mount(<CaselistOpponentCoveragePanel />);
    await flush();
    expect(bodyText()).toContain("HS Policy 2026-27");
    expect(bodyText()).toContain("3 pages, 40 rounds");
    cleanup();

    install(() => jsonResponse({ caselists: [] }));
    mount(<CaselistOpponentCoveragePanel />);
    await flush();
    expect(bodyText()).toContain("No synced team pages yet");
  });

  it("stays quiet when the list fails", async () => {
    install(() => jsonResponse({ error: "no" }, 500));
    mount(<CaselistOpponentCoveragePanel />);
    await flush();
    expect(bodyText()).not.toContain("No synced team pages yet".replace("No", "no"));
    cleanup();

    globalThis.fetch = vi.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    mount(<CaselistOpponentCoveragePanel />);
    await flush();
    expect(bodyText()).toContain("No synced team pages yet");
  });

  it("checks a caselist and shows paired, missing and unmatched rounds", async () => {
    const bodies = install((body) => (body.caselist ? jsonResponse({ coverage: coverage() }) : jsonResponse({ caselists: LIST })));
    mount(<CaselistOpponentCoveragePanel />);
    await flush();
    const row = () => document.querySelector("[data-testid='coverage-hspolicy26']")!;
    expect((Array.from(row().querySelectorAll("button")).find((b) => b.textContent === "Find missing opponents") as HTMLButtonElement).disabled).toBe(true);
    await clickAsync(row().querySelector("button")!);
    await flush();
    expect(bodies).toContainEqual({ action: "opponent-coverage", caselist: "hspolicy26" });
    const text = row().textContent!;
    expect(text).toContain("12 of 30 rounds with an opponent have both sides (40%)");
    expect(text).toContain("6 full debates");
    expect(text).toContain("18 missing");
    expect(text).toContain("10 name no opponent");
    expect(text).toContain("Walter Payton BeRo (A) · Glenbrooks round 3 · vs Westwood GL");
  });

  it("reports a failed check", async () => {
    install((body) => (body.caselist ? jsonResponse({ error: "No synced pages for that caselist." }, 404) : jsonResponse({ caselists: LIST })));
    mount(<CaselistOpponentCoveragePanel />);
    await flush();
    await clickAsync(document.querySelector("[data-testid='coverage-hspolicy26'] button")!);
    await flush();
    expect(bodyText()).toContain("No synced pages for that caselist.");
  });

  it("backfills in batches, stores the new files paced, and re-checks", async () => {
    const delays = skipLongWaits();
    let checks = 0;
    const bodies = install((body) => {
      if (body.action === "opponent-coverage" && body.caselist) {
        checks += 1;
        return jsonResponse({ coverage: checks === 1 ? coverage() : coverage({ paired: 20, unpaired: 0, unmatched: [], noOpponent: 0 }) });
      }
      if (body.action === "opponent-coverage") return jsonResponse({ caselists: LIST });
      if (body.action === "opponents-plan") return jsonResponse({ roundIds: [1, 2, 3, 4, 5, 6] });
      if (body.action === "opponents") {
        return body.roundIds.length === 4
          ? jsonResponse({
              results: [{ status: "saved" }, { status: "linked" }, { status: "no-team" }, { status: "no-round" }],
              pendingFiles: ["a/b/c/one.docx"],
            })
          : jsonResponse({ results: [{ status: "saved" }, { status: "saved" }], pendingFiles: ["a/b/c/two.docx"] });
      }
      return jsonResponse({ ok: true });
    });
    mount(<CaselistOpponentCoveragePanel />);
    await flush();
    await clickAsync(document.querySelector("[data-testid='coverage-hspolicy26'] button")!);
    await flush();
    await clickAsync(button("Find missing opponents"));
    await flush(10);

    expect(bodies.filter((body) => body.action === "opponents")).toEqual([
      { action: "opponents", roundIds: [1, 2, 3, 4], dataset: "hscx" },
      { action: "opponents", roundIds: [5, 6], dataset: "hscx" },
    ]);
    expect(bodies.filter((body) => body.action === "file").map((body) => body.path)).toEqual(["a/b/c/one.docx", "a/b/c/two.docx"]);
    expect(delays).toEqual([6500]);
    const text = bodyText();
    expect(text).toContain("Backfill: 6 tried · 3 opponent pages saved · 1 already stored · 1 opponents not on the caselist · 1 with no matching round");
    expect(text).toContain("20 of 30 rounds with an opponent have both sides");
    expect(text).not.toContain("Unmatched rounds");
  });

  it("waits out openCaselist's rate limit once, then retries the file", async () => {
    const delays = skipLongWaits();
    let tries = 0;
    install((body) => {
      if (body.action === "opponent-coverage" && body.caselist) return jsonResponse({ coverage: coverage() });
      if (body.action === "opponent-coverage") return jsonResponse({ caselists: [LIST[1]] });
      if (body.action === "opponents-plan") return jsonResponse({ roundIds: [1] });
      if (body.action === "opponents") return jsonResponse({ results: [{ status: "saved" }], pendingFiles: ["x/y/z/a.docx"] });
      tries += 1;
      return tries === 1 ? jsonResponse({ error: "slow down" }, 429) : jsonResponse({ error: "Not an open-source file" }, 422);
    });
    mount(<CaselistOpponentCoveragePanel />);
    await flush();
    await clickAsync(document.querySelector("[data-testid='coverage-ndtceda26'] button")!);
    await flush();
    await clickAsync(button("Find missing opponents"));
    await flush(10);
    expect(delays).toEqual([61_000]);
    expect(tries).toBe(2);
    expect(bodyText()).toContain("a.docx failed: Not an open-source file");
  });

  it("stops a backfill on request and surfaces server errors", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    install(async (body) => {
      if (body.action === "opponent-coverage" && body.caselist) return jsonResponse({ coverage: coverage() });
      if (body.action === "opponent-coverage") return jsonResponse({ caselists: [LIST[0]] });
      if (body.action === "opponents-plan") return jsonResponse({ roundIds: [1, 2, 3, 4, 5, 6, 7, 8] });
      await gate;
      return jsonResponse({ results: [{ status: "saved" }], pendingFiles: [] });
    });
    mount(<CaselistOpponentCoveragePanel />);
    await flush();
    await clickAsync(document.querySelector("[data-testid='coverage-hspolicy26'] button")!);
    await flush();
    await clickAsync(button("Find missing opponents"));
    await flush();
    await clickAsync(button("Stop"));
    release();
    await flush(10);
    expect(bodyText()).toContain("Backfill: 1 tried");
    expect(button("Check coverage").disabled).toBe(false);
    cleanup();

    install((body) => {
      if (body.action === "opponent-coverage" && body.caselist) return jsonResponse({ coverage: coverage() });
      if (body.action === "opponent-coverage") return jsonResponse({ caselists: [LIST[0]] });
      if (body.action === "opponents-plan") return jsonResponse({ roundIds: [1] });
      return jsonResponse({ error: "openCaselist is not configured" }, 503);
    });
    mount(<CaselistOpponentCoveragePanel />);
    await flush();
    await clickAsync(document.querySelector("[data-testid='coverage-hspolicy26'] button")!);
    await flush();
    await clickAsync(button("Find missing opponents"));
    await flush(5);
    expect(bodyText()).toContain("openCaselist is not configured");
    cleanup();

    install((body) => {
      if (body.action === "opponent-coverage" && body.caselist) return jsonResponse({ coverage: coverage() });
      if (body.action === "opponent-coverage") return jsonResponse({ caselists: [LIST[0]] });
      return jsonResponse({}, 500);
    });
    mount(<CaselistOpponentCoveragePanel />);
    await flush();
    await clickAsync(document.querySelector("[data-testid='coverage-hspolicy26'] button")!);
    await flush();
    await clickAsync(button("Find missing opponents"));
    await flush(5);
    expect(bodyText()).toContain("HTTP 500");
  });
});
