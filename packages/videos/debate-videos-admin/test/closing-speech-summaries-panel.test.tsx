/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import {
  CLOSING_SPEECH_SUMMARIES_CURSOR_STORAGE_KEY,
  ClosingSpeechSummariesPanel,
  describeClosingSpeechSummariesResult,
  formatClosingSpeechSummariesProgress,
} from "../src/components/ClosingSpeechSummariesPanel";
import { bodyText, button, cleanup, clickAsync, flush, installDomShims, mockFetch, mount } from "./helpers/dom";

beforeAll(() => {
  installDomShims();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

const ENDPOINT = "/api/admin/videos/closing-speech-summaries";
const stats = { rounds: 400, withSummaries: 80, aiConfigured: true };

describe("formatClosingSpeechSummariesProgress", () => {
  const base = { checked: 12, generated: 4, skipped: 8, failed: 0, finished: false, stopped: false };
  it("reports the totals while running, stopped and done", () => {
    expect(formatClosingSpeechSummariesProgress(base)).toBe("Checked 12 · generated 4 · already done 8…");
    expect(formatClosingSpeechSummariesProgress({ ...base, failed: 1, stopped: true })).toContain("failed 1 — stopped.");
    expect(formatClosingSpeechSummariesProgress({ ...base, finished: true })).toMatch(/— done\.$/);
  });
});

describe("describeClosingSpeechSummariesResult", () => {
  it("names detection and summaries", () => {
    expect(
      describeClosingSpeechSummariesResult({
        videoId: "abcdefghijk",
        title: "Finals",
        publishedAt: "2026-11-20T00:00:00Z",
        status: "done",
        speeches: ["2NR", "2AR"],
        detected: true,
        summaries: ["2NR", "2AR"],
        outcomes: [],
        errors: [],
      }),
    ).toBe("Wrote detected speeches; summaries for 2NR, 2AR.");
  });
});

describe("ClosingSpeechSummariesPanel", () => {
  it("shows the counts, runs from the newest round and clears the cursor when done", async () => {
    const { calls } = mockFetch([
      { method: "GET", match: ENDPOINT, respond: stats },
      {
        method: "POST",
        match: ENDPOINT,
        respond: {
          scanned: 3,
          processed: 1,
          skipped: 2,
          failed: 0,
          results: [
            {
              videoId: "abcdefghijk",
              title: "Finals",
              publishedAt: "2026-11-20T00:00:00Z",
              status: "done",
              speeches: ["2NR", "2AR"],
              detected: true,
              summaries: ["2NR", "2AR"],
              outcomes: [],
              errors: [],
            },
          ],
          nextAfterId: "abcdefghijk",
          done: true,
        },
      },
    ]);
    mount(<ClosingSpeechSummariesPanel />);
    await flush();
    expect(bodyText()).toContain("80 of 400 rounds have at least one shared speech summary");

    await clickAsync(button("Detect & summarize last two on all rounds"));
    await flush();
    const posts = calls.filter((call) => call.method === "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0].body).toMatchObject({ afterId: null });
    expect(bodyText()).toContain("Finals (2026-11-20) — Wrote detected speeches; summaries for 2NR, 2AR.");
    expect(bodyText()).toContain("— done.");
    expect(window.localStorage.getItem(CLOSING_SPEECH_SUMMARIES_CURSOR_STORAGE_KEY)).toBeNull();
  });

  it("offers Resume from a saved cursor", async () => {
    window.localStorage.setItem(CLOSING_SPEECH_SUMMARIES_CURSOR_STORAGE_KEY, "zzz");
    mockFetch([{ method: "GET", match: ENDPOINT, respond: stats }]);
    mount(<ClosingSpeechSummariesPanel />);
    await flush();
    expect(button("Resume")).toBeTruthy();
    expect(bodyText()).toContain("Paused after zzz.");
  });
});
