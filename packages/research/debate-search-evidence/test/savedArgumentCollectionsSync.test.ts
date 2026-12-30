// @vitest-environment jsdom
/**
 * @fileoverview The unconfirmed-change log behind saved Argument Library
 * collections. `sendOp` is a fake account that applies ops with the reducer
 * the real route uses, so refusals happen where the server's would. A "page
 * load" is a new sync over the same `localStorage`.
 */

import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  applySavedArgumentCollectionOp,
  type SavedArgumentCollection,
  type SavedArgumentCollectionOp,
} from "../src/lib/argument-library-collections";
import { createSavedArgumentCollectionsSync } from "../src/state/savedArgumentCollectionsSync";

const PENDING = "saved-argument-collections:pendingAccountChanges";
const warming = { name: "Warming", tags: ["climate"] };
const econ = { name: "Econ", tags: ["growth"] };

/** The signed-in account; `null` when signed out. */
let account: string | null;
let lists: Record<string, SavedArgumentCollection[]>;
/** What the network does to a save: `fail` never reaches the account. */
let network: "ok" | "fail" | "login-ended";

const sendOp = vi.fn(async (op: SavedArgumentCollectionOp) => {
  if (network === "login-ended") throw Object.assign(new Error("Sign in"), { status: 401 });
  if (network === "fail" || account === null) throw new Error("offline");
  const { next, failure } = applySavedArgumentCollectionOp(lists[account] ?? [], op);
  if (failure) throw Object.assign(new Error(failure), { status: 400 });
  lists[account] = next;
});

const fetchAccount = vi.fn(async () =>
  account === null ? null : { accountId: account, collections: lists[account] ?? [] },
);

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function openPage() {
  const store = createSavedArgumentCollectionsSync({ fetchAccount, sendOp });
  /** Makes a change the way the hook does: here first, then to the account. */
  const change = (op: SavedArgumentCollectionOp) => {
    store.write(applySavedArgumentCollectionOp(store.read(), op).next);
    store.sync(op);
  };
  return { ...store, change };
}

async function loadPage() {
  const page = openPage();
  await page.load();
  await flush();
  return page;
}

beforeEach(() => {
  localStorage.clear();
  account = "alex";
  lists = {};
  network = "ok";
  sendOp.mockClear();
  fetchAccount.mockReset().mockImplementation(async () =>
    account === null ? null : { accountId: account, collections: lists[account] ?? [] },
  );
});

describe("createSavedArgumentCollectionsSync", () => {
  it("sends a change once and keeps nothing after the account confirms it", async () => {
    const page = await loadPage();
    page.change({ addSavedArgumentCollection: warming });
    await flush();

    expect(lists.alex).toEqual([warming]);
    expect(localStorage.getItem(PENDING)).toBeNull();
    await loadPage();
    expect(sendOp).toHaveBeenCalledTimes(1);
  });

  it("keeps a change whose save failed over the account's list, and sends it on the next load", async () => {
    lists.alex = [econ];
    const page = await loadPage();
    network = "fail";
    page.change({ addSavedArgumentCollection: warming });
    await flush();

    const offline = await loadPage();
    expect(offline.read()).toEqual([econ, warming]);
    expect(lists.alex).toEqual([econ]);

    network = "ok";
    const online = await loadPage();
    expect(online.read()).toEqual([econ, warming]);
    expect(lists.alex).toEqual([econ, warming]);
    expect(localStorage.getItem(PENDING)).toBeNull();
  });

  it("replays several unsent changes in order, renames included", async () => {
    lists.alex = [econ];
    const page = await loadPage();
    network = "fail";
    page.change({ addSavedArgumentCollection: warming });
    page.change({ renameSavedArgumentCollection: { oldName: "Warming", newName: "Climate" } });
    page.change({ updateSavedArgumentCollectionTags: { name: "Climate", tags: ["co2"] } });
    page.change({ removeSavedArgumentCollection: "Econ" });
    await flush();

    network = "ok";
    const next = await loadPage();
    expect(next.read()).toEqual([{ name: "Climate", tags: ["co2"] }]);
    expect(lists.alex).toEqual([{ name: "Climate", tags: ["co2"] }]);
  });

  it("stops at the first change that fails instead of sending later ones ahead of it", async () => {
    const page = await loadPage();
    network = "fail";
    page.change({ addSavedArgumentCollection: warming });
    page.change({ renameSavedArgumentCollection: { oldName: "Warming", newName: "Climate" } });
    await flush();
    expect(sendOp.mock.calls.every(([op]) => op.addSavedArgumentCollection)).toBe(true);
  });

  it("sends waiting changes when the browser is back online", async () => {
    const page = await loadPage();
    network = "fail";
    page.change({ addSavedArgumentCollection: warming });
    await flush();

    network = "ok";
    window.dispatchEvent(new Event("online"));
    await flush();
    expect(lists.alex).toEqual([warming]);
  });

  it("keeps a change made while the account is loading", async () => {
    lists.alex = [econ];
    const page = openPage();
    const loading = page.load();
    page.change({ addSavedArgumentCollection: warming });
    await loading;
    await flush();

    expect(page.read()).toEqual([econ, warming]);
    expect(lists.alex).toEqual([econ, warming]);
  });

  it("keeps a change made while the account couldn't be read", async () => {
    fetchAccount.mockRejectedValueOnce(new Error("busy"));
    const page = await loadPage();
    page.change({ addSavedArgumentCollection: warming });
    await flush();
    expect(sendOp).not.toHaveBeenCalled();

    const next = await loadPage();
    expect(next.read()).toEqual([warming]);
    expect(lists.alex).toEqual([warming]);
  });

  it("drops a change the account refuses and goes on to the next one", async () => {
    const page = await loadPage();
    lists.alex = [{ name: "Warming", tags: ["from another device"] }];
    page.change({ addSavedArgumentCollection: warming });
    page.change({ addSavedArgumentCollection: econ });
    await flush();

    expect(lists.alex).toEqual([{ name: "Warming", tags: ["from another device"] }, econ]);
    expect(localStorage.getItem(PENDING)).toBeNull();
  });

  it("doesn't bring back a collection another device removed when its tag change is replayed", async () => {
    lists.alex = [warming];
    const page = await loadPage();
    network = "fail";
    page.change({ updateSavedArgumentCollectionTags: { name: "Warming", tags: ["co2"] } });
    await flush();

    network = "ok";
    lists.alex = [];
    const next = await loadPage();
    expect(next.read()).toEqual([]);
    expect(lists.alex).toEqual([]);
  });

  it("never sends one account's changes to another", async () => {
    const page = await loadPage();
    network = "fail";
    page.change({ addSavedArgumentCollection: warming });
    await flush();

    network = "ok";
    account = "sam";
    lists.sam = [econ];
    const sam = await loadPage();
    expect(sam.read()).toEqual([econ]);
    expect(lists.sam).toEqual([econ]);

    account = "alex";
    await loadPage();
    expect(lists.alex).toEqual([warming]);
  });

  it("adds collections made while signed out to the account that signs in, once", async () => {
    account = null;
    const guest = openPage();
    const loading = guest.load();
    guest.change({ addSavedArgumentCollection: warming });
    await loading;
    guest.change({ addSavedArgumentCollection: { name: "Trade", tags: ["tariffs"] } });
    await flush();
    expect(guest.read()).toHaveLength(2);
    expect(sendOp).not.toHaveBeenCalled();

    account = "alex";
    lists.alex = [econ];
    const alex = await loadPage();
    const all = [econ, warming, { name: "Trade", tags: ["tariffs"] }];
    expect(alex.read()).toEqual(all);
    expect(lists.alex).toEqual(all);
    expect(localStorage.getItem(PENDING)).toBeNull();

    account = "sam";
    expect((await loadPage()).read()).toEqual([]);
    expect(lists.sam).toBeUndefined();
  });

  it("carries over the final version of a signed-out collection, and none that was removed", async () => {
    account = null;
    await loadPage().then((page) => {
      page.change({ addSavedArgumentCollection: warming });
      page.change({ addSavedArgumentCollection: econ });
      page.change({ renameSavedArgumentCollection: { oldName: "warming", newName: "Climate" } });
      page.change({ removeSavedArgumentCollection: "Econ" });
    });
    const later = await loadPage();
    later.change({ updateSavedArgumentCollectionTags: { name: "Climate", tags: ["co2"] } });

    account = "alex";
    await loadPage();
    expect(lists.alex).toEqual([{ name: "Climate", tags: ["co2"] }]);
    expect(sendOp).toHaveBeenCalledTimes(1);
  });

  it("never lets a signed-out change touch a collection the account already has", async () => {
    lists.alex = [econ, warming];
    await loadPage();
    account = null;
    const guest = await loadPage();
    expect(guest.read()).toEqual([econ, warming]);
    guest.change({ removeSavedArgumentCollection: "Econ" });
    guest.change({ updateSavedArgumentCollectionTags: { name: "Warming", tags: ["co2"] } });
    expect(localStorage.getItem(PENDING)).toBeNull();

    account = "alex";
    expect((await loadPage()).read()).toEqual([econ, warming]);
    expect(sendOp).not.toHaveBeenCalled();
  });

  it("keeps the account's collection when a signed-out one has the same name", async () => {
    account = null;
    (await loadPage()).change({ addSavedArgumentCollection: warming });

    account = "alex";
    lists.alex = [{ name: "warming", tags: ["account"] }];
    expect((await loadPage()).read()).toEqual([{ name: "warming", tags: ["account"] }]);
    expect(lists.alex).toEqual([{ name: "warming", tags: ["account"] }]);
    expect(localStorage.getItem(PENDING)).toBeNull();
  });

  it("keeps a signed-out collection for the account when its first save fails", async () => {
    account = null;
    (await loadPage()).change({ addSavedArgumentCollection: warming });

    account = "alex";
    network = "fail";
    expect((await loadPage()).read()).toEqual([warming]);

    account = "sam";
    network = "ok";
    expect((await loadPage()).read()).toEqual([]);

    account = "alex";
    await loadPage();
    expect(lists.alex).toEqual([warming]);
  });

  it("applies a change made while the account loads to a waiting signed-out collection", async () => {
    account = null;
    (await loadPage()).change({ addSavedArgumentCollection: warming });

    account = "alex";
    const page = openPage();
    const loading = page.load();
    page.change({ removeSavedArgumentCollection: "Warming" });
    await loading;
    await flush();
    expect(page.read()).toEqual([]);
    expect(lists.alex).toEqual([]);
  });

  describe("status", () => {
    const taken = { name: "Warming", tags: ["from another device"] };

    it("reports a refused change with the reason and puts the account's list back", async () => {
      const page = await loadPage();
      lists.alex = [taken];
      const onChange = vi.fn();
      window.addEventListener("saved-argument-collections-changed", onChange);
      page.change({ addSavedArgumentCollection: warming });
      await flush();
      window.removeEventListener("saved-argument-collections-changed", onChange);

      expect(page.status()).toEqual({
        refusals: [{ op: { addSavedArgumentCollection: warming }, reason: "duplicate-name" }],
        unsent: "none",
      });
      expect(page.read()).toEqual([taken]);
      expect(onChange).toHaveBeenCalled();

      page.dismissRefusals();
      expect(page.status().refusals).toEqual([]);
    });

    it("keeps and sends a change made while the account's list is being put back", async () => {
      const page = await loadPage();
      lists.alex = [taken];
      fetchAccount.mockImplementationOnce(async () => {
        const answer = { accountId: "alex", collections: lists.alex };
        page.change({ addSavedArgumentCollection: econ });
        return answer;
      });
      page.change({ addSavedArgumentCollection: warming });
      await flush();

      expect(page.read()).toEqual([taken, econ]);
      expect(lists.alex).toEqual([taken, econ]);
      expect(localStorage.getItem(PENDING)).toBeNull();
    });

    it.each([
      ["can't be read", () => Promise.reject(new Error("busy"))],
      ["is now someone else's", async () => ({ accountId: "sam", collections: [econ] })],
    ])("leaves the list alone when the account %s after a refusal", async (_case, answer) => {
      const page = await loadPage();
      lists.alex = [taken];
      fetchAccount.mockImplementationOnce(answer);
      page.change({ addSavedArgumentCollection: warming });
      await flush();
      expect(page.status().refusals).toHaveLength(1);
      expect(page.read()).toEqual([warming]);
    });

    it("drops a refusal once a collection it names is changed again, and keeps the others", async () => {
      const page = await loadPage();
      lists.alex = [taken, { name: "Econ", tags: ["theirs"] }];
      page.change({ addSavedArgumentCollection: warming });
      page.change({ addSavedArgumentCollection: econ });
      await flush();
      expect(page.status().refusals).toHaveLength(2);

      page.change({ renameSavedArgumentCollection: { oldName: "warming ", newName: "Climate" } });
      await flush();
      expect(page.status().refusals.map(({ op }) => op)).toEqual([{ addSavedArgumentCollection: econ }]);
    });

    it("reports a signed-out collection the account already has a name for", async () => {
      account = null;
      const guest = await loadPage();
      guest.change({ addSavedArgumentCollection: warming });
      expect(guest.status()).toEqual({ refusals: [], unsent: "none" });

      account = "alex";
      lists.alex = [taken];
      const page = await loadPage();
      expect(page.status().refusals).toEqual([
        { op: { addSavedArgumentCollection: warming }, reason: "duplicate-name" },
      ]);
    });

    it("says a change is waiting until a retry gets it through", async () => {
      const page = await loadPage();
      network = "fail";
      page.change({ addSavedArgumentCollection: warming });
      await flush();
      expect(page.status().unsent).toBe("failed");

      await page.retry();
      expect(page.status().unsent).toBe("failed");
      fetchAccount.mockRejectedValueOnce(new Error("offline"));
      await page.retry();
      expect(page.status().unsent).toBe("failed");

      network = "ok";
      lists.alex = [econ];
      const retrying = page.retry();
      expect(page.status().unsent).toBe("retrying");
      await retrying;
      expect(page.status().unsent).toBe("none");
      expect(page.read()).toEqual([econ, warming]);
      expect(lists.alex).toEqual([econ, warming]);
    });

    it("asks for a sign-in when the login ended, and keeps the change for that account", async () => {
      const page = await loadPage();
      network = "login-ended";
      page.change({ addSavedArgumentCollection: warming });
      await flush();
      expect(page.status().unsent).toBe("login-ended");

      account = null;
      await page.retry();
      expect(page.status().unsent).toBe("login-ended");

      network = "ok";
      account = "sam";
      lists.sam = [econ];
      await page.retry();
      expect(page.status().unsent).toBe("none");
      expect(page.read()).toEqual([econ]);
      expect(lists.sam).toEqual([econ]);

      account = "alex";
      await loadPage();
      expect(lists.alex).toEqual([warming]);
    });

    it("says nothing, and has nothing to retry, before an account has answered", async () => {
      fetchAccount.mockRejectedValueOnce(new Error("offline"));
      const page = await loadPage();
      page.change({ addSavedArgumentCollection: warming });
      await page.retry();
      expect(page.status()).toEqual({ refusals: [], unsent: "none" });
      expect(sendOp).not.toHaveBeenCalled();
    });
  });

  it("ignores a corrupt log and entries that aren't valid changes", async () => {
    lists.alex = [econ];
    localStorage.setItem(PENDING, "{not json");
    expect((await loadPage()).read()).toEqual([econ]);

    localStorage.setItem(PENDING, JSON.stringify({ alex: [null, { id: "1", op: { nope: 1 } }, { op: {} }], sam: 3 }));
    expect((await loadPage()).read()).toEqual([econ]);
    expect(sendOp).not.toHaveBeenCalled();
  });

  it("sends a change once even when storage refuses to log it or to drop it", async () => {
    const page = await loadPage();
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    page.sync({ addSavedArgumentCollection: warming });
    await flush();
    setItem.mockRestore();
    expect(lists.alex).toEqual([warming]);

    const removeItem = vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    page.sync({ addSavedArgumentCollection: econ });
    await flush();
    removeItem.mockRestore();
    expect(sendOp).toHaveBeenCalledTimes(2);
  });
});
