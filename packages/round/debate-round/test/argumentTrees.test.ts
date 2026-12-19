import { beforeEach, describe, expect, it } from "vite-plus/test";
import {
  buildAndSaveArgumentTree,
  buildAndSaveArgumentTreeFromCurrentFlow,
  buildAndSaveArgumentTreeIfChanged,
  buildArgumentTreesPanelView,
  clearArgumentTrees,
  deleteArgumentTree,
  getArgumentTree,
  listArgumentTrees,
  saveArgumentTree,
} from "../src/state/argumentTrees";
import type { ArgumentTreeRecord } from "../src/state/argumentTrees";
import type { Box } from "../src/types/flow";

/** Minimal in-memory `localStorage` mock — this package's Vitest environment is `node`, with no DOM. */
class MemoryStorage {
  private store = new Map<string, string>();
  getItem(key: string): string | null {
    return this.store.has(key) ? this.store.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  clear(): void {
    this.store.clear();
  }
}

const ROUND_1: ArgumentTreeRecord = {
  roundId: "round-1",
  tree: [
    {
      id: "row-0",
      rowIndex: 0,
      isHeading: false,
      content: "Case advantage",
      originSpeech: "1AC",
      lastSpeech: "1AC",
      sideKey: "A",
      isUnanswered: true,
      entries: [],
      children: [],
    },
  ],
};

const ROUND_2: ArgumentTreeRecord = { roundId: "round-2", tree: [] };

beforeEach(() => {
  (globalThis as unknown as { localStorage: MemoryStorage }).localStorage = new MemoryStorage();
});

describe("listArgumentTrees", () => {
  it("returns an empty list when nothing is stored", () => {
    expect(listArgumentTrees()).toEqual([]);
  });

  it("returns an empty list when the stored value is corrupt JSON", () => {
    localStorage.setItem("argumentTrees", "{not json");
    expect(listArgumentTrees()).toEqual([]);
  });

  it("returns an empty list when the stored value isn't an array", () => {
    localStorage.setItem("argumentTrees", JSON.stringify({ not: "an array" }));
    expect(listArgumentTrees()).toEqual([]);
  });

  it("lists every saved tree", () => {
    saveArgumentTree(ROUND_1);
    saveArgumentTree(ROUND_2);
    expect(listArgumentTrees()).toEqual([ROUND_1, ROUND_2]);
  });
});

describe("getArgumentTree", () => {
  it("finds a saved tree by roundId", () => {
    saveArgumentTree(ROUND_1);
    expect(getArgumentTree("round-1")).toEqual(ROUND_1);
  });

  it("returns undefined for a roundId that isn't stored", () => {
    expect(getArgumentTree("missing")).toBeUndefined();
  });
});

describe("saveArgumentTree", () => {
  it("upserts — saving an existing roundId overwrites rather than duplicating it", () => {
    saveArgumentTree(ROUND_1);
    const revised: ArgumentTreeRecord = { roundId: "round-1", tree: [] };
    saveArgumentTree(revised);

    expect(listArgumentTrees()).toEqual([revised]);
    expect(getArgumentTree("round-1")).toEqual(revised);
  });
});

describe("deleteArgumentTree", () => {
  it("removes a stored tree by roundId", () => {
    saveArgumentTree(ROUND_1);
    saveArgumentTree(ROUND_2);
    deleteArgumentTree("round-1");

    expect(listArgumentTrees()).toEqual([ROUND_2]);
    expect(getArgumentTree("round-1")).toBeUndefined();
  });

  it("is a no-op when the roundId isn't stored", () => {
    saveArgumentTree(ROUND_2);
    deleteArgumentTree("missing");
    expect(listArgumentTrees()).toEqual([ROUND_2]);
  });
});

describe("buildAndSaveArgumentTree", () => {
  const COLUMNS = ["1AC", "1NC"];

  function rowFromContents(contents: string[], overrides: Partial<Box> = {}): Box {
    let box: Box | undefined;
    for (let i = contents.length - 1; i >= 0; i--) {
      const current: Box = {
        content: contents[i],
        children: box ? [box] : [],
        index: 0,
        level: i + 1,
        focus: false,
        empty: !contents[i].trim(),
      };
      box = current;
    }
    return { ...(box as Box), ...overrides };
  }

  it("derives a round's tree from its flow and persists it", () => {
    const flow = {
      columns: COLUMNS,
      children: [
        rowFromContents(["Off-case", ""], { isHeading: true }),
        rowFromContents(["Disad link", ""]),
      ],
    };

    const record = buildAndSaveArgumentTree(flow, "round-3");

    expect(record.roundId).toBe("round-3");
    expect(record.tree).toHaveLength(1);
    expect(record.tree[0]).toMatchObject({ isHeading: true, content: "Off-case" });
    expect(record.tree[0].children.map((n) => n.content)).toEqual(["Disad link"]);
    expect(getArgumentTree("round-3")).toEqual(record);
  });
});

describe("buildAndSaveArgumentTreeFromCurrentFlow", () => {
  const COLUMNS = ["1AC", "1NC"];

  function rowFromContents(contents: string[], overrides: Partial<Box> = {}): Box {
    let box: Box | undefined;
    for (let i = contents.length - 1; i >= 0; i--) {
      const current: Box = {
        content: contents[i],
        children: box ? [box] : [],
        index: 0,
        level: i + 1,
        focus: false,
        empty: !contents[i].trim(),
      };
      box = current;
    }
    return { ...(box as Box), ...overrides };
  }

  it("keys the saved tree by the flow's own id, stringified", () => {
    const flow = {
      id: 42,
      columns: COLUMNS,
      children: [rowFromContents(["Case advantage", ""])],
    };

    const record = buildAndSaveArgumentTreeFromCurrentFlow(flow);

    expect(record.roundId).toBe("42");
    expect(record.tree.map((n) => n.content)).toEqual(["Case advantage"]);
    expect(getArgumentTree("42")).toEqual(record);
  });

  it("persists an empty tree for a flow with no rows, without throwing", () => {
    const flow = { id: 7, columns: COLUMNS, children: [] };

    const record = buildAndSaveArgumentTreeFromCurrentFlow(flow);

    expect(record).toEqual({ roundId: "7", tree: [] });
    expect(getArgumentTree("7")).toEqual(record);
  });
});

describe("buildAndSaveArgumentTreeIfChanged", () => {
  const COLUMNS = ["1AC", "1NC"];

  function rowFromContents(contents: string[], overrides: Partial<Box> = {}): Box {
    let box: Box | undefined;
    for (let i = contents.length - 1; i >= 0; i--) {
      const current: Box = {
        content: contents[i],
        children: box ? [box] : [],
        index: 0,
        level: i + 1,
        focus: false,
        empty: !contents[i].trim(),
      };
      box = current;
    }
    return { ...(box as Box), ...overrides };
  }

  it("saves and returns the record when nothing is stored yet for the round", () => {
    const flow = { columns: COLUMNS, children: [rowFromContents(["Disad link"])] };

    const record = buildAndSaveArgumentTreeIfChanged(flow, "round-4");

    expect(record).toBeDefined();
    expect(record?.roundId).toBe("round-4");
    expect(getArgumentTree("round-4")).toEqual(record);
  });

  it("returns undefined and skips the write when the derived tree is unchanged", () => {
    const flow = { columns: COLUMNS, children: [rowFromContents(["Disad link"])] };
    buildAndSaveArgumentTreeIfChanged(flow, "round-5");
    const stored = getArgumentTree("round-5");

    const result = buildAndSaveArgumentTreeIfChanged(flow, "round-5");

    expect(result).toBeUndefined();
    expect(getArgumentTree("round-5")).toEqual(stored);
  });

  it("saves and returns the new record when the derived tree has changed", () => {
    const flow = { columns: COLUMNS, children: [rowFromContents(["Disad link"])] };
    buildAndSaveArgumentTreeIfChanged(flow, "round-6");

    const editedFlow = { columns: COLUMNS, children: [rowFromContents(["Disad link, extended"])] };
    const result = buildAndSaveArgumentTreeIfChanged(editedFlow, "round-6");

    expect(result).toBeDefined();
    expect(result?.tree[0]).toMatchObject({ content: "Disad link, extended" });
    expect(getArgumentTree("round-6")).toEqual(result);
  });

  it("doesn't save an outline for a flow with no text in it", () => {
    const flow = { columns: COLUMNS, children: [rowFromContents([""])] };

    expect(buildAndSaveArgumentTreeIfChanged(flow, "round-7")).toBeUndefined();
    expect(buildAndSaveArgumentTreeIfChanged({ columns: COLUMNS, children: [] }, "round-7")).toBeUndefined();
    expect(getArgumentTree("round-7")).toBeUndefined();
  });

  it("removes a saved outline once its flow has been emptied", () => {
    buildAndSaveArgumentTreeIfChanged({ columns: COLUMNS, children: [rowFromContents(["Disad link"])] }, "round-8");

    expect(buildAndSaveArgumentTreeIfChanged({ columns: COLUMNS, children: [] }, "round-8")).toBeUndefined();
    expect(getArgumentTree("round-8")).toBeUndefined();
  });
});

describe("clearArgumentTrees", () => {
  it("removes every stored tree and returns the roundIds it cleared", () => {
    saveArgumentTree(ROUND_1);
    saveArgumentTree(ROUND_2);

    expect(clearArgumentTrees()).toEqual(["round-1", "round-2"]);
    expect(listArgumentTrees()).toEqual([]);
  });

  it("clears nothing and returns an empty list when nothing is stored", () => {
    expect(clearArgumentTrees()).toEqual([]);
    expect(localStorage.getItem("argumentTrees")).toBeNull();
  });
});

describe("buildArgumentTreesPanelView", () => {
  it("sorts every persisted tree by roundId without mutating storage order", () => {
    saveArgumentTree({ ...ROUND_1, roundId: "round-2" });
    saveArgumentTree(ROUND_1);

    expect(buildArgumentTreesPanelView().map((r) => r.roundId)).toEqual(["round-1", "round-2"]);
    expect(listArgumentTrees().map((r) => r.roundId)).toEqual(["round-2", "round-1"]);
  });

  it("hides rounds whose tree has no text, so never-flowed rounds don't show as blank cards", () => {
    saveArgumentTree(ROUND_1);
    saveArgumentTree(ROUND_2);
    saveArgumentTree({ roundId: "round-3", tree: [{ ...ROUND_1.tree[0], content: "  " }] });

    expect(buildArgumentTreesPanelView().map((r) => r.roundId)).toEqual(["round-1"]);
  });
});
