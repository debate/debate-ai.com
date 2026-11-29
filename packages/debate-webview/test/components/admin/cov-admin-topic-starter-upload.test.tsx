/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { TopicStarterUpload } from "../../../src/components/admin/topic-starters/TopicStarterUpload";
import {
  CURRENT_SEASON,
  caselistSeasons,
  caselistsForSeason,
  seasonLabel,
} from "@debate-ai/research-evidence/src/caselist/caselist-config";
import { findTopicByCode, topicsForFormat } from "@debate-ai/reason-docs/lib/reason-docs/topic-codes";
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
} from "../../helpers/dom";
import type { FetchCall } from "../../helpers/dom";

const SYNC = "/api/admin/topic-starters/sync";
const LIST = "/api/admin/topic-starters";

function job(over: Record<string, unknown> = {}) {
  return {
    id: "tsi_1",
    caselistSlug: "hspolicy26",
    caselistLabel: "HS Policy 2026-27",
    archiveFileName: "hspolicy26-all.zip",
    topicCode: "vcx27",
    year: 2027,
    published: true,
    status: "queued",
    found: 0,
    imported: 0,
    failed: 0,
    failures: [],
    error: null,
    createdAt: "2026-11-12T00:00:00.000Z",
    startedAt: null,
    finishedAt: null,
    ...over,
  };
}

const selectEl = (label: string) => document.querySelector(`select[aria-label='${label}']`) as HTMLSelectElement;
const statusBoxes = () => [...document.querySelectorAll("[role=status]")];

async function tick() {
  await act(async () => {
    vi.advanceTimersByTime(3000);
  });
  await flush();
}

beforeAll(installDomShims);
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("TopicStarterUpload pickers", () => {
  it("lists the seasons, marking the current one, and the season's caselists", () => {
    mockFetch([{ method: "GET", match: LIST, respond: { items: [] } }]);
    mount(<TopicStarterUpload />);
    const seasons = [...selectEl("Season").options].map((o) => o.textContent);
    expect(seasons).toEqual(caselistSeasons().map((s) => `${seasonLabel(s)}${s === CURRENT_SEASON ? " (this season)" : ""}`));
    expect(selectEl("Season").value).toBe(String(CURRENT_SEASON));
    expect([...selectEl("Caselist").options].map((o) => o.value)).toEqual(caselistsForSeason().map((c) => c.slug));
    expect(selectEl("Caselist").value).toBe(caselistsForSeason()[0].slug);
  });

  it("changing the season resets the caselist to that season's first", () => {
    mockFetch([{ method: "GET", match: LIST, respond: { items: [] } }]);
    mount(<TopicStarterUpload />);
    const older = caselistSeasons().find((s) => s !== CURRENT_SEASON)!;
    change(selectEl("Season"), String(older));
    expect([...selectEl("Caselist").options].map((o) => o.value)).toEqual(caselistsForSeason(older).map((c) => c.slug));
    expect(selectEl("Caselist").value).toBe(caselistsForSeason(older)[0].slug);
    const second = caselistsForSeason(older)[1];
    if (second) {
      change(selectEl("Caselist"), second.slug);
      expect(selectEl("Caselist").value).toBe(second.slug);
    }
  });

  it("switching format keeps the year when possible, and the chosen topic shows in the helper text and library", async () => {
    mockFetch([{ method: "GET", match: LIST, respond: { items: [] } }]);
    mount(<TopicStarterUpload />);
    const before = findTopicByCode(selectEl("Topic").value)!;
    change(selectEl("Format"), "pf");
    const after = findTopicByCode(selectEl("Topic").value)!;
    expect(after.format).toBe("pf");
    expect(after.year).toBe(topicsForFormat("pf").find((t) => t.year === before.year)?.year ?? topicsForFormat("pf")[0].year);
    expect(bodyText()).toContain(after.name);
    const other = topicsForFormat("pf").find((t) => t.code !== after.code)!;
    change(selectEl("Topic"), other.code);
    expect(selectEl("Topic").value).toBe(other.code);
  });
});

describe("TopicStarterUpload sync start", () => {
  it("sends the caselist, topic and sharing, showing Uploading… while starting", async () => {
    let release!: (r: Response) => void;
    let body: unknown;
    globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST") {
        body = JSON.parse(init.body as string);
        return new Promise<Response>((resolve) => (release = resolve));
      }
      return jsonResponse({ items: [] });
    }) as unknown as typeof fetch;
    mount(<TopicStarterUpload />);
    await clickAsync(button("Sync from openCaselist"));
    expect(button("Uploading…").disabled).toBe(true);
    await act(async () => release(jsonResponse({ job: job() })));
    await flush();
    expect(body).toEqual({ caselist: caselistsForSeason()[0].slug, topicCode: selectEl("Topic").value, published: true });
    expect(button("Syncing…").disabled).toBe(true);
  });

  it("shows an error when the response has no job, falling back to the HTTP status", async () => {
    mockFetch([
      { method: "POST", match: SYNC, respond: { ok: true }, once: true },
      { method: "POST", match: SYNC, respond: {}, status: 500 },
      { method: "GET", match: LIST, respond: { items: [] } },
    ]);
    mount(<TopicStarterUpload />);
    await clickAsync(button("Sync from openCaselist"));
    expect(bodyText()).toContain("The sync could not start (HTTP 200).");
    await clickAsync(button("Sync from openCaselist"));
    expect(bodyText()).toContain("The sync could not start (HTTP 500).");
    expect(statusBoxes()).toHaveLength(1);
  });

  it("clears a previous start error when the next attempt begins", async () => {
    mockFetch([
      { method: "POST", match: SYNC, respond: { error: "Archive missing" }, status: 404, once: true },
      { method: "POST", match: SYNC, respond: { job: job({ status: "succeeded", found: 1, imported: 1 }) } },
      { method: "GET", match: LIST, respond: { items: [] } },
    ]);
    mount(<TopicStarterUpload />);
    await clickAsync(button("Sync from openCaselist"));
    expect(bodyText()).toContain("Archive missing");
    await clickAsync(button("Sync from openCaselist"));
    expect(bodyText()).not.toContain("Archive missing");
  });
});

describe("TopicStarterUpload job tracking", () => {
  it("polls a queued job to completion, then reloads the library and tells the parent once", async () => {
    const onImported = vi.fn();
    const polls: string[] = [];
    const sequence = [job({ status: "processing", found: 3, imported: 1 }), job({ status: "processing", found: 1, imported: 0 }), job({ status: "succeeded", found: 3, imported: 3, finishedAt: "2026-11-12T00:00:05.000Z" })];
    const { calls } = mockFetch([
      { method: "POST", match: SYNC, respond: { job: job() } },
      { method: "GET", match: `${SYNC}?jobId=`, respond: (call: FetchCall) => (polls.push(call.url), { job: sequence.shift() }) },
      { method: "GET", match: LIST, respond: { items: [] } },
    ]);
    mount(<TopicStarterUpload onImported={onImported} />);
    await clickAsync(button("Sync from openCaselist"));
    expect(bodyText()).toContain("hspolicy26-all.zip is stored in R2. Waiting for a background pass to convert it.");
    expect(bodyText()).toContain("HS Policy 2026-27 · queued");
    const treeLoads = () => calls.filter((c) => c.method === "GET" && c.url === LIST).length;
    const before = treeLoads();

    await tick();
    expect(polls).toEqual(["/api/admin/topic-starters/sync?jobId=tsi_1"]);
    expect(bodyText()).toContain("Converting hspolicy26-all.zip — 1 of 3 files.");
    expect(onImported).not.toHaveBeenCalled();

    await tick();
    expect(bodyText()).toContain("Converting hspolicy26-all.zip — 0 of 1 file.");

    await tick();
    expect(bodyText()).toContain("3 files converted to .cmir and added to Topic Starters under");
    expect(bodyText()).toContain("HS Policy 2026-27 · succeeded · ");
    expect(onImported).toHaveBeenCalledTimes(1);
    expect(treeLoads()).toBe(before + 1);
    expect(button("Sync from openCaselist").disabled).toBe(false);

    // A finished job is no longer polled.
    await tick();
    await tick();
    expect(polls).toHaveLength(3);
    expect(onImported).toHaveBeenCalledTimes(1);
  });

  it("summarises a processing job that has not counted its files yet", async () => {
    mockFetch([
      { method: "POST", match: SYNC, respond: { job: job({ status: "processing" }) } },
      { method: "GET", match: LIST, respond: { items: [] } },
    ]);
    mount(<TopicStarterUpload />);
    await clickAsync(button("Sync from openCaselist"));
    expect(bodyText()).toContain("Converting hspolicy26-all.zip.");
  });

  it("shows a failed job's error, or a generic message", async () => {
    mockFetch([
      { method: "POST", match: SYNC, respond: { job: job({ status: "failed", error: "R2 write failed" }) }, once: true },
      { method: "POST", match: SYNC, respond: { job: job({ id: "tsi_2", status: "failed" }) } },
      { method: "GET", match: LIST, respond: { items: [] } },
    ]);
    const onImported = vi.fn();
    mount(<TopicStarterUpload onImported={onImported} />);
    await clickAsync(button("Sync from openCaselist"));
    expect(statusBoxes()[0].textContent).toContain("R2 write failed");
    expect(statusBoxes()[0].className).toContain("destructive");
    await clickAsync(button("Sync from openCaselist"));
    expect(bodyText()).toContain("The sync failed.");
    expect(onImported).not.toHaveBeenCalled();
  });

  it("a partial job shows its failures and still reloads the library", async () => {
    const onImported = vi.fn();
    mockFetch([
      {
        method: "POST",
        match: SYNC,
        respond: { job: job({ status: "partial", found: 2, imported: 1, failed: 1, failures: [{ path: "a/bad.docx", code: "PARSE", reason: "Corrupt" }] }) },
      },
      { method: "GET", match: LIST, respond: { items: [] } },
    ]);
    mount(<TopicStarterUpload onImported={onImported} />);
    await clickAsync(button("Sync from openCaselist"));
    const box = statusBoxes()[0];
    expect(box.textContent).toContain("1 of 2 files imported; 1 failed.");
    expect(box.textContent).toContain("a/bad.docx");
    expect(box.textContent).toContain("Corrupt");
    expect(box.className).toContain("amber");
    expect(onImported).toHaveBeenCalledTimes(1);
  });

  it("Clear drops an in-flight job and stops polling", async () => {
    const { calls } = mockFetch([
      { method: "POST", match: SYNC, respond: { job: job() } },
      { method: "GET", match: `${SYNC}?jobId=`, respond: { job: job({ status: "processing" }) } },
      { method: "GET", match: LIST, respond: { items: [] } },
    ]);
    mount(<TopicStarterUpload />);
    await clickAsync(button("Sync from openCaselist"));
    await clickAsync(button("Clear"));
    expect(statusBoxes()).toHaveLength(0);
    expect(button("Sync from openCaselist").disabled).toBe(false);
    await tick();
    expect(calls.filter((c) => c.url.includes("jobId="))).toHaveLength(0);
  });

  it("ignores a dropped or unusable poll and keeps the current status", async () => {
    let n = 0;
    const { calls } = mockFetch([
      { method: "POST", match: SYNC, respond: { job: job() } },
      {
        method: "GET",
        match: `${SYNC}?jobId=`,
        respond: () => {
          n += 1;
          if (n === 1) throw new Error("socket");
          if (n === 2) return new Response("<html>", { status: 500 });
          if (n === 3) return {};
          return { job: job({ status: "succeeded", found: 1, imported: 1 }) };
        },
      },
      { method: "GET", match: LIST, respond: { items: [] } },
    ]);
    mount(<TopicStarterUpload />);
    await clickAsync(button("Sync from openCaselist"));
    for (let i = 0; i < 3; i++) {
      await tick();
      expect(bodyText()).toContain("Waiting for a background pass");
    }
    await tick();
    expect(bodyText()).toContain("1 file converted");
    expect(calls.filter((c) => c.url.includes("jobId="))).toHaveLength(4);
  });
});
