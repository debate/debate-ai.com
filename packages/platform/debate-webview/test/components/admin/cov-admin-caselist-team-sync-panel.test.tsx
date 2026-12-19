/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { CaselistTeamSyncPanel } from "../../../src/components/admin/data/CaselistTeamSyncPanel";
import {
  bodyText,
  button,
  change,
  cleanup,
  clickAsync,
  flush,
  installDomShims,
  jsonResponse,
  mockFetch,
  mount,
  submit,
} from "../../helpers/dom";
import type { FetchCall } from "../../helpers/dom";

const API = "/api/admin/caselist-team-sync";

function teamPage(over: Record<string, unknown> = {}) {
  return {
    id: "p1",
    caselist: "ndtceda26",
    caselistLabel: "NDT/CEDA 2026-27",
    year: 2026,
    school: "Emory",
    team: "GaYo",
    teamDisplayName: "Emory Gannon & Young",
    debaters: ["Gannon", "Young"],
    pageUrl: "https://opencaselist.com/ndtceda26/Emory/GaYo",
    rounds: 12,
    cites: 30,
    files: 4,
    storedFiles: 3,
    syncedAt: 1_700_000_000,
    ...over,
  };
}

/** Long waits (file pacing, rate-limit backoff) elapse instantly; short ones stay real. */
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

function field(label: string) {
  return document.querySelector(`[aria-label='${label}']`) as HTMLInputElement;
}

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("CaselistTeamSyncPanel", () => {
  it("lists synced pages and warns when openCaselist is not configured", async () => {
    mockFetch([{ method: "GET", match: API, respond: { configured: false, pages: [teamPage(), teamPage({ id: "p2", debaters: [], caselistLabel: "NDT/CEDA 2025-26" })] } }]);
    mount(<CaselistTeamSyncPanel />);
    await flush();
    const text = bodyText();
    expect(text).toContain("openCaselist is not configured on the server");
    expect(text).toContain("Emory GaYo");
    expect(text).toContain("Gannon & Young");
    expect(text).toContain("3 / 4");
    expect(text).toContain(new Date(1_700_000_000 * 1000).toLocaleDateString());
    expect(document.querySelectorAll("tbody tr")).toHaveLength(2);
    expect(document.querySelector("a[href='https://opencaselist.com/ndtceda26/Emory/GaYo']")).not.toBeNull();
  });

  it("stays quiet and shows no table when the list fails or is empty", async () => {
    mockFetch([{ method: "GET", match: API, respond: { error: "no" }, status: 500 }]);
    mount(<CaselistTeamSyncPanel />);
    await flush();
    expect(document.querySelector("table")).toBeNull();
    expect(bodyText()).not.toContain("not configured");
    cleanup();

    globalThis.fetch = vi.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    mount(<CaselistTeamSyncPanel />);
    await flush();
    expect(document.querySelector("table")).toBeNull();
    cleanup();

    mockFetch([{ method: "GET", match: API, respond: { configured: true, pages: [] } }]);
    mount(<CaselistTeamSyncPanel />);
    await flush();
    expect(document.querySelector("table")).toBeNull();
    expect(bodyText()).not.toContain("not configured");
  });

  it("only enables the search with a URL or both a school and a team", async () => {
    mockFetch([{ method: "GET", match: API, respond: { configured: true, pages: [] } }]);
    mount(<CaselistTeamSyncPanel />);
    await flush();
    const submitButton = () => button("Find & sync");
    expect(submitButton().disabled).toBe(true);
    change(field("School"), "Emory");
    expect(submitButton().disabled).toBe(true);
    change(field("Team"), "  ");
    expect(submitButton().disabled).toBe(true);
    change(field("Team"), "Gannon & Young");
    expect(submitButton().disabled).toBe(false);
    change(field("School"), "");
    change(field("Team"), "");
    change(field("openCaselist page URL"), " https://x.test/a ");
    expect(submitButton().disabled).toBe(false);
  });

  it("does not submit an empty form", async () => {
    const { calls } = mockFetch([{ method: "GET", match: API, respond: { configured: true, pages: [] } }]);
    mount(<CaselistTeamSyncPanel />);
    await flush();
    submit(document.querySelector("form")!);
    await flush();
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });

  it("searches by dataset, school and team, then fetches each pending file in order", async () => {
    const delays = skipLongWaits();
    const bodies: any[] = [];
    mockFetch([
      { method: "GET", match: API, respond: { configured: true, pages: [] } },
      {
        method: "POST",
        match: API,
        respond: (call: FetchCall) => {
          bodies.push(call.body);
          const body = call.body as any;
          if (body.action === "pages") {
            return { pages: [teamPage(), teamPage({ id: "p2", caselistLabel: "NDT/CEDA 2025-26", rounds: 3, cites: 4 })], pendingFiles: ["a/one.docx", "b/two.docx"] };
          }
          return { ok: true };
        },
      },
    ]);
    mount(<CaselistTeamSyncPanel />);
    await flush();
    change(document.querySelector("select[aria-label='Format']")!, "hspf");
    change(field("School"), " Emory ");
    change(field("Team"), " Gannon & Young ");
    await clickAsync(button("Find & sync"));
    await flush(10);

    expect(bodies).toEqual([
      { action: "pages", dataset: "hspf", school: "Emory", team: "Gannon & Young" },
      { action: "file", path: "a/one.docx" },
      { action: "file", path: "b/two.docx" },
    ]);
    expect(delays).toEqual([6500]);
    const text = bodyText();
    expect(text).toContain("Found 2 seasons: NDT/CEDA 2026-27 (12 rounds, 30 cites) · NDT/CEDA 2025-26 (3 rounds, 4 cites)");
    expect(text).toContain("Files: 2 / 2 stored");
    expect(text).not.toContain("failed");
    expect(button("Find & sync").disabled).toBe(false);
  });

  it("prefers a pasted URL over the school and team", async () => {
    const bodies: any[] = [];
    mockFetch([
      { method: "GET", match: API, respond: { configured: true, pages: [] } },
      { method: "POST", match: API, respond: (call: FetchCall) => (bodies.push(call.body), { pages: [teamPage()], pendingFiles: [] }) },
    ]);
    mount(<CaselistTeamSyncPanel />);
    await flush();
    change(field("School"), "Emory");
    change(field("Team"), "GaYo");
    change(field("openCaselist page URL"), " https://opencaselist.com/ndtceda26/Emory/GaYo ");
    submit(document.querySelector("form")!);
    await flush(5);
    expect(bodies).toEqual([{ action: "pages", url: "https://opencaselist.com/ndtceda26/Emory/GaYo" }]);
    expect(bodyText()).toContain("Found 1 season:");
    expect(bodyText()).toContain("Files: 0 / 0 stored");
  });

  it("reports when no team page matches, and server errors", async () => {
    mockFetch([
      { method: "GET", match: API, respond: { configured: true, pages: [] } },
      { method: "POST", match: API, respond: { pages: [] } },
    ]);
    mount(<CaselistTeamSyncPanel />);
    await flush();
    change(field("openCaselist page URL"), "https://x.test");
    await clickAsync(button("Find & sync"));
    expect(bodyText()).toContain("No matching team page on openCaselist for that school and team.");
    expect(bodyText()).not.toContain("Found");
    cleanup();

    mockFetch([
      { method: "GET", match: API, respond: { configured: true, pages: [] } },
      { method: "POST", match: API, respond: { error: "Bad credentials" }, status: 401 },
    ]);
    mount(<CaselistTeamSyncPanel />);
    await flush();
    change(field("openCaselist page URL"), "https://x.test");
    await clickAsync(button("Find & sync"));
    expect(bodyText()).toContain("Bad credentials");
    cleanup();

    mockFetch([
      { method: "GET", match: API, respond: { configured: true, pages: [] } },
      { method: "POST", match: API, respond: new Response("<html>", { status: 502 }) },
    ]);
    mount(<CaselistTeamSyncPanel />);
    await flush();
    change(field("openCaselist page URL"), "https://x.test");
    await clickAsync(button("Find & sync"));
    expect(bodyText()).toContain("HTTP 502");
  });

  it("surfaces a thrown network error and re-enables the form", async () => {
    globalThis.fetch = vi.fn(async (_u: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST") throw new Error("socket closed");
      return jsonResponse({ configured: true, pages: [] });
    }) as unknown as typeof fetch;
    mount(<CaselistTeamSyncPanel />);
    await flush();
    change(field("openCaselist page URL"), "https://x.test");
    await clickAsync(button("Find & sync"));
    expect(bodyText()).toContain("socket closed");
    expect(button("Find & sync").disabled).toBe(false);
  });

  it("records failed files, naming each by its file name", async () => {
    skipLongWaits();
    mockFetch([
      { method: "GET", match: API, respond: { configured: true, pages: [] } },
      {
        method: "POST",
        match: API,
        respond: (call: FetchCall) => {
          const body = call.body as any;
          if (body.action === "pages") return { pages: [teamPage()], pendingFiles: ["x/y/bad.docx", "good.docx", "x/worse.docx"] };
          if (body.path.endsWith("bad.docx")) return jsonResponse({ error: "Not an open-source file" }, 422);
          if (body.path.endsWith("worse.docx")) return jsonResponse({}, 500);
          return { ok: true };
        },
      },
    ]);
    mount(<CaselistTeamSyncPanel />);
    await flush();
    change(field("openCaselist page URL"), "https://x.test");
    await clickAsync(button("Find & sync"));
    await flush(10);
    const text = bodyText();
    expect(text).toContain("Files: 3 / 3 stored, 2 failed");
    expect(text).toContain("bad.docx: Not an open-source file");
    expect(text).toContain("worse.docx: HTTP 500");
    expect(text).not.toContain("good.docx:");
  });

  it("waits out a rate limit once, then retries the same file", async () => {
    const delays = skipLongWaits();
    const paths: string[] = [];
    let first = true;
    mockFetch([
      { method: "GET", match: API, respond: { configured: true, pages: [] } },
      {
        method: "POST",
        match: API,
        respond: (call: FetchCall) => {
          const body = call.body as any;
          if (body.action === "pages") return { pages: [teamPage()], pendingFiles: ["slow.docx"] };
          paths.push(body.path);
          if (first) {
            first = false;
            return jsonResponse({ error: "rate limited" }, 429);
          }
          return { ok: true };
        },
      },
    ]);
    mount(<CaselistTeamSyncPanel />);
    await flush();
    change(field("openCaselist page URL"), "https://x.test");
    await clickAsync(button("Find & sync"));
    await flush(10);
    expect(paths).toEqual(["slow.docx", "slow.docx"]);
    expect(delays).toEqual([61_000]);
    expect(bodyText()).toContain("Files: 1 / 1 stored");
    expect(bodyText()).not.toContain("failed");
  });

  it("records a file that is still rate limited after the wait as failed", async () => {
    skipLongWaits();
    mockFetch([
      { method: "GET", match: API, respond: { configured: true, pages: [] } },
      {
        method: "POST",
        match: API,
        respond: (call: FetchCall) =>
          (call.body as any).action === "pages"
            ? { pages: [teamPage()], pendingFiles: ["slow.docx"] }
            : jsonResponse({ error: "rate limited" }, 429),
      },
    ]);
    mount(<CaselistTeamSyncPanel />);
    await flush();
    change(field("openCaselist page URL"), "https://x.test");
    await clickAsync(button("Find & sync"));
    await flush(10);
    expect(bodyText()).toContain("Files: 1 / 1 stored, 1 failed");
    expect(bodyText()).toContain("slow.docx: rate limited");
  });

  it("shows which file is being fetched and Stop prevents further files", async () => {
    let release!: (r: Response) => void;
    const paths: string[] = [];
    globalThis.fetch = vi.fn(async (_u: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method !== "POST") return jsonResponse({ configured: true, pages: [] });
      const body = JSON.parse(init.body as string);
      if (body.action === "pages") return jsonResponse({ pages: [teamPage()], pendingFiles: ["d/first.docx", "d/second.docx"] });
      paths.push(body.path);
      return new Promise<Response>((resolve) => (release = resolve));
    }) as unknown as typeof fetch;
    mount(<CaselistTeamSyncPanel />);
    await flush();
    change(field("openCaselist page URL"), "https://x.test");
    await clickAsync(button("Find & sync"));
    await flush();
    expect(bodyText()).toContain("Files: 0 / 2 stored — fetching first.docx");
    expect(button("Syncing…").disabled).toBe(true);

    await clickAsync(button("Stop"));
    await act(async () => release(jsonResponse({ ok: true })));
    await flush(5);
    expect(paths).toEqual(["d/first.docx"]);
    expect(bodyText()).toContain("Files: 1 / 2 stored");
    expect(document.body.textContent).not.toContain("fetching");
    expect(button("Find & sync").disabled).toBe(false);
  });

  it("does not wait out a rate limit once stopped", async () => {
    let release!: (r: Response) => void;
    const delays = skipLongWaits();
    let fileCalls = 0;
    globalThis.fetch = vi.fn(async (_u: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method !== "POST") return jsonResponse({ configured: true, pages: [] });
      const body = JSON.parse(init.body as string);
      if (body.action === "pages") return jsonResponse({ pages: [teamPage()], pendingFiles: ["only.docx"] });
      fileCalls += 1;
      return new Promise<Response>((resolve) => (release = resolve));
    }) as unknown as typeof fetch;
    mount(<CaselistTeamSyncPanel />);
    await flush();
    change(field("openCaselist page URL"), "https://x.test");
    await clickAsync(button("Find & sync"));
    await flush();
    await clickAsync(button("Stop"));
    await act(async () => release(jsonResponse({ error: "slow down" }, 429)));
    await flush(5);
    expect(fileCalls).toBe(1);
    expect(delays).toEqual([]);
    expect(bodyText()).toContain("only.docx: slow down");
  });

  it("resyncs a listed page by its URL and refreshes the list afterwards", async () => {
    const bodies: any[] = [];
    let list = [teamPage()];
    const { calls } = mockFetch([
      { method: "GET", match: API, respond: () => ({ configured: true, pages: list }) },
      {
        method: "POST",
        match: API,
        respond: (call: FetchCall) => {
          bodies.push(call.body);
          list = [teamPage({ storedFiles: 4 })];
          return { pages: list, pendingFiles: [] };
        },
      },
    ]);
    mount(<CaselistTeamSyncPanel />);
    await flush();
    expect(bodyText()).toContain("3 / 4");
    await clickAsync(button("Resync"));
    await flush();
    expect(bodies).toEqual([{ action: "pages", url: "https://opencaselist.com/ndtceda26/Emory/GaYo" }]);
    expect(calls.filter((c) => c.method === "GET")).toHaveLength(2);
    expect(bodyText()).toContain("4 / 4");
    expect(bodyText()).toContain("Found 1 season:");
  });

  it("pluralises the season count", async () => {
    mockFetch([
      { method: "GET", match: API, respond: { configured: true, pages: [] } },
      { method: "POST", match: API, respond: { pages: [teamPage()] } },
    ]);
    mount(<CaselistTeamSyncPanel />);
    await flush();
    change(field("openCaselist page URL"), "https://x.test");
    await clickAsync(button("Find & sync"));
    expect(bodyText()).toContain("Found 1 season:");
    expect(bodyText()).not.toContain("1 seasons");
  });
});
