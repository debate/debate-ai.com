// @vitest-environment jsdom
/**
 * @fileoverview `useCounselPanelAssessments` — local-first counsel-panel
 * history: the once-per-page-load account merge by id, best-effort pushes
 * (including deletes for entries trimmed past the per-round cap), and the
 * cross-tab `storage` refresh.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { CounselPanelAiResult } from "../src/flow/response-outcome-ai";
import {
  MAX_COUNSEL_PANEL_ASSESSMENTS_PER_ROUND,
  type CounselPanelAssessmentRecord,
} from "../src/state/counselPanelAssessments";
import { flush } from "./helpers/mount";
import { renderHook, type RenderedHook } from "./helpers/render-hook";

const client = vi.hoisted(() => ({
  listSavedCounselPanelAssessments: vi.fn<() => Promise<CounselPanelAssessmentRecord[] | null>>(),
  saveCounselPanelAssessmentToAccount: vi.fn<(record: CounselPanelAssessmentRecord) => Promise<void>>(),
  deleteSavedCounselPanelAssessmentFromAccount: vi.fn<(id: string) => Promise<void>>(),
}));
/** Whose account answers. */
const account = vi.hoisted(() => ({ id: "alex" }));
const listOverride = vi.hoisted(() => ({
  current: null as null | (() => Promise<CounselPanelAssessmentRecord[] | null>),
}));
vi.mock("../src/flow/counsel-panel-assessments-client", () => ({
  ...client,
  // A plain rejecting function rather than a rejecting `vi.fn` result,
  // which Vitest reports as a test error even once the hook has caught it.
  loadSavedCounselPanelAssessments: async () => {
    const assessments = await (listOverride.current
      ? listOverride.current()
      : client.listSavedCounselPanelAssessments());
    return assessments && { assessments, accountId: account.id };
  },
}));

const RESULT: CounselPanelAiResult = {
  argumentAssessments: [
    {
      rowIndex: 0,
      counselRole: "Policy Counsel",
      likelyResponsePath: "Negative reads a solvency deficit.",
      clashEstimate: "Clash on mechanism feasibility.",
    },
  ],
  overallClashSummary: "Clash concentrates on solvency.",
};

type Hook = typeof import("../src/hooks/useCounselPanelAssessments");
type State = typeof import("../src/state/counselPanelAssessments");

let hookModule: Hook;
let state: State;
let rendered: RenderedHook<ReturnType<Hook["useCounselPanelAssessments"]>> | null = null;

beforeEach(async () => {
  localStorage.clear();
  vi.clearAllMocks();
  listOverride.current = null;
  account.id = "alex";
  client.saveCounselPanelAssessmentToAccount.mockResolvedValue(undefined);
  client.deleteSavedCounselPanelAssessmentFromAccount.mockResolvedValue(undefined);
  vi.resetModules();
  hookModule = await import("../src/hooks/useCounselPanelAssessments");
  state = await import("../src/state/counselPanelAssessments");
});

afterEach(async () => {
  await rendered?.unmount();
  rendered = null;
});

async function render() {
  rendered = await renderHook(() => hookModule.useCounselPanelAssessments());
  await flush(async () => {});
  return rendered.result;
}

describe("useCounselPanelAssessments signed out", () => {
  beforeEach(() => client.listSavedCounselPanelAssessments.mockResolvedValue(null));

  it("groups local history by round and stays unsynced", async () => {
    state.appendCounselPanelAssessment({ roundId: "round-1", result: RESULT, generatedAt: 1 });
    state.appendCounselPanelAssessment({ roundId: "round-2", result: RESULT, generatedAt: 2 });
    const result = await render();
    expect(result.current.synced).toBe(false);
    expect(result.current.groups?.map((group) => group.roundId).sort()).toEqual(["round-1", "round-2"]);
  });

  it("appends, deletes and clears a round locally only", async () => {
    const result = await render();
    let appended: CounselPanelAssessmentRecord | undefined;
    await flush(() => {
      appended = result.current.appendAssessment("round-1", RESULT);
      result.current.appendAssessment("round-1", RESULT);
    });
    expect(appended?.roundId).toBe("round-1");
    expect(state.listCounselPanelAssessments()).toHaveLength(2);

    await flush(() => result.current.deleteAssessment(appended!.id));
    expect(state.listCounselPanelAssessments()).toHaveLength(1);

    await flush(() => result.current.deleteRoundHistory("round-1"));
    expect(state.listCounselPanelAssessments()).toHaveLength(0);
    expect(client.saveCounselPanelAssessmentToAccount).not.toHaveBeenCalled();
    expect(client.deleteSavedCounselPanelAssessmentFromAccount).not.toHaveBeenCalled();
  });

  it("treats a failing account fetch like being signed out", async () => {
    listOverride.current = () => Promise.reject(new Error("offline"));
    const result = await render();
    expect(result.current.synced).toBe(false);
    expect(result.current.groups).toEqual([]);
  });
});

describe("useCounselPanelAssessments signed in", () => {
  it("adopts remote-only entries and pushes local-only ones", async () => {
    const local = state.appendCounselPanelAssessment({ roundId: "round-1", result: RESULT, generatedAt: 1 }).record;
    const remote: CounselPanelAssessmentRecord = { id: "remote-1", roundId: "round-2", result: RESULT, generatedAt: 2 };
    client.listSavedCounselPanelAssessments.mockResolvedValue([remote]);

    const result = await render();
    expect(result.current.synced).toBe(true);
    expect(state.getCounselPanelAssessment("remote-1")).toEqual(remote);
    expect(client.saveCounselPanelAssessmentToAccount).toHaveBeenCalledWith(local);
  });

  it("deletes trimmed entries from the account when an append overflows the cap", async () => {
    client.listSavedCounselPanelAssessments.mockResolvedValue([]);
    const result = await render();
    await flush(() => {
      for (let i = 0; i < MAX_COUNSEL_PANEL_ASSESSMENTS_PER_ROUND; i++) {
        result.current.appendAssessment("round-1", RESULT);
      }
    });
    client.deleteSavedCounselPanelAssessmentFromAccount.mockClear();

    await flush(() => {
      result.current.appendAssessment("round-1", RESULT);
    });
    expect(state.listCounselPanelAssessments()).toHaveLength(MAX_COUNSEL_PANEL_ASSESSMENTS_PER_ROUND);
    expect(client.deleteSavedCounselPanelAssessmentFromAccount).toHaveBeenCalledTimes(1);
    const trimmedId = client.deleteSavedCounselPanelAssessmentFromAccount.mock.calls[0]![0];
    expect(state.getCounselPanelAssessment(trimmedId)).toBeUndefined();
  });

  it("pushes single deletes and whole-round clears", async () => {
    client.listSavedCounselPanelAssessments.mockResolvedValue([]);
    const result = await render();
    let first: CounselPanelAssessmentRecord | undefined;
    await flush(() => {
      first = result.current.appendAssessment("round-1", RESULT);
      result.current.appendAssessment("round-2", RESULT);
    });

    await flush(() => result.current.deleteAssessment(first!.id));
    expect(client.deleteSavedCounselPanelAssessmentFromAccount).toHaveBeenCalledWith(first!.id);

    const roundTwoId = state.listCounselPanelAssessmentsForRound("round-2")[0]!.id;
    await flush(() => result.current.deleteRoundHistory("round-2"));
    expect(client.deleteSavedCounselPanelAssessmentFromAccount).toHaveBeenCalledWith(roundTwoId);

    client.deleteSavedCounselPanelAssessmentFromAccount.mockClear();
    await flush(() => result.current.deleteRoundHistory("round-2"));
    expect(client.deleteSavedCounselPanelAssessmentFromAccount).not.toHaveBeenCalled();
  });
});

describe("useCounselPanelAssessments live update", () => {
  it("re-reads on another tab's write to the assessments store", async () => {
    client.listSavedCounselPanelAssessments.mockResolvedValue(null);
    const result = await render();
    state.appendCounselPanelAssessment({ roundId: "round-1", result: RESULT, generatedAt: 1 });
    await flush(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "counselPanelAssessments" }));
    });
    expect(result.current.groups).toHaveLength(1);
  });
});

describe("useCounselPanelAssessments deletes the account hasn't confirmed", () => {
  const pending = () => JSON.parse(localStorage.getItem(hookModule.PENDING_COUNSEL_PANEL_ASSESSMENT_DELETES_KEY) ?? "[]").map(
      (entry: string | { id: string }) => (typeof entry === "string" ? entry : entry.id),
    );

  /** A new page load in the same browser: fresh modules, same `localStorage`. */
  async function reload() {
    await rendered?.unmount();
    vi.resetModules();
    hookModule = await import("../src/hooks/useCounselPanelAssessments");
    state = await import("../src/state/counselPanelAssessments");
    return render();
  }

  it("keeps a failed delete deleted after a reload, and sends it again until it goes through", async () => {
    client.listSavedCounselPanelAssessments.mockResolvedValue([{ id: "gone", roundId: "round-1", result: RESULT, generatedAt: 1 }, { id: "kept", roundId: "round-1", result: RESULT, generatedAt: 1 }]);
    client.deleteSavedCounselPanelAssessmentFromAccount.mockImplementation(() => Promise.reject(new Error("503")));
    const result = await render();
    await flush(() => result.current.deleteAssessment("gone"));
    expect(pending()).toEqual(["gone"]);

    await reload();
    expect(state.listCounselPanelAssessments().map((assessment) => assessment.id)).toEqual(["kept"]);
    expect(client.deleteSavedCounselPanelAssessmentFromAccount).toHaveBeenCalledTimes(2);
    expect(pending()).toEqual(["gone"]);

    client.deleteSavedCounselPanelAssessmentFromAccount.mockResolvedValue(undefined);
    await reload();
    expect(state.listCounselPanelAssessments().map((assessment) => assessment.id)).toEqual(["kept"]);
    expect(client.deleteSavedCounselPanelAssessmentFromAccount).toHaveBeenCalledTimes(3);
    expect(client.deleteSavedCounselPanelAssessmentFromAccount).toHaveBeenLastCalledWith("gone");
    expect(pending()).toEqual([]);
  });

  it("doesn't adopt back one deleted while the account merge was loading", async () => {
    state.adoptCounselPanelAssessment({ id: "gone", roundId: "round-1", result: RESULT, generatedAt: 1 });
    let answer: (records: CounselPanelAssessmentRecord[]) => void = () => {};
    client.listSavedCounselPanelAssessments.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const result = await render();
    await flush(() => result.current.deleteAssessment("gone"));
    expect(client.deleteSavedCounselPanelAssessmentFromAccount).not.toHaveBeenCalled();

    await flush(async () => answer([{ id: "gone", roundId: "round-1", result: RESULT, generatedAt: 1 }, { id: "kept", roundId: "round-1", result: RESULT, generatedAt: 1 }]));
    expect(state.listCounselPanelAssessments().map((assessment) => assessment.id)).toEqual(["kept"]);
    expect(client.deleteSavedCounselPanelAssessmentFromAccount).toHaveBeenCalledWith("gone");
    expect(client.saveCounselPanelAssessmentToAccount).not.toHaveBeenCalled();
    expect(pending()).toEqual([]);
  });

  it("records nothing when signed out", async () => {
    state.adoptCounselPanelAssessment({ id: "gone", roundId: "round-1", result: RESULT, generatedAt: 1 });
    client.listSavedCounselPanelAssessments.mockResolvedValue(null);
    const result = await render();
    await flush(() => result.current.deleteAssessment("gone"));
    expect(pending()).toEqual([]);
  });

  it("keeps a failed delete for the account it was made on when someone else signs in first", async () => {
    client.listSavedCounselPanelAssessments.mockResolvedValue([{ id: "gone", roundId: "round-1", result: RESULT, generatedAt: 1 }]);
    client.deleteSavedCounselPanelAssessmentFromAccount.mockImplementation(() => Promise.reject(new Error("503")));
    const result = await render();
    await flush(() => result.current.deleteAssessment("gone"));
    client.deleteSavedCounselPanelAssessmentFromAccount.mockReset().mockResolvedValue(undefined);

    account.id = "blair";
    client.listSavedCounselPanelAssessments.mockResolvedValue([{ id: "blairs", roundId: "round-1", result: RESULT, generatedAt: 1 }]);
    await reload();
    expect(client.deleteSavedCounselPanelAssessmentFromAccount).not.toHaveBeenCalled();
    expect(pending()).toEqual(["gone"]);

    account.id = "alex";
    client.listSavedCounselPanelAssessments.mockResolvedValue([{ id: "gone", roundId: "round-1", result: RESULT, generatedAt: 1 }]);
    await reload();
    expect(state.listCounselPanelAssessments().some(({ id }) => id === "gone")).toBe(false);
    expect(client.deleteSavedCounselPanelAssessmentFromAccount.mock.calls).toEqual([["gone"]]);
    expect(pending()).toEqual([]);
  });

  it("doesn't push back one that another account on this browser also holds", async () => {
    client.listSavedCounselPanelAssessments.mockResolvedValue([{ id: "gone", roundId: "round-1", result: RESULT, generatedAt: 1 }]);
    client.deleteSavedCounselPanelAssessmentFromAccount.mockImplementation(() => Promise.reject(new Error("503")));
    const result = await render();
    await flush(() => result.current.deleteAssessment("gone"));

    account.id = "blair";
    await reload();
    expect(state.listCounselPanelAssessments().map(({ id }) => id)).toEqual(["gone"]);

    account.id = "alex";
    const back = await reload();
    expect(state.listCounselPanelAssessments()).toEqual([]);
    expect(back.current.groups).toEqual([]);
    expect(client.saveCounselPanelAssessmentToAccount).not.toHaveBeenCalled();
  });

  it("remembers a cleared round's and a trimmed assessment's failed deletes too", async () => {
    const full = Array.from({ length: MAX_COUNSEL_PANEL_ASSESSMENTS_PER_ROUND }, (_, i) => ({
      id: `full-${i}`,
      roundId: "round-full",
      result: RESULT,
      generatedAt: i + 1,
    }));
    const rows = [...full, { id: "gone", roundId: "round-2", result: RESULT, generatedAt: 1 }];
    client.listSavedCounselPanelAssessments.mockImplementation(async () => [...rows]);
    client.saveCounselPanelAssessmentToAccount.mockImplementation(async (record) => void rows.push(record));
    client.deleteSavedCounselPanelAssessmentFromAccount.mockImplementation(() => Promise.reject(new Error("503")));
    const result = await render();
    await flush(() => {
      result.current.appendAssessment("round-full", RESULT);
    });
    await flush(() => result.current.deleteRoundHistory("round-2"));
    expect(pending()).toEqual(["full-0", "gone"]);

    await reload();
    expect(state.getCounselPanelAssessment("full-0")).toBeUndefined();
    expect(state.getCounselPanelAssessment("gone")).toBeUndefined();
    expect(state.listCounselPanelAssessments()).toHaveLength(MAX_COUNSEL_PANEL_ASSESSMENTS_PER_ROUND);
  });
});

describe("useCounselPanelAssessments assessments deleted on another device", () => {
  const record = (id: string, generatedAt = 1): CounselPanelAssessmentRecord => ({ id, roundId: "round-1", result: RESULT, generatedAt });
  const localIds = () => state.listCounselPanelAssessments().map(({ id }) => id).sort();
  const pushedIds = () => client.saveCounselPanelAssessmentToAccount.mock.calls.map(([saved]) => saved.id);

  /** An in-memory account that keeps what is saved to it. */
  function mockAccount(...rows: CounselPanelAssessmentRecord[]) {
    const held = { rows };
    client.listSavedCounselPanelAssessments.mockImplementation(async () => held.rows);
    client.saveCounselPanelAssessmentToAccount.mockImplementation(async (saved) => {
      held.rows = [...held.rows, saved];
    });
    return held;
  }

  /** A page load in the same browser: fresh modules, same `localStorage`. */
  async function visit() {
    await rendered?.unmount();
    vi.resetModules();
    hookModule = await import("../src/hooks/useCounselPanelAssessments");
    state = await import("../src/state/counselPanelAssessments");
    client.saveCounselPanelAssessmentToAccount.mockClear();
    return render();
  }

  it("drops it here instead of pushing it back up", async () => {
    const held = mockAccount(record("gone"), record("kept"));
    await visit();
    held.rows = [record("kept")];
    const result = await visit();
    expect(localIds()).toEqual(["kept"]);
    expect(result.current.groups?.flatMap((group) => group.assessments.map(({ id }) => id))).toEqual(["kept"]);
    expect(pushedIds()).toEqual([]);
  });

  it("also drops ones this browser made or pushed itself", async () => {
    const held = mockAccount();
    state.adoptCounselPanelAssessment(record("pushed"));
    const result = await visit();
    await flush(() => {
      result.current.appendAssessment("round-1", RESULT);
    });
    expect(held.rows).toHaveLength(2);

    held.rows = [];
    await visit();
    expect(localIds()).toEqual([]);
    expect(pushedIds()).toEqual([]);
  });

  it("still pushes one whose save never reached the account", async () => {
    const held = mockAccount();
    const result = await visit();
    client.saveCounselPanelAssessmentToAccount.mockImplementationOnce(() => Promise.reject(new Error("503")));
    await flush(() => {
      result.current.appendAssessment("round-1", RESULT);
    });
    const ids = localIds();
    expect(held.rows).toEqual([]);

    await visit();
    expect(localIds()).toEqual(ids);
    expect(held.rows.map(({ id }) => id)).toEqual(ids);
  });
});
