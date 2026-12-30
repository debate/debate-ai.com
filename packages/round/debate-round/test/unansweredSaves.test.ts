import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  forgetUnansweredSaves,
  getUnansweredSaves,
  listUnansweredSaves,
  MAX_UNANSWERED_PER_ITEM,
  noteUnansweredSave,
  resetUnansweredSaves,
} from "../src/state/unansweredSaves";

const KEY = "debate:account-unanswered-saves";
let data: Map<string, string>;

beforeEach(() => {
  data = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("unanswered saves", () => {
  it("keeps flows and rounds apart, and forgets only the hashes given", () => {
    noteUnansweredSave("flows", 1, "a");
    noteUnansweredSave("flows", 1, "b");
    noteUnansweredSave("flows", 1, "a");
    noteUnansweredSave("rounds", 1, "c");
    expect(getUnansweredSaves("flows", 1)).toEqual(["b", "a"]);
    forgetUnansweredSaves("flows", 1, ["b"]);
    expect(listUnansweredSaves("flows")).toEqual(new Map([[1, ["a"]]]));
    forgetUnansweredSaves("flows", 1);
    expect(listUnansweredSaves("flows").size).toBe(0);
    expect(getUnansweredSaves("rounds", 1)).toEqual(["c"]);
    resetUnansweredSaves();
    expect(data.has(KEY)).toBe(false);
  });

  it("drops the oldest past the cap", () => {
    for (let i = 0; i <= MAX_UNANSWERED_PER_ITEM; i++) noteUnansweredSave("flows", 1, `h${i}`);
    const kept = getUnansweredSaves("flows", 1);
    expect(kept).toHaveLength(MAX_UNANSWERED_PER_ITEM);
    expect(kept[0]).toBe("h1");
  });

  it.each(["not json", "null", "[]", '{"flows":{"1":"a","2":[3]},"rounds":7}'])("reads damaged storage as empty: %s", (raw) => {
    data.set(KEY, raw);
    expect(listUnansweredSaves("flows").size).toBe(0);
    expect(listUnansweredSaves("rounds").size).toBe(0);
  });

  it("never throws when storage refuses", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    });
    expect(() => {
      noteUnansweredSave("flows", 1, "a");
      resetUnansweredSaves();
    }).not.toThrow();
  });
});
