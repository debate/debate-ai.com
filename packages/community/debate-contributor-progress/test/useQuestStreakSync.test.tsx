// @vitest-environment jsdom
/**
 * @fileoverview Tests for `hooks/useQuestStreakSync.ts` — the mount-time
 * merge of a contributor's account-synced streak freezes, reminder opt-in
 * and mission-result days into the local stores, the push helpers, and how a
 * change the account didn't get is caught up.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createElement } from "react";

import { useQuestStreakSync, type UseQuestStreakSyncResult } from "../src/hooks/useQuestStreakSync";
import { listStreakFreezeDayKeysForContributor, mergeRemoteStreakFreezeDayKeys } from "../src/state/streakFreezes";
import { isStreakLapseReminderEnabled, setStreakLapseReminderEnabled } from "../src/state/streakLapseReminders";
import { listDailyMissionResultsForContributor } from "../src/state/dailyMissionResults";
import { flush, mount } from "./helpers/mount";
import type { Mounted } from "./helpers/mount";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let latest: UseQuestStreakSyncResult;
function Harness({ contributorId, onMerged }: { contributorId?: string; onMerged?: () => void }) {
  latest = useQuestStreakSync(contributorId, onMerged);
  return null;
}

type FetchMock = ReturnType<typeof vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>>;
let fetchMock: FetchMock;
let view: Mounted;

function respondWith(get: () => Response) {
  fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) =>
    init?.method === "PUT" ? new Response("{}", { status: 200 }) : get(),
  );
  vi.stubGlobal("fetch", fetchMock);
}

const putBodies = () =>
  fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT").map(([, init]) => JSON.parse(String(init?.body)));

beforeEach(() => {
  localStorage.clear();
});

afterEach(async () => {
  await view?.unmount();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("useQuestStreakSync", () => {
  it("is immediately loaded with no fetch and no-op pushes when no contributor is given", async () => {
    respondWith(() => new Response("{}"));
    view = await mount(createElement(Harness, {}));
    expect(latest.loaded).toBe(true);
    latest.pushFreezeDayKey("2026-01-01");
    latest.pushLapseReminderEnabled(true);
    latest.pushMissionResultDay({ dayKey: "2026-01-01", isComplete: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("merges every remote field into the local stores and reports the merge", async () => {
    respondWith(
      () =>
        new Response(
          JSON.stringify({
            questStreakSync: {
              lapseReminderEnabled: true,
              freezeDayKeys: ["2026-01-05"],
              missionResultDays: [{ dayKey: "2026-01-04", isComplete: true }],
            },
          }),
        ),
    );
    const onMerged = vi.fn();
    view = await mount(createElement(Harness, { contributorId: "alice", onMerged }));
    await flush(async () => {});

    expect(latest.loaded).toBe(true);
    expect(onMerged).toHaveBeenCalledTimes(1);
    expect(listStreakFreezeDayKeysForContributor("alice")).toEqual(["2026-01-05"]);
    expect(isStreakLapseReminderEnabled("alice")).toBe(true);
    expect(listDailyMissionResultsForContributor("alice").map((r) => r.dayKey)).toEqual(["2026-01-04"]);

    // Remote is now known to be available, so pushes go out.
    latest.pushFreezeDayKey("2026-01-06");
    latest.pushLapseReminderEnabled(false);
    latest.pushMissionResultDay({ dayKey: "2026-01-06", isComplete: false });
    await flush(async () => {});
    expect(putBodies()).toEqual([
      { recordStreakFreezeDayKey: "2026-01-06" },
      { setLapseReminderEnabled: false },
      { recordMissionResultDay: { dayKey: "2026-01-06", isComplete: false } },
    ]);
  });

  it("doesn't call onMerged when the remote payload adds nothing new", async () => {
    respondWith(
      () => new Response(JSON.stringify({ questStreakSync: { lapseReminderEnabled: false, freezeDayKeys: [] } })),
    );
    const onMerged = vi.fn();
    view = await mount(createElement(Harness, { contributorId: "bob", onMerged }));
    await flush(async () => {});
    expect(latest.loaded).toBe(true);
    expect(onMerged).not.toHaveBeenCalled();
  });

  it("treats an account with no stored payload as available but merges nothing", async () => {
    respondWith(() => new Response(JSON.stringify({})));
    const onMerged = vi.fn();
    view = await mount(createElement(Harness, { contributorId: "carol", onMerged }));
    await flush(async () => {});
    expect(onMerged).not.toHaveBeenCalled();
    latest.pushFreezeDayKey("2026-01-07");
    await flush(async () => {});
    expect(putBodies()).toEqual([{ recordStreakFreezeDayKey: "2026-01-07" }]);
  });

  it("stays local-only when signed out", async () => {
    respondWith(() => new Response(null, { status: 401 }));
    view = await mount(createElement(Harness, { contributorId: "dan" }));
    await flush(async () => {});
    expect(latest.loaded).toBe(true);
    latest.pushFreezeDayKey("2026-01-08");
    latest.pushLapseReminderEnabled(true);
    latest.pushMissionResultDay({ dayKey: "2026-01-08", isComplete: true });
    await flush(async () => {});
    expect(putBodies()).toEqual([]);
  });

  it("still finishes loading when the account fetch fails", async () => {
    respondWith(() => new Response(JSON.stringify({ error: "boom" }), { status: 500 }));
    view = await mount(createElement(Harness, { contributorId: "erin" }));
    await flush(async () => {});
    expect(latest.loaded).toBe(true);
    latest.pushFreezeDayKey("2026-01-09");
    await flush(async () => {});
    expect(putBodies()).toEqual([]);
  });

  it("swallows a failed push", async () => {
    fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) =>
      init?.method === "PUT"
        ? new Response(JSON.stringify({ error: "nope" }), { status: 500 })
        : new Response(JSON.stringify({})),
    );
    vi.stubGlobal("fetch", fetchMock);
    view = await mount(createElement(Harness, { contributorId: "gil" }));
    await flush(async () => {});
    latest.pushFreezeDayKey("2026-01-10");
    latest.pushLapseReminderEnabled(true);
    latest.pushMissionResultDay({ dayKey: "2026-01-10", isComplete: true });
    await flush(async () => {});
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(3);
  });

  it("ignores a fetch that resolves after the contributor changed", async () => {
    let resolveFirst: (response: Response) => void = () => {};
    fetchMock = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        init?.method === "PUT"
          ? Promise.resolve(new Response("{}"))
          : fetchMock.mock.calls.length === 1
            ? new Promise<Response>((resolve) => {
                resolveFirst = resolve;
              })
            : Promise.resolve(new Response(null, { status: 401 })),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onMerged = vi.fn();
    view = await mount(createElement(Harness, { contributorId: "first", onMerged }));
    await view.rerender(createElement(Harness, { contributorId: "second", onMerged }));
    await flush(async () => {
      resolveFirst(
        new Response(JSON.stringify({ questStreakSync: { lapseReminderEnabled: true, freezeDayKeys: ["2026-01-01"] } })),
      );
    });
    await flush(async () => {});
    expect(onMerged).not.toHaveBeenCalled();
    expect(listStreakFreezeDayKeysForContributor("first")).toEqual([]);
    expect(latest.loaded).toBe(true);
  });
});

/**
 * An in-memory `/api/settings` that, like the real route, reads the stored
 * value when a PUT arrives and writes the result back later.
 */
function mockAccount() {
  const account = {
    stored: null as null | { lapseReminderEnabled: boolean; freezeDayKeys: string[]; missionResultDays?: unknown[] },
    failPuts: false,
    failLoads: false,
    holdLoad: null as Promise<void> | null,
  };
  fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method !== "PUT") {
      const body = JSON.stringify({ questStreakSync: account.stored });
      await account.holdLoad;
      return account.failLoads ? new Response("{}", { status: 500 }) : new Response(body);
    }
    if (account.failPuts) return new Response("{}", { status: 503 });
    const op = JSON.parse(String(init.body));
    const base = account.stored ?? { lapseReminderEnabled: false, freezeDayKeys: [] };
    await new Promise((resolve) => setTimeout(resolve, 1));
    if ("recordStreakFreezeDayKey" in op) {
      account.stored = { ...base, freezeDayKeys: [...base.freezeDayKeys, op.recordStreakFreezeDayKey] };
    } else if ("setLapseReminderEnabled" in op) {
      account.stored = { ...base, lapseReminderEnabled: op.setLapseReminderEnabled };
    } else {
      account.stored = { ...base, missionResultDays: [...(base.missionResultDays ?? []), op.recordMissionResultDay] };
    }
    return new Response("{}");
  });
  vi.stubGlobal("fetch", fetchMock);
  return account;
}

const settle = () => flush(() => new Promise<void>((resolve) => setTimeout(resolve, 40)));
const PENDING_KEY = "streakLapseReminders:pendingAccountChanges";

/** What the panel does on a click: the local store first, then the push. */
const spendFreeze = (dayKey: string) => {
  mergeRemoteStreakFreezeDayKeys("alice", [dayKey]);
  latest.pushFreezeDayKey(dayKey);
};
const toggleReminder = (enabled: boolean) => {
  setStreakLapseReminderEnabled("alice", enabled);
  latest.pushLapseReminderEnabled(enabled);
};

describe("useQuestStreakSync catch-up", () => {
  it("sends changes made while the account was still loading", async () => {
    const account = mockAccount();
    account.stored = { lapseReminderEnabled: true, freezeDayKeys: ["2026-01-01"] };
    setStreakLapseReminderEnabled("alice", true);
    let answerLoad = () => {};
    account.holdLoad = new Promise((resolve) => (answerLoad = resolve));
    view = await mount(createElement(Harness, { contributorId: "alice" }));

    spendFreeze("2026-01-05");
    toggleReminder(false);
    latest.pushMissionResultDay({ dayKey: "2026-01-06", isComplete: false });
    latest.pushMissionResultDay({ dayKey: "2026-01-06", isComplete: true });
    expect(putBodies()).toEqual([]);

    answerLoad();
    await settle();
    expect(account.stored).toEqual({
      lapseReminderEnabled: false,
      freezeDayKeys: ["2026-01-01", "2026-01-05"],
      missionResultDays: [{ dayKey: "2026-01-06", isComplete: true }],
    });
    expect(isStreakLapseReminderEnabled("alice")).toBe(false);
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it("sends a freeze and an opt-out whose save failed on the next load", async () => {
    const account = mockAccount();
    account.stored = { lapseReminderEnabled: true, freezeDayKeys: [] };
    view = await mount(createElement(Harness, { contributorId: "alice" }));
    await settle();
    account.failPuts = true;
    spendFreeze("2026-01-05");
    toggleReminder(false);
    await settle();
    await view.unmount();

    account.failPuts = false;
    view = await mount(createElement(Harness, { contributorId: "alice" }));
    await settle();
    expect(isStreakLapseReminderEnabled("alice")).toBe(false);
    expect(account.stored).toEqual({ lapseReminderEnabled: false, freezeDayKeys: ["2026-01-05"] });
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it("keeps an opt-out made on a page whose account load failed", async () => {
    const account = mockAccount();
    account.stored = { lapseReminderEnabled: true, freezeDayKeys: [] };
    account.failLoads = true;
    setStreakLapseReminderEnabled("alice", true);
    view = await mount(createElement(Harness, { contributorId: "alice" }));
    await settle();
    toggleReminder(false);
    await view.unmount();

    account.failLoads = false;
    view = await mount(createElement(Harness, { contributorId: "alice" }));
    await settle();
    expect(isStreakLapseReminderEnabled("alice")).toBe(false);
    expect(account.stored.lapseReminderEnabled).toBe(false);
  });

  it("sends quick changes one at a time so none overwrites another", async () => {
    const account = mockAccount();
    view = await mount(createElement(Harness, { contributorId: "alice" }));
    await settle();
    spendFreeze("2026-01-05");
    spendFreeze("2026-01-09");
    toggleReminder(true);
    toggleReminder(false);
    toggleReminder(true);
    await settle();
    expect(account.stored).toEqual({ lapseReminderEnabled: true, freezeDayKeys: ["2026-01-05", "2026-01-09"] });
    expect(putBodies().filter((body) => "setLapseReminderEnabled" in body)).toHaveLength(1);
  });

  it("sends nothing when the account already has everything", async () => {
    const account = mockAccount();
    account.stored = { lapseReminderEnabled: true, freezeDayKeys: ["2026-01-05"] };
    mergeRemoteStreakFreezeDayKeys("alice", ["2026-01-05"]);
    mergeRemoteStreakFreezeDayKeys("bob", ["2026-01-08"]);
    view = await mount(createElement(Harness, { contributorId: "alice" }));
    await settle();
    expect(putBodies()).toEqual([]);
  });

  it("drops queued ops once another contributor is signed in, but not on unmount", async () => {
    mockAccount();
    view = await mount(createElement(Harness, { contributorId: "alice" }));
    await settle();
    spendFreeze("2026-01-05");
    spendFreeze("2026-01-09");
    await view.rerender(createElement(Harness, { contributorId: "bob" }));
    await settle();
    expect(putBodies()).not.toContainEqual({ recordStreakFreezeDayKey: "2026-01-09" });

    latest.pushFreezeDayKey("2026-02-01");
    latest.pushFreezeDayKey("2026-02-02");
    await view.unmount();
    await settle();
    expect(putBodies()).toContainEqual({ recordStreakFreezeDayKey: "2026-02-02" });
  });
});
