/**
 * @vitest-environment jsdom
 *
 * @fileoverview Unsent file texts on their real IndexedDB path: kept per file,
 * read back per account, and every failure degrades to "nothing kept".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { ReasonDocument } from "../../../src/docs/types";
import type { UnsentSave } from "../../../src/lib/my-files/unsent-saves";
import { indexEntryToDocument } from "../../../src/lib/my-files/file-index";
import { createFakeIndexedDb, type FakeIndexedDb } from "../../helpers/fake-indexeddb";

const save = (id: number, extra: Partial<UnsentSave> = {}): UnsentSave => ({
  id,
  owner: "alice",
  title: `Doc ${id}`,
  content: `<p>unsent ${id}</p>`,
  baseVersions: ["1:a"],
  ...extra,
});

let fake: FakeIndexedDb;
let unsent: typeof import("../../../src/lib/my-files/unsent-saves");

beforeEach(async () => {
  vi.resetModules();
  fake = createFakeIndexedDb();
  vi.stubGlobal("indexedDB", fake.factory);
  unsent = await import("../../../src/lib/my-files/unsent-saves");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("unsent saves", () => {
  it("reads back only the account's own, or all while the account is unknown", async () => {
    await unsent.putUnsentSave(save(1));
    await unsent.putUnsentSave(save(2, { owner: "bob" }));
    expect([...(await unsent.getUnsentSaves("alice")).values()]).toEqual([save(1)]);
    expect([...(await unsent.getUnsentSaves(null)).keys()].sort()).toEqual([1, 2]);
  });

  it("keeps the newest text per file and forgets it once removed", async () => {
    await unsent.putUnsentSave(save(1));
    await unsent.putUnsentSave(save(1, { content: "<p>newer</p>" }));
    expect((await unsent.getUnsentSaves("alice")).get(1)?.content).toBe("<p>newer</p>");
    await unsent.removeUnsentSave(1);
    expect((await unsent.getUnsentSaves("alice")).size).toBe(0);
  });

  it("keeps a closing page's text even when IndexedDB never finishes", async () => {
    await unsent.putUnsentSave(save(1));
    fake.setFail({ on: "tx", error: new Error("page gone") });
    await unsent.putUnsentSave(save(1, { content: "<p>last words</p>" }), true);
    fake.setFail(null);
    expect((await unsent.getUnsentSaves("alice")).get(1)?.content).toBe("<p>last words</p>");
    expect((await unsent.getUnsentSaves("bob")).size).toBe(0);
    await unsent.removeUnsentSave(1);
    expect((await unsent.getUnsentSaves("alice")).size).toBe(0);
    expect(localStorage.length).toBe(0);
  });

  it("drops the closing copy once the page turned out to stay and kept newer text", async () => {
    await unsent.putUnsentSave(save(1), true);
    await unsent.putUnsentSave(save(1, { content: "<p>newer</p>" }));
    expect((await unsent.getUnsentSaves("alice")).get(1)?.content).toBe("<p>newer</p>");
  });

  it("falls back to IndexedDB when the text doesn't fit in localStorage, and ignores broken entries", async () => {
    localStorage.setItem("debate-ai:my-files:unsent:9", "{broken");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    await unsent.putUnsentSave(save(1), true);
    expect([...(await unsent.getUnsentSaves("alice")).keys()]).toEqual([1]);
  });

  it("skips malformed rows", async () => {
    await unsent.putUnsentSave({ id: 3, owner: "alice" } as UnsentSave);
    expect((await unsent.getUnsentSaves("alice")).size).toBe(0);
  });

  it("never throws, and tries the database again after it failed to open", async () => {
    fake.setFail({ on: "open", error: new Error("blocked") });
    await expect(unsent.putUnsentSave(save(1))).resolves.toBeUndefined();
    await expect(unsent.removeUnsentSave(1)).resolves.toBeUndefined();
    expect((await unsent.getUnsentSaves("alice")).size).toBe(0);
    fake.setFail(null);
    await unsent.putUnsentSave(save(1));
    expect((await unsent.getUnsentSaves("alice")).size).toBe(1);
  });

  it("does nothing without IndexedDB", async () => {
    vi.stubGlobal("indexedDB", undefined);
    await expect(unsent.putUnsentSave(save(1))).resolves.toBeUndefined();
    expect((await unsent.getUnsentSaves("alice")).size).toBe(0);
  });
});

describe("withUnsentSaves", () => {
  const row: ReasonDocument = { id: 1, title: "Case", content: "old", format: "html", parentId: null, isFolder: false, updatedAt: 5 };

  it("shows the unsent text, keeping the account's name and place", () => {
    const map = new Map([[1, save(1, { title: "Old name", format: "cmir" })]]);
    expect(unsent.withUnsentSaves([row], map)).toEqual([{ ...row, content: "<p>unsent 1</p>", format: "cmir" }]);
  });

  it("gives a row known only by name its content", () => {
    const listed = indexEntryToDocument({ id: 1, title: "Case", parentId: null, isFolder: false, updatedAt: 5 });
    const [shown] = unsent.withUnsentSaves([listed], new Map([[1, save(1)]]));
    expect(shown).toMatchObject({ content: "<p>unsent 1</p>" });
    expect(shown).not.toHaveProperty("indexOnly");
  });

  it("leaves folders, other files and identical text as they were", () => {
    const folder = { ...row, isFolder: true };
    expect(unsent.withUnsentSaves([folder], new Map([[1, save(1)]]))[0]).toBe(folder);
    expect(unsent.withUnsentSaves([row], new Map([[2, save(2)]]))[0]).toBe(row);
    expect(unsent.withUnsentSaves([row], new Map([[1, save(1, { content: "old" })]]))[0]).toBe(row);
  });
});
