/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  confirmDetails,
  forgetUnsentDetails,
  getUnsentDetails,
  keepUnsentDetails,
  noteDetailsSent,
  settleUnsentDetails,
  withUnsentDetails,
} from "../../../src/lib/my-files/unsent-details";
import type { ReasonDocument } from "../../../src/docs/types";

const KEY = "debate-ai:my-files:unsent-details:1";
const row = (extra: object = {}) =>
  ({ id: 1, title: "Case", content: "", parentId: null, isFolder: false, ...extra }) as unknown as ReasonDocument;
const kept = (owner: string | null = "alice") => getUnsentDetails(owner).get(1);
/** What is left once the account's row reads `account`. */
const settle = (account: object, isWaiting = () => false) => {
  settleUnsentDetails([row(account)], getUnsentDetails("alice"), isWaiting);
  return kept();
};

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("keeping renames and moves", () => {
  it("keeps the confirmed value through several changes, and both fields apart", () => {
    keepUnsentDetails("alice", row(), { title: "A" });
    keepUnsentDetails("alice", row({ title: "A" }), { title: "B" });
    keepUnsentDetails("alice", row({ title: "B" }), { parentId: 7 });
    expect(kept()).toEqual({
      id: 1,
      owner: "alice",
      title: { value: "B", replaces: ["Case"] },
      parentId: { value: 7, replaces: [null] },
    });
  });

  it("reads one account's, or everyone's while the session is loading", () => {
    keepUnsentDetails("alice", row(), { title: "A" });
    expect(kept("bob")).toBeUndefined();
    expect(kept(null)?.owner).toBe("alice");
  });

  it("starts over for another account", () => {
    keepUnsentDetails("alice", row(), { title: "A" });
    keepUnsentDetails("bob", row({ title: "Bob's" }), { title: "B" });
    expect(kept("bob")?.title).toEqual({ value: "B", replaces: ["Bob's"] });
  });

  it("forgets a confirmed change, but not a newer one still waiting", () => {
    keepUnsentDetails("alice", row(), { title: "A" });
    keepUnsentDetails("alice", row(), { title: "B" });
    confirmDetails(1, { title: "A" });
    expect(kept()?.title).toEqual({ value: "B", replaces: ["A"] });
    confirmDetails(1, { title: "B" });
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("forgets only the refused field", () => {
    keepUnsentDetails("alice", row(), { title: "A", parentId: 7 });
    forgetUnsentDetails(1, ["parentId"]);
    expect(kept()).toEqual({ id: 1, owner: "alice", title: { value: "A", replaces: ["Case"] } });
    forgetUnsentDetails(1);
    expect(kept()).toBeUndefined();
  });

  it("keeps the confirmed value and the latest sent ones when many go unanswered", () => {
    keepUnsentDetails("alice", row(), { title: "last" });
    for (let i = 0; i < 20; i++) noteDetailsSent(1, { title: `t${i}` });
    const replaces = kept()!.title!.replaces;
    expect(replaces).toHaveLength(8);
    expect(replaces[0]).toBe("Case");
    expect(replaces.at(-1)).toBe("t19");
  });

  it("ignores damaged entries and blocked storage", () => {
    localStorage.setItem(KEY, "{not json");
    localStorage.setItem("debate-ai:my-files:unsent-details:2", JSON.stringify({ id: 2, owner: "alice", title: { value: 3 } }));
    expect(getUnsentDetails(null).size).toBe(0);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => keepUnsentDetails("alice", row(), { title: "A" })).not.toThrow();
  });
});

describe("comparing with the account", () => {
  it("keeps the change while the account holds what it replaces", () => {
    keepUnsentDetails("alice", row(), { title: "A", parentId: 7 });
    expect(settle({})).toMatchObject({ title: { value: "A" }, parentId: { value: 7 } });
  });

  it("drops a change that landed, even as the server trimmed it", () => {
    keepUnsentDetails("alice", row(), { title: " A " });
    expect(settle({ title: "A" })).toBeUndefined();
    keepUnsentDetails("alice", row(), { title: "  " });
    expect(settle({ title: "Untitled" })).toBeUndefined();
  });

  it("drops only the field another device has changed since", () => {
    keepUnsentDetails("alice", row(), { title: "A", parentId: 7 });
    const left = settle({ title: "From the phone" });
    expect(left?.title).toBeUndefined();
    expect(left?.parentId?.value).toBe(7);
  });

  it("doesn't take this device's own unanswered save for another device's", () => {
    keepUnsentDetails("alice", row(), { title: "A" });
    noteDetailsSent(1, { title: "A" });
    keepUnsentDetails("alice", row({ title: "A" }), { title: "B" });
    expect(settle({ title: "A" })?.title?.value).toBe("B");
  });

  it("leaves a change queued in this tab, and files the list doesn't name", () => {
    keepUnsentDetails("alice", row(), { title: "A" });
    expect(settle({ title: "Other" }, () => true)?.title?.value).toBe("A");
    expect(settle({ id: 2 })?.title?.value).toBe("A");
  });

  it("lays the changes over rows without touching the rest", () => {
    keepUnsentDetails("alice", row(), { parentId: 7 });
    const other = row({ id: 2 });
    const rows = withUnsentDetails([row({ content: "body" }), other], getUnsentDetails("alice"));
    expect(rows[0]).toMatchObject({ title: "Case", parentId: 7, content: "body" });
    expect(rows[1]).toBe(other);
  });
});
