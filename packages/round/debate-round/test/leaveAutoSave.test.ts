/**
 * @fileoverview Flow auto-save as the page is hidden or closed, and what the
 * next page makes of a save that landed without its answer arriving. The saver
 * and the stores are real; the account is a fake that checks versions.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { SavedFlowRequestError } from "../src/round/saved-flows-client";
import { createFlowAutoSaver, FLOW_AUTO_SAVE_RETRY_MS } from "../src/state/flowAutoSave";
import {
  adoptUnansweredRoundSave,
  getFlowAccountStatus,
  getFlowAccountUpdatedAt,
  getRoundAccountStatus,
  recordFlowSavedToAccount,
  resetFlowAccountStatus,
} from "../src/state/flowAccountStatus";
import { hashRoundContent } from "../src/state/bulkRoundSave";
import { resetRestoreAccountBaselines, restoreAccountBaselinesOnce } from "../src/state/restoreAccountBaselines";
import { getUnansweredSaves, noteUnansweredSave } from "../src/state/unansweredSaves";
import type { Flow, Round } from "../src/types/flow";

const makeFlow = (id: number, content: string): Flow => ({
  id,
  content,
  level: 0,
  columns: ["1AC", "1NC"],
  invert: false,
  focus: false,
  index: 0,
  lastFocus: [0],
  children: [],
});

let data: Map<string, string>;
/** The account's rows. */
let rows: Map<number, { flow: Flow; version: number }>;
/** `"lost"`: the save lands but its answer doesn't. `"cut"`: it never arrives. */
let network: "ok" | "lost" | "cut";

const save = vi.fn(async (flow: Flow, opts: { baseUpdatedAt: string | null }): Promise<any> => {
  if (network === "cut") throw new TypeError("Failed to fetch");
  const row = rows.get(flow.id);
  if (row && opts.baseUpdatedAt !== `t${row.version}`) return { conflict: true, current: { updatedAt: `t${row.version}` } };
  const version = (row?.version ?? 0) + 1;
  rows.set(flow.id, { flow: structuredClone(flow), version });
  if (network === "lost") throw new TypeError("Failed to fetch");
  return { conflict: false, summary: { updatedAt: `t${version}` } };
});
const fetchSaved = vi.fn(async (id: number) => rows.get(id)?.flow ?? null);
const sources = {
  listFlows: async () => [...rows].map(([clientId, { version }]) => ({ clientId, updatedAt: `t${version}` })),
  listRounds: async () => [],
  fetchFlow: fetchSaved,
};
const newSaver = (mode: "saved" | "all" | "off" = "saved") => createFlowAutoSaver({ save, fetchSaved, getMode: () => mode });

function putOnAccount(id: number) {
  const flow = makeFlow(id, "saved");
  rows.set(id, { flow, version: 1 });
  recordFlowSavedToAccount(flow, "t1");
}

/** A reload: memory gone, localStorage kept. */
function reload() {
  const kept = new Map(data);
  resetFlowAccountStatus();
  resetRestoreAccountBaselines();
  data.clear();
  for (const [key, value] of kept) data.set(key, value);
}

beforeEach(() => {
  vi.useFakeTimers();
  data = new Map();
  rows = new Map();
  network = "ok";
  save.mockClear();
  fetchSaved.mockClear();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
});

afterEach(() => {
  resetFlowAccountStatus();
  resetRestoreAccountBaselines();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("leaving the page", () => {
  it("sends every edited flow at once, in requests that outlive the page", async () => {
    [1, 2, 3].forEach(putOnAccount);
    const saver = newSaver();
    saver.schedule([makeFlow(1, "a"), makeFlow(2, "b"), makeFlow(3, "saved")]);
    saver.leave();
    // Synchronously: a closing page runs nothing later.
    expect(save.mock.calls.map(([flow, opts]) => [flow.id, opts])).toEqual([
      [1, { baseUpdatedAt: "t1", requireExisting: true, keepalive: true }],
      [2, { baseUpdatedAt: "t1", requireExisting: true, keepalive: true }],
    ]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(save).toHaveBeenCalledTimes(2);
    expect(getFlowAccountStatus(makeFlow(1, "a"))).toBe("saved");
    expect(getUnansweredSaves("flows", 1)).toEqual([]);
  });

  it("sends nothing in 'off' mode, for flows not on the account, or once disposed", () => {
    putOnAccount(1);
    const off = newSaver("off");
    off.schedule([makeFlow(1, "a")]);
    off.leave();
    const saver = newSaver();
    saver.schedule([makeFlow(9, "never saved")]);
    saver.leave();
    saver.schedule([makeFlow(1, "a")]);
    saver.dispose();
    saver.leave();
    expect(save).not.toHaveBeenCalled();
  });

  it("lets a save under way finish before sending a newer edit of that flow", async () => {
    putOnAccount(1);
    const saver = newSaver();
    saver.schedule([makeFlow(1, "first")]);
    saver.leave();
    saver.schedule([makeFlow(1, "second")]);
    saver.leave();
    expect(save).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(0);
    expect(rows.get(1)).toEqual({ flow: makeFlow(1, "second"), version: 3 });
    expect(getFlowAccountStatus(makeFlow(1, "second"))).toBe("saved");
  });

  it("never lets a run that began earlier put an older edit back", async () => {
    [1, 2].forEach(putOnAccount);
    let answerFirst = () => {};
    save.mockImplementationOnce(
      () => new Promise((resolve) => (answerFirst = () => resolve({ conflict: false, summary: { updatedAt: "t2" } }))),
    );
    const saver = newSaver();
    saver.schedule([makeFlow(1, "a"), makeFlow(2, "older")]);
    const run = saver.flush();
    await vi.advanceTimersByTimeAsync(0);
    saver.schedule([makeFlow(1, "a"), makeFlow(2, "newer")]);
    saver.leave();
    await vi.advanceTimersByTimeAsync(0);
    answerFirst();
    await run;
    expect(rows.get(2)).toEqual({ flow: makeFlow(2, "newer"), version: 2 });
  });

  it("retries a failed one if the page was only hidden", async () => {
    putOnAccount(1);
    network = "cut";
    const saver = newSaver();
    saver.schedule([makeFlow(1, "a")]);
    saver.leave();
    await vi.advanceTimersByTimeAsync(0);
    network = "ok";
    await vi.advanceTimersByTimeAsync(FLOW_AUTO_SAVE_RETRY_MS);
    expect(getFlowAccountStatus(makeFlow(1, "a"))).toBe("saved");
  });
});

describe("after a reload", () => {
  /** Edits flow 1 to "a" and closes the page with the network as given. */
  function closeWithEdit(mode: "saved" | "all" = "saved") {
    const saver = newSaver(mode);
    saver.schedule([makeFlow(1, "a")]);
    saver.leave();
    saver.dispose();
    reload();
    network = "ok";
  }

  it("knows a save that landed unanswered as its own, and saves later edits on top", async () => {
    putOnAccount(1);
    network = "lost";
    closeWithEdit();
    expect(await restoreAccountBaselinesOnce(sources)).toBe("restored");
    expect(getFlowAccountStatus(makeFlow(1, "a"))).toBe("saved");
    expect(getFlowAccountUpdatedAt(makeFlow(1, "a"))).toBe("t2");
    const saver = newSaver();
    saver.schedule([makeFlow(1, "b")]);
    expect(await saver.flush()).toEqual([1]);
    expect(rows.get(1)?.flow.content).toBe("b");
  });

  it("does so for a flow's first upload too", async () => {
    network = "lost";
    closeWithEdit("all");
    await restoreAccountBaselinesOnce(sources);
    expect(getFlowAccountStatus(makeFlow(1, "a"))).toBe("saved");
  });

  it("sends an edit that never arrived, reading nothing extra", async () => {
    putOnAccount(1);
    network = "cut";
    closeWithEdit();
    await restoreAccountBaselinesOnce(sources);
    expect(fetchSaved).not.toHaveBeenCalled();
    const saver = newSaver();
    saver.schedule([makeFlow(1, "a")]);
    expect(await saver.flush()).toEqual([1]);
  });

  it("recognizes a save that lands only after the lists were read", async () => {
    putOnAccount(1);
    network = "cut";
    closeWithEdit();
    await restoreAccountBaselinesOnce(sources);
    const saver = newSaver();
    rows.set(1, { flow: makeFlow(1, "a"), version: 2 });
    saver.schedule([makeFlow(1, "b")]);
    expect(await saver.flush()).toEqual([1]);
    expect(rows.get(1)).toEqual({ flow: makeFlow(1, "b"), version: 3 });
  });

  it("leaves a copy from another device alone", async () => {
    putOnAccount(1);
    network = "cut";
    closeWithEdit();
    rows.set(1, { flow: makeFlow(1, "from another device"), version: 2 });
    await restoreAccountBaselinesOnce(sources);
    expect(getFlowAccountStatus(makeFlow(1, "a"))).toBe("unknown");
    const saver = newSaver();
    saver.schedule([makeFlow(1, "a")]);
    expect(await saver.flush()).toEqual([]);
    expect(rows.get(1)?.flow.content).toBe("from another device");
  });

  it("asks again when the account's copy couldn't be read", async () => {
    putOnAccount(1);
    network = "lost";
    closeWithEdit();
    fetchSaved.mockRejectedValueOnce(new SavedFlowRequestError("busy", 503));
    expect(await restoreAccountBaselinesOnce(sources)).toBe("unreachable");
    expect(await restoreAccountBaselinesOnce(sources)).toBe("restored");
    expect(getFlowAccountStatus(makeFlow(1, "a"))).toBe("saved");
  });

  it("adopts a round the same way, unless its version is known by then", () => {
    const round = { id: 7, tournamentName: "Glenbrooks" } as Round;
    expect(adoptUnansweredRoundSave(round, "t2")).toBe(false);
    noteUnansweredSave("rounds", 7, hashRoundContent(round));
    expect(adoptUnansweredRoundSave(round, "t2")).toBe(true);
    expect(getRoundAccountStatus(round)).toBe("saved");
    noteUnansweredSave("rounds", 7, hashRoundContent(round));
    expect(adoptUnansweredRoundSave(round, "t3")).toBe(false);
  });
});

describe("saves of another tab", () => {
  it("doesn't take one for its own", async () => {
    putOnAccount(1);
    const here = newSaver();
    const other = newSaver();
    network = "lost";
    other.schedule([makeFlow(1, "from the other tab")]);
    await other.flush();
    network = "ok";
    here.schedule([makeFlow(1, "from this tab")]);
    expect(await here.flush()).toEqual([]);
    expect(rows.get(1)?.flow.content).toBe("from the other tab");
    expect(getUnansweredSaves("flows", 1)).toHaveLength(1);
  });

  it("a refused save is forgotten, an earlier unanswered one isn't", async () => {
    putOnAccount(1);
    const saver = newSaver();
    network = "cut";
    saver.schedule([makeFlow(1, "a")]);
    await saver.flush();
    save.mockRejectedValueOnce(new SavedFlowRequestError("signed out", 401));
    saver.schedule([makeFlow(1, "b")]);
    await saver.flush();
    expect(getUnansweredSaves("flows", 1)).toHaveLength(1);
  });
});
