/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { HsClassYearSyncPanel } from "../../../src/components/admin/data/HsClassYearSyncPanel";
import {
  bodyText,
  button,
  cleanup,
  clickAsync,
  flush,
  installDomShims,
  mockFetch,
  mount,
  type FetchCall,
} from "../../helpers/dom";

const API = "/api/admin/hs-class-year-sync";

beforeAll(() => installDomShims());
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function status(overrides: Record<string, unknown> = {}) {
  return {
    paused: false,
    status: "ready",
    params: {
      formats: ["hspf", "hsld", "hspolicy", "collegepolicy"],
      seasons: [2027, 2026, 2025, 2024],
    },
    unitIndex: 0,
    unitsTotal: 16,
    unitsDone: 0,
    current: null,
    lastRunAt: null,
    lastError: null,
    lastMessage: null,
    startedAt: null,
    finishedAt: null,
    done: false,
    guessesWritten: 0,
    ...overrides,
  };
}

describe("HsClassYearSyncPanel", () => {
  it("offers Find class years for all and runs batches until finished", async () => {
    const posts: unknown[] = [];
    mockFetch([
      { method: "GET", match: API, respond: status() },
      {
        method: "POST",
        match: API,
        respond: (call: FetchCall) => {
          const body = (call.body ?? {}) as { action?: string };
          posts.push(body);
          if (body.action === "configure") return status({ unitsTotal: 1, status: "ready" });
          if (body.action === "batch") {
            const batchCount = posts.filter((p) => (p as { action?: string }).action === "batch").length;
            if (batchCount === 1) {
              return {
                action: "scanned",
                label: "hspf 2026-27",
                message: "hspf 2026-27: 40 appearances",
                done: false,
                error: null,
                appearances: 40,
                unitsDone: 1,
                unitsTotal: 1,
                guessesWritten: 0,
              };
            }
            return {
              action: "finished",
              label: null,
              message: "Finished: wrote 20 class-year guesses",
              done: true,
              error: null,
              appearances: 0,
              unitsDone: 1,
              unitsTotal: 1,
              guessesWritten: 20,
            };
          }
          return status();
        },
      },
      { method: "GET", match: API, respond: status({ done: true, guessesWritten: 20, unitsDone: 1 }) },
    ]);

    mount(<HsClassYearSyncPanel />);
    await flush();
    expect(bodyText()).toContain("Infer debater class years");
    expect(bodyText()).toContain("College Policy");
    await clickAsync(button("Find class years for all"));
    await flush();
    expect(posts.some((p) => (p as { action?: string }).action === "configure")).toBe(true);
    expect(posts.filter((p) => (p as { action?: string }).action === "batch").length).toBeGreaterThanOrEqual(1);
    expect(bodyText()).toMatch(/Finished|appearances|guesses/i);
  });
});
