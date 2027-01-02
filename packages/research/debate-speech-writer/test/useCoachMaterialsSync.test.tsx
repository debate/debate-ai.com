// @vitest-environment jsdom
/**
 * @fileoverview Tests for `hooks/useCoachMaterialsSync.ts` — the local
 * coach-material store plus its one-time, module-level account merge of
 * materials and version history. Each test re-imports the hook after
 * `vi.resetModules()` so the module-level merge promise starts fresh.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createElement } from "react";

import type { UseCoachMaterialsSyncResult } from "../src/hooks/useCoachMaterialsSync";
import type { CoachMaterial } from "../src/coach/team-coach-materials";
import type { CoachMaterialVersion } from "../src/state/coachMaterialVersions";
import { flush, mount } from "./helpers/mount";
import type { Mounted } from "./helpers/mount";

type FetchMock = ReturnType<typeof vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>>;

let latest: UseCoachMaterialsSyncResult;
let view: Mounted;
let fetchMock: FetchMock;

function material(id: string, overrides: Partial<CoachMaterial> = {}): CoachMaterial {
  return { id, kind: "camp_material", title: `Title ${id}`, tags: [], text: `Text ${id}`, ...overrides };
}

const REMOTE_VERSION: CoachMaterialVersion = {
  id: "remote-mat-v1-0",
  materialId: "remote-mat",
  kind: "camp_material",
  title: "Old remote title",
  tags: [],
  text: "Old remote text",
  replacedAt: 1,
};

async function load() {
  vi.resetModules();
  const hooks = await import("../src/hooks/useCoachMaterialsSync");
  const materials = await import("../src/state/coachMaterials");
  const versions = await import("../src/state/coachMaterialVersions");
  function Harness() {
    latest = hooks.useCoachMaterialsSync();
    return null;
  }
  return { Harness, materials, versions };
}

function stubFetch(handler: (url: string, init?: RequestInit) => Response) {
  fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => handler(String(input), init));
  vi.stubGlobal("fetch", fetchMock);
}

const calls = (method: string) =>
  fetchMock.mock.calls.filter(([, init]) => (init?.method ?? "GET") === method).map(([url]) => String(url));

beforeEach(() => {
  localStorage.clear();
});

afterEach(async () => {
  await view?.unmount();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("useCoachMaterialsSync signed out", () => {
  it("becomes ready unsynced and keeps every change local", async () => {
    stubFetch(() => new Response(null, { status: 401 }));
    const { Harness, materials, versions } = await load();
    view = await mount(createElement(Harness));
    await flush();

    expect(latest.ready).toBe(true);
    expect(latest.synced).toBe(false);

    latest.saveMaterial(material("m1"));
    latest.saveMaterial(material("m1", { title: "Edited" }));
    expect(materials.getCoachMaterial("m1")?.title).toBe("Edited");
    expect(versions.listVersionsForMaterial("m1")).toHaveLength(1);

    latest.reviewMaterial("m1", "approved", "coach");
    expect(materials.getCoachMaterial("m1")).toMatchObject({ status: "approved", reviewedBy: "coach" });

    latest.deleteMaterial("m1");
    expect(materials.listCoachMaterials()).toEqual([]);
    expect(calls("PUT")).toEqual([]);
    expect(calls("DELETE")).toEqual([]);
  });

  it("treats a failed account load as unsynced", async () => {
    stubFetch(() => new Response(JSON.stringify({ error: "down" }), { status: 500 }));
    const { Harness } = await load();
    view = await mount(createElement(Harness));
    await flush();
    expect(latest.ready).toBe(true);
    expect(latest.synced).toBe(false);
  });
});

describe("useCoachMaterialsSync signed in", () => {
  it("adopts remote-only records and uploads local-only ones", async () => {
    stubFetch((url, init) => {
      if (init?.method) return new Response("{}");
      if (url === "/api/coach-materials") {
        return new Response(JSON.stringify([{ ...material("remote-mat"), updatedAt: "2026-01-01" }]));
      }
      return new Response(JSON.stringify([REMOTE_VERSION]));
    });
    const { Harness, materials, versions } = await load();
    materials.saveCoachMaterial(material("local-mat"));
    materials.saveCoachMaterial(material("local-mat", { title: "v2" }));
    const [localVersion] = versions.listVersionsForMaterial("local-mat");

    view = await mount(createElement(Harness));
    await flush();

    expect(latest.synced).toBe(true);
    expect(latest.ready).toBe(true);
    expect(materials.getCoachMaterial("remote-mat")?.title).toBe("Title remote-mat");
    expect(versions.listVersionsForMaterial("remote-mat").map((v) => v.id)).toEqual(["remote-mat-v1-0"]);
    expect(calls("PUT").sort()).toEqual(
      [
        "/api/coach-materials/local-mat",
        `/api/coach-material-versions/${encodeURIComponent(localVersion.id)}`,
      ].sort(),
    );
  });

  it("syncs saves (with their version snapshot), reviews and deletes", async () => {
    stubFetch((_url, init) => (init?.method ? new Response("{}") : new Response("[]")));
    const { Harness, versions } = await load();
    view = await mount(createElement(Harness));
    await flush();
    expect(latest.synced).toBe(true);

    latest.saveMaterial(material("m1"));
    expect(calls("PUT")).toEqual(["/api/coach-materials/m1"]);

    latest.saveMaterial(material("m1", { title: "Edited" }));
    const [snapshot] = versions.listVersionsForMaterial("m1");
    expect(calls("PUT")).toEqual([
      "/api/coach-materials/m1",
      "/api/coach-materials/m1",
      `/api/coach-material-versions/${encodeURIComponent(snapshot.id)}`,
    ]);

    latest.reviewMaterial("m1", "rejected", "coach", "Off topic");
    const reviewPut = fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT").at(-1)!;
    expect(JSON.parse(String(reviewPut[1]?.body)).record).toMatchObject({
      id: "m1",
      status: "rejected",
      reviewNote: "Off topic",
    });

    // Reviewing an unknown id is a no-op locally and remotely.
    const putsBefore = calls("PUT").length;
    latest.reviewMaterial("missing", "approved", "coach");
    expect(calls("PUT")).toHaveLength(putsBefore);

    latest.deleteMaterial("m1");
    expect(calls("DELETE")).toEqual([
      "/api/coach-materials/m1",
      `/api/coach-material-versions/${encodeURIComponent(snapshot.id)}`,
    ]);
  });

  it("treats a signed-out version list as empty and swallows failed pushes", async () => {
    stubFetch((url, init) => {
      if (init?.method) return new Response(JSON.stringify({ error: "nope" }), { status: 500 });
      if (url === "/api/coach-materials") return new Response("[]");
      return new Response(null, { status: 401 });
    });
    const { Harness, materials } = await load();
    materials.saveCoachMaterial(material("local"));
    view = await mount(createElement(Harness));
    await flush();
    const second = await mount(createElement(Harness));
    await flush();

    expect(latest.synced).toBe(true);
    // Both mounts share one pair of account GETs.
    expect(calls("GET")).toEqual(["/api/coach-materials", "/api/coach-material-versions"]);

    latest.saveMaterial(material("local", { title: "Edited" }));
    latest.reviewMaterial("local", "approved", "coach");
    latest.deleteMaterial("local");
    await flush();
    expect(materials.listCoachMaterials()).toEqual([]);
    expect(calls("DELETE")).toContain("/api/coach-materials/local");
    await second.unmount();
  });
});

describe("useCoachMaterialsSync keeps deleted materials deleted", () => {
  const PENDING_KEY = "coachMaterials:pendingAccountDeletes";
  const pending = () => JSON.parse(localStorage.getItem(PENDING_KEY) ?? "[]");
  const ids = (list: { id: string }[]) => list.map((item) => item.id);

  /** In-memory account: a material `DELETE` cascades to its versions, as the route does. */
  function stubAccount() {
    const account = {
      materials: [material("remote-mat"), material("kept")],
      versions: [REMOTE_VERSION],
      deleteStatus: 200,
      listStatus: 200,
      /** Named in `X-Account-Id` when set. */
      accountId: null as string | null,
      /** When set, the list requests wait for it. */
      gate: null as Promise<void> | null,
    };
    fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const [, , collection, rawId] = url.split("/");
      const id = decodeURIComponent(rawId ?? "");
      if (init?.method === "DELETE") {
        if (account.deleteStatus !== 200) return new Response("{}", { status: account.deleteStatus });
        if (collection === "coach-materials") {
          account.materials = account.materials.filter((m) => m.id !== id);
          account.versions = account.versions.filter((v) => v.materialId !== id);
        } else {
          account.versions = account.versions.filter((v) => v.id !== id);
        }
        return new Response("{}");
      }
      if (init?.method === "PUT") {
        const { record } = JSON.parse(String(init.body));
        if (collection === "coach-materials") {
          account.materials = [...account.materials.filter((m) => m.id !== id), record];
        } else {
          account.versions = [...account.versions.filter((v) => v.id !== id), record];
        }
        return new Response("{}");
      }
      const body = JSON.stringify(collection === "coach-materials" ? account.materials : account.versions);
      if (account.gate) await account.gate;
      const headers: HeadersInit = account.accountId ? { "X-Account-Id": account.accountId } : {};
      return account.listStatus === 200 ? new Response(body, { headers }) : new Response("{}", { status: account.listStatus });
    });
    vi.stubGlobal("fetch", fetchMock);
    return account;
  }

  /** Loads the page afresh: new module state, same `localStorage`. */
  async function openPage() {
    await view?.unmount();
    const page = await load();
    view = await mount(createElement(page.Harness));
    await flush();
    return page;
  }

  it("doesn't adopt back a material deleted while the merge is in flight", async () => {
    const account = stubAccount();
    await openPage(); // both sides now hold the material and its version
    let open = () => {};
    account.gate = new Promise((resolve) => (open = resolve));

    const { materials, versions } = await openPage();
    latest.deleteMaterial("remote-mat");
    expect(calls("DELETE")).toEqual([]); // nobody knows yet whether this browser is signed in
    expect(pending()).toEqual(["remote-mat"]);

    open();
    await flush();
    await flush();
    expect(latest.ready).toBe(true);
    expect(ids(materials.listCoachMaterials())).toEqual(["kept"]);
    expect(versions.listAllCoachMaterialVersions()).toEqual([]);
    expect(ids(account.materials)).toEqual(["kept"]);
    expect(account.versions).toEqual([]);
    expect(pending()).toEqual([]);
  });

  it.each([500, 401])("retries a delete that failed with %i on the next page load", async (status) => {
    const account = stubAccount();
    await openPage();
    account.deleteStatus = status;
    latest.deleteMaterial("remote-mat");
    await flush();
    expect(pending()).toEqual(["remote-mat"]);

    // Still failing: not adopted back, and still remembered.
    let page = await openPage();
    expect(ids(page.materials.listCoachMaterials())).toEqual(["kept"]);
    expect(page.versions.listAllCoachMaterialVersions()).toEqual([]);
    expect(pending()).toEqual(["remote-mat"]);

    account.deleteStatus = 200;
    page = await openPage();
    expect(ids(page.materials.listCoachMaterials())).toEqual(["kept"]);
    expect(ids(account.materials)).toEqual(["kept"]);
    expect(account.versions).toEqual([]);
    expect(pending()).toEqual([]);
  });

  it("remembers a delete made on a page whose account load failed", async () => {
    const account = stubAccount();
    await openPage();
    account.listStatus = 500;
    await openPage();
    latest.deleteMaterial("remote-mat");
    expect(calls("DELETE")).toEqual([]);

    account.listStatus = 200;
    const { materials } = await openPage();
    expect(ids(materials.listCoachMaterials())).toEqual(["kept"]);
    expect(ids(account.materials)).toEqual(["kept"]);
  });

  describe("when the account couldn't be loaded", () => {
    /** Opens the page twice, the second time with the account down, in a browser that has synced before. */
    async function openWithAccountDown() {
      const account = stubAccount();
      account.accountId = "acct-1";
      await openPage();
      account.listStatus = 500;
      return { account, page: await openPage() };
    }

    it("reports a delete, and Try again loads the account and sends it", async () => {
      const { account, page } = await openWithAccountDown();
      await flush(() => latest.deleteMaterial("remote-mat"));
      expect(latest.deleteFailures.count()).toBe(1);
      expect(latest.synced).toBe(false);

      // Still down: nothing is sent, and it is reported again.
      await flush(() => latest.deleteFailures.retry());
      await flush();
      expect(latest.deleteFailures.count()).toBe(1);
      expect(calls("DELETE")).toEqual([]);

      account.listStatus = 200;
      account.materials.push(material("from-other-device"));
      const merges = latest.mergeCount;
      await flush(() => latest.deleteFailures.retry());
      await flush();
      expect(latest.deleteFailures.count()).toBe(0);
      expect(latest.synced).toBe(true);
      expect(latest.mergeCount).toBe(merges + 1);
      expect(ids(account.materials)).toEqual(["kept", "from-other-device"]);
      expect(account.versions).toEqual([]);
      expect(ids(page.materials.listCoachMaterials()).sort()).toEqual(["from-other-device", "kept"]);
      expect(page.versions.listAllCoachMaterialVersions()).toEqual([]);
      expect(pending()).toEqual([]);
    });

    it("reports a delete made before the load failed", async () => {
      const account = stubAccount();
      account.accountId = "acct-1";
      await openPage();
      let open = () => {};
      account.gate = new Promise((resolve) => (open = resolve));
      account.listStatus = 500;
      await openPage();
      await flush(() => latest.deleteMaterial("remote-mat"));
      expect(latest.deleteFailures.count()).toBe(0);
      open();
      await flush();
      await flush();
      expect(latest.deleteFailures.count()).toBe(1);
    });

    it("keeps reporting it when the retry finds the login expired", async () => {
      const { account } = await openWithAccountDown();
      await flush(() => latest.deleteMaterial("remote-mat"));
      account.listStatus = 401;
      await flush(() => latest.deleteFailures.retry());
      await flush();
      expect(latest.deleteFailures.count()).toBe(1);
      expect(pending()).toEqual([{ id: "remote-mat", accountId: "acct-1" }]);
    });

    it("says nothing in a browser that never synced with an account", async () => {
      const account = stubAccount();
      account.listStatus = 500;
      await openPage();
      latest.saveMaterial(material("local"));
      await flush(() => latest.deleteMaterial("local"));
      expect(latest.deleteFailures.count()).toBe(0);
      expect(pending()).toEqual(["local"]);
    });
  });

  it("neither sends nor forgets a delete when another account signs in", async () => {
    const account = stubAccount();
    account.accountId = "acct-1";
    await openPage();
    account.deleteStatus = 500;
    await flush(() => latest.deleteMaterial("remote-mat"));
    account.deleteStatus = 200;

    // The other account has its own copy, pushed there from this browser earlier.
    account.accountId = "acct-2";
    fetchMock.mockClear();
    const other = await openPage();
    expect(calls("DELETE")).toEqual([]);
    expect(ids(other.materials.listCoachMaterials()).sort()).toEqual(["kept", "remote-mat"]);
    expect(pending()).toEqual([{ id: "remote-mat", accountId: "acct-1" }]);

    // Back on the first: the copy adopted from the other one isn't pushed up again.
    account.accountId = "acct-1";
    fetchMock.mockClear();
    const own = await openPage();
    await flush();
    expect(calls("PUT")).toEqual([]);
    expect(ids(own.materials.listCoachMaterials())).toEqual(["kept"]);
    expect(own.versions.listAllCoachMaterialVersions()).toEqual([]);
    expect(ids(account.materials)).toEqual(["kept"]);
    expect(pending()).toEqual([]);
  });

  it("forgets a pending delete once the material is saved again", async () => {
    const account = stubAccount();
    await openPage();
    account.deleteStatus = 500;
    latest.deleteMaterial("remote-mat");
    await flush();
    latest.saveMaterial(material("remote-mat", { title: "Restored" }));
    await flush();
    expect(pending()).toEqual([]);

    account.deleteStatus = 200;
    const { materials } = await openPage();
    expect(materials.getCoachMaterial("remote-mat")?.title).toBe("Restored");
    expect(account.materials.find((m) => m.id === "remote-mat")?.title).toBe("Restored");
  });

  it("reports a failed delete until a retry gets it through", async () => {
    const account = stubAccount();
    await openPage();
    account.deleteStatus = 500;
    await flush(() => latest.deleteMaterial("remote-mat"));
    await flush();
    expect(latest.deleteFailures.count()).toBe(1);

    // Fails again: reported again, once.
    await flush(() => latest.deleteFailures.retry());
    await flush();
    expect(latest.deleteFailures.count()).toBe(1);

    account.deleteStatus = 200;
    await flush(() => latest.deleteFailures.retry());
    await flush();
    expect(latest.deleteFailures.count()).toBe(0);
    expect(ids(account.materials)).toEqual(["kept"]);
    expect(account.versions).toEqual([]);
    expect(pending()).toEqual([]);
  });

  it("reports a pending delete the page-load merge couldn't get through", async () => {
    const account = stubAccount();
    await openPage();
    account.deleteStatus = 500;
    await flush(() => latest.deleteMaterial("remote-mat"));
    await openPage();
    await flush();
    expect(latest.deleteFailures.count()).toBe(1);
  });

  it("hides a dismissed failure but still sends the delete on the next page load", async () => {
    const account = stubAccount();
    await openPage();
    account.deleteStatus = 500;
    await flush(() => latest.deleteMaterial("remote-mat"));
    await flush();
    await flush(() => latest.deleteFailures.dismiss());
    expect(latest.deleteFailures.count()).toBe(0);
    expect(pending()).toEqual(["remote-mat"]);

    account.deleteStatus = 200;
    await openPage();
    await flush();
    expect(ids(account.materials)).toEqual(["kept"]);
  });

  it("doesn't resend a delete another tab already got through", async () => {
    const account = stubAccount();
    await openPage();
    account.deleteStatus = 500;
    await flush(() => latest.deleteMaterial("remote-mat"));
    await flush();
    localStorage.removeItem(PENDING_KEY);
    const before = calls("DELETE").length;
    await flush(() => latest.deleteFailures.retry());
    expect(calls("DELETE")).toHaveLength(before);
    expect(latest.deleteFailures.count()).toBe(0);
  });

  it("stops reporting a material that is saved again, before or after its delete fails", async () => {
    const account = stubAccount();
    await openPage();
    account.deleteStatus = 500;
    await flush(() => latest.deleteMaterial("remote-mat"));
    await flush();
    expect(latest.deleteFailures.count()).toBe(1);
    await flush(() => latest.saveMaterial(material("remote-mat")));
    expect(latest.deleteFailures.count()).toBe(0);

    await flush(() => {
      latest.deleteMaterial("remote-mat");
      latest.saveMaterial(material("remote-mat"));
    });
    await flush();
    expect(latest.deleteFailures.count()).toBe(0);
  });

  it("records nothing once the account says the browser is signed out", async () => {
    const account = stubAccount();
    account.listStatus = 401;
    await openPage();
    latest.saveMaterial(material("local"));
    latest.deleteMaterial("local");
    expect(pending()).toEqual([]);
    expect(calls("DELETE")).toEqual([]);
  });
});

describe("useCoachMaterialsSync drops materials deleted on another device", () => {
  const ids = (list: { id: string }[]) => list.map((item) => item.id);
  const listed = (record: CoachMaterial) => ({ ...record, updatedAt: "2026-01-01T00:00:00.000Z" });

  /** In-memory account that names itself, as the route does. */
  function stubAccount() {
    const account = {
      id: "alex" as string | null,
      materials: [material("shared"), material("kept")],
      versions: [{ ...REMOTE_VERSION, id: "shared-v1-0", materialId: "shared" }],
      putStatus: 200,
      listStatus: 200,
      gate: null as Promise<void> | null,
      /** What the other device does: a material and its versions go. */
      deleteElsewhere(id: string) {
        account.materials = account.materials.filter((m) => m.id !== id);
        account.versions = account.versions.filter((v) => v.materialId !== id);
      },
    };
    fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const [, , collection, rawId] = String(input).split("/");
      const id = decodeURIComponent(rawId ?? "");
      if (init?.method === "PUT") {
        if (account.putStatus !== 200) return new Response("{}", { status: account.putStatus });
        const { record } = JSON.parse(String(init.body));
        if (collection === "coach-materials") {
          account.materials = [...account.materials.filter((m) => m.id !== id), record];
        } else {
          account.versions = [...account.versions.filter((v) => v.id !== id), record];
        }
        return new Response("{}");
      }
      if (init?.method === "DELETE") return new Response("{}");
      const body = JSON.stringify(
        collection === "coach-materials" ? account.materials.map(listed) : account.versions,
      );
      const headers: Record<string, string> = account.id ? { "X-Account-Id": account.id } : {};
      if (account.gate) await account.gate;
      return new Response(account.listStatus === 200 ? body : "{}", { status: account.listStatus, headers });
    });
    vi.stubGlobal("fetch", fetchMock);
    return account;
  }

  async function openPage() {
    await view?.unmount();
    fetchMock.mockClear();
    const page = await load();
    view = await mount(createElement(page.Harness));
    await flush();
    await flush();
    return page;
  }

  it("drops the material and its versions instead of pushing them back up", async () => {
    const account = stubAccount();
    await openPage();
    account.deleteElsewhere("shared");

    const { materials, versions } = await openPage();
    expect(ids(materials.listCoachMaterials())).toEqual(["kept"]);
    expect(versions.listAllCoachMaterialVersions()).toEqual([]);
    expect(ids(account.materials)).toEqual(["kept"]);
    expect(calls("PUT")).toEqual([]);
  });

  it("drops one saved here, and one the merge pushed", async () => {
    const account = stubAccount();
    account.materials = [];
    account.versions = [];
    (await load()).materials.saveCoachMaterial(material("offline"));
    await openPage();
    await flush(() => latest.saveMaterial(material("new")));
    await flush();
    expect(ids(account.materials)).toEqual(["offline", "new"]);

    account.materials = [];
    const { materials } = await openPage();
    expect(materials.listCoachMaterials()).toEqual([]);
    expect(account.materials).toEqual([]);
  });

  it("drops one that was edited on the other device before it was deleted", async () => {
    const account = stubAccount();
    await openPage();
    account.materials = [material("shared", { title: "Edited elsewhere" }), material("kept")];
    await openPage();
    account.deleteElsewhere("shared");
    const { materials } = await openPage();
    expect(ids(materials.listCoachMaterials())).toEqual(["kept"]);
  });

  it("keeps and pushes an edit that never reached the account", async () => {
    const account = stubAccount();
    await openPage();
    account.putStatus = 500;
    await flush(() => latest.saveMaterial(material("shared", { title: "Edited here" })));
    await flush(() => latest.reviewMaterial("kept", "approved", "coach"));
    await flush();
    await openPage(); // A merge in between must not mark the edits as saved.
    account.putStatus = 200;
    account.deleteElsewhere("shared");
    account.deleteElsewhere("kept");

    const { materials } = await openPage();
    expect(ids(materials.listCoachMaterials())).toEqual(["shared", "kept"]);
    expect(account.materials).toMatchObject([
      { id: "shared", title: "Edited here" },
      { id: "kept", status: "approved" },
    ]);
  });

  it("keeps an edit whose save failed after an earlier save of it landed late", async () => {
    const account = stubAccount();
    await openPage();
    await flush(() => {
      latest.saveMaterial(material("shared", { title: "First" }));
      account.putStatus = 500;
      latest.saveMaterial(material("shared", { title: "Second" }));
      account.putStatus = 200;
    });
    await flush();
    // The stub reads the status as each request is made, so only "First" landed.
    expect(account.materials.find((m) => m.id === "shared")?.title).toBe("First");
    account.deleteElsewhere("shared");
    const { materials } = await openPage();
    expect(materials.getCoachMaterial("shared")?.title).toBe("Second");
  });

  it("keeps an edit made while the account is answering", async () => {
    const account = stubAccount();
    await openPage();
    account.deleteElsewhere("shared");
    let open = () => {};
    account.gate = new Promise((resolve) => (open = resolve));
    const { materials } = await openPage();
    latest.saveMaterial(material("shared", { title: "Edited here" }));
    await flush(() => open());
    await flush();
    expect(materials.getCoachMaterial("shared")?.title).toBe("Edited here");
    expect(ids(account.materials)).toEqual(["kept", "shared"]);
  });

  it("keeps a material another tab saved while the account was answering", async () => {
    const account = stubAccount();
    account.materials = [];
    account.versions = [];
    await openPage();
    let open = () => {};
    account.gate = new Promise((resolve) => (open = resolve));
    const { materials } = await openPage();
    localStorage.setItem("coachMaterials", JSON.stringify([material("tab")]));
    localStorage.setItem(
      "toolRecordSyncedIds",
      JSON.stringify({ accountId: "alex", collections: { coachMaterials: ["tab"] } }),
    );
    await flush(() => open());
    await flush();
    expect(ids(materials.listCoachMaterials())).toEqual(["tab"]);
  });

  it.each([
    ["a different account signs in", { id: "sam" }],
    ["the answer doesn't name the account", { id: null }],
    ["the account can't be read", { listStatus: 503 }],
    ["the browser is signed out", { listStatus: 401 }],
  ])("keeps materials when %s", async (_why, change) => {
    const account = stubAccount();
    await openPage();
    Object.assign(account, change, { materials: [], versions: [] });
    const { materials } = await openPage();
    expect(ids(materials.listCoachMaterials())).toEqual(["shared", "kept"]);
  });
});

describe("useCoachMaterialsSync settles a material changed on one side", () => {
  const ID = "shared";
  const ACCOUNT_KEY = "toolRecordSyncedIds";

  /** In-memory account. `elsewhere` is what another signed-in device saves to it. */
  function stubAccount() {
    const account = {
      id: "alex" as string | null,
      materials: [material(ID, { status: "pending" })],
      versions: [] as CoachMaterialVersion[],
      putStatus: 200,
      gate: null as Promise<void> | null,
      elsewhere(change: Partial<CoachMaterial>) {
        account.materials = account.materials.map((m) => ({ ...m, ...change }));
      },
      get copy() {
        return account.materials[0]!;
      },
    };
    fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const isMaterial = String(input).startsWith("/api/coach-materials");
      if (init?.method === "PUT") {
        if (account.putStatus !== 200) return new Response("{}", { status: account.putStatus });
        const { record } = JSON.parse(String(init.body));
        if (isMaterial) account.materials = [...account.materials.filter((m) => m.id !== record.id), record];
        else account.versions = [...account.versions.filter((v) => v.id !== record.id), record];
        return new Response("{}");
      }
      const body = JSON.stringify(
        isMaterial ? account.materials.map((m) => ({ ...m, updatedAt: "2026-01-01T00:00:00.000Z" })) : account.versions,
      );
      const headers: Record<string, string> = account.id ? { "X-Account-Id": account.id } : {};
      if (account.gate) await account.gate;
      return new Response(body, { headers });
    });
    vi.stubGlobal("fetch", fetchMock);
    return account;
  }

  /** Loads the page afresh: new module state, same `localStorage`. */
  async function openPage() {
    await view?.unmount();
    fetchMock.mockClear();
    const page = await load();
    view = await mount(createElement(page.Harness));
    await flush();
    await flush();
    return {
      copy: () => page.materials.getCoachMaterial(ID)!,
      history: () => page.versions.listVersionsForMaterial(ID).map((v) => v.text),
    };
  }

  /** Makes a change here that the account refuses. */
  async function changeUnsent(account: ReturnType<typeof stubAccount>, change: () => void) {
    account.putStatus = 500;
    await flush(change);
    await flush();
    account.putStatus = 200;
  }

  const edit = (text: string) => latest.saveMaterial(material(ID, { text, status: "pending" }));

  it("takes an approval made on another device", async () => {
    const account = stubAccount();
    await openPage();
    account.elsewhere({ status: "approved", reviewedBy: "Coach", reviewedAt: 5 });
    const page = await openPage();
    expect(page.copy()).toMatchObject({ status: "approved", reviewedBy: "Coach" });
    expect(page.history()).toEqual([]);
    expect(calls("PUT")).toEqual([]);
  });

  it("takes an edit made on another device, keeping the old text in history once", async () => {
    const account = stubAccount();
    await openPage();
    account.elsewhere({ text: "Rewritten elsewhere" });
    let page = await openPage();
    expect(page.copy().text).toBe("Rewritten elsewhere");
    expect(page.history()).toEqual([`Text ${ID}`]);
    expect(account.versions).toHaveLength(1);
    page = await openPage();
    expect(page.history()).toHaveLength(1);
    expect(calls("PUT")).toEqual([]);
  });

  it("doesn't add a second version when the other device already saved one", async () => {
    const account = stubAccount();
    await openPage();
    account.elsewhere({ text: "Rewritten elsewhere" });
    account.versions = [{ ...REMOTE_VERSION, id: "other", materialId: ID, title: `Title ${ID}`, text: `Text ${ID}` }];
    const page = await openPage();
    expect(page.history()).toEqual([`Text ${ID}`]);
    expect(account.versions).toHaveLength(1);
  });

  it("sends an edit again when its save failed", async () => {
    const account = stubAccount();
    await openPage();
    await changeUnsent(account, () => edit("Edited here"));
    const page = await openPage();
    expect(page.copy().text).toBe("Edited here");
    expect(account.copy.text).toBe("Edited here");

    // It got there, so a later change elsewhere is taken again.
    account.elsewhere({ text: "Then elsewhere" });
    expect((await openPage()).copy().text).toBe("Then elsewhere");
  });

  it("keeps the unsent edit when both sides changed, with the account's text in history", async () => {
    const account = stubAccount();
    await openPage();
    await changeUnsent(account, () => edit("Edited here"));
    account.elsewhere({ text: "Edited elsewhere" });
    const page = await openPage();
    expect(page.copy().text).toBe("Edited here");
    expect(account.copy.text).toBe("Edited here");
    expect(page.history()).toContain("Edited elsewhere");
    expect(account.versions.map((v) => v.text)).toContain("Edited elsewhere");
  });

  it("sends an unsent review again, but not over text changed since", async () => {
    const account = stubAccount();
    await openPage();
    await changeUnsent(account, () => latest.reviewMaterial(ID, "approved", "Coach"));
    await openPage();
    expect(account.copy).toMatchObject({ status: "approved", reviewedBy: "Coach" });

    await changeUnsent(account, () => latest.reviewMaterial(ID, "rejected", "Coach"));
    account.elsewhere({ text: "New text", status: "pending", reviewedBy: undefined, reviewedAt: undefined });
    const page = await openPage();
    expect(page.copy()).toMatchObject({ text: "New text", status: "pending" });
    expect(account.copy).toMatchObject({ text: "New text", status: "pending" });
  });

  it("keeps an edit made while the first merge is in flight", async () => {
    const account = stubAccount();
    (await load()).materials.saveCoachMaterial(account.copy);
    let open = () => {};
    account.gate = new Promise((resolve) => (open = resolve));
    const page = await openPage();
    edit("Typed while loading");
    await flush(() => open());
    await flush();
    expect(page.copy().text).toBe("Typed while loading");
    expect(account.copy.text).toBe("Typed while loading");
  });

  it("leaves a copy another tab saved while the account was answering", async () => {
    const account = stubAccount();
    await openPage();
    let open = () => {};
    account.gate = new Promise((resolve) => (open = resolve));
    const page = await openPage();
    localStorage.setItem("coachMaterials", JSON.stringify([material(ID, { text: "Other tab" })]));
    await flush(() => open());
    await flush();
    expect(page.copy().text).toBe("Other tab");
    expect(calls("PUT")).toEqual([]);
  });

  it("prefers the account when it can't tell which copy is newer, keeping the local text in history", async () => {
    const account = stubAccount();
    (await load()).materials.saveCoachMaterial(material(ID, { text: "Unknown age" }));
    const page = await openPage();
    expect(page.copy().text).toBe(`Text ${ID}`);
    expect(page.history()).toEqual(["Unknown age"]);
    expect(account.copy.text).toBe(`Text ${ID}`);
  });

  it("changes nothing when the answer doesn't name its account", async () => {
    const account = stubAccount();
    await openPage();
    account.id = null;
    account.elsewhere({ text: "Rewritten elsewhere" });
    const page = await openPage();
    expect(page.copy().text).toBe(`Text ${ID}`);
    expect(calls("PUT")).toEqual([]);
  });

  it("forgets the unsent edit of a material deleted here", async () => {
    const account = stubAccount();
    await openPage();
    await changeUnsent(account, () => edit("Edited here"));
    await flush(() => latest.deleteMaterial(ID));
    const { collections } = JSON.parse(localStorage.getItem(ACCOUNT_KEY)!);
    expect(collections["coachMaterials:unsentEdits"]).toEqual([]);
  });
});
