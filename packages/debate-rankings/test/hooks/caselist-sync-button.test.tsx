// @vitest-environment jsdom
/**
 * @fileoverview The admin-only "Sync from openCaselist" button: who sees it,
 * the three-phase sync (team pages, opponents, files), pacing, failures and Stop.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CaselistSyncButton,
  resetCaselistSyncAdminCheck,
  type CaselistSyncTarget,
} from "../../src/leaderboard/profile/CaselistSyncButton";
import { click, flush, mount, type Mounted } from "../helpers/mount";

type Json = Record<string, unknown>;
type PostHandler = (body: Json) => { status?: number; data: Json };

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });

let view: Mounted | null = null;
let posts: Json[] = [];

function installFetch(opts: { admin?: boolean; configured?: boolean; adminOk?: boolean; handler?: PostHandler } = {}) {
  posts = [];
  const handler: PostHandler = opts.handler ?? (() => ({ data: {} }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/admin/me") return opts.adminOk === false ? json({}, 500) : json({ isAdmin: opts.admin ?? true });
      if (!init?.method) return json({ configured: opts.configured ?? true });
      const body = JSON.parse(String(init.body)) as Json;
      posts.push(body);
      const { status, data } = handler(body);
      return json(data, status ?? 200);
    }),
  );
}

const TEAM: CaselistSyncTarget = { dataset: "hspf", school: "Nueva", team: "AW" };

async function show(targets: CaselistSyncTarget[], props: { onSynced?: () => void; label?: string } = {}) {
  view = await mount(<CaselistSyncButton targets={targets} {...props} />);
  await flush();
  return view.container;
}

const syncButton = (root: HTMLElement) => root.querySelector("button") as HTMLButtonElement;
const buttonText = (root: HTMLElement, text: string) =>
  [...root.querySelectorAll("button")].find((b) => b.textContent?.includes(text));
const advance = (ms: number) =>
  flush(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

beforeEach(() => {
  resetCaselistSyncAdminCheck();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterEach(async () => {
  await view?.unmount();
  view = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("visibility", () => {
  it("renders nothing for non-admins", async () => {
    installFetch({ admin: false });
    const root = await show([TEAM]);
    expect(root.innerHTML).toBe("");
  });

  it("treats a failed admin check as not an admin", async () => {
    installFetch({ adminOk: false });
    expect((await show([TEAM])).innerHTML).toBe("");
  });

  it("renders nothing when no target is a syncable dataset or has a name", async () => {
    installFetch();
    const root = await show([
      { dataset: "ndt", school: "Nueva", team: "AW" },
      { dataset: "hspf", school: "", team: "AW" },
      { dataset: "hspf", school: "Nueva", team: "" },
    ]);
    expect(root.innerHTML).toBe("");
  });

  it("explains how to configure the server when it has no caselist session", async () => {
    installFetch({ configured: false });
    const root = await show([TEAM]);
    expect(root.textContent).toContain("openCaselist sync is not configured");
    expect(root.textContent).toContain("OPENCASELIST_API_KEY");
    expect(root.querySelector("button")).toBeNull();
  });

  it("uses a custom label", async () => {
    installFetch();
    const root = await show([TEAM], { label: "Sync this school" });
    expect(syncButton(root).textContent).toContain("Sync this school");
  });
});

describe("running a sync", () => {
  it("syncs pages, opponents in batches of four, then paces the file downloads", async () => {
    const onSynced = vi.fn();
    installFetch({
      handler: (body) => {
        switch (body.action) {
          case "pages":
            return { data: { pages: [{ id: "p1" }, { id: "p2" }, {}], pendingFiles: ["x/a.docx", "x/b.docx"] } };
          case "opponents-plan":
            return { data: { roundIds: [1, 2, 3, 4, 5] } };
          case "opponents":
            return {
              data: {
                results: (body.roundIds as number[]).map((id) => ({ status: id % 2 ? "linked" : "missing" })),
                pendingFiles: ["x/b.docx", "y/c.docx"],
              },
            };
          default:
            return { data: {} };
        }
      },
    });
    const root = await show([TEAM], { onSynced });
    await click(syncButton(root));
    await advance(0);
    expect(syncButton(root).textContent).toContain("Syncing…");
    expect(root.textContent).toContain("files 1/3");

    await advance(6500 * 3);
    expect(posts[0]).toEqual({ action: "pages", dataset: "hspf", school: "Nueva", team: "AW" });
    expect(posts[1]).toEqual({ action: "opponents-plan", pageIds: ["p1", "p2"] });
    expect(posts.filter((p) => p.action === "opponents").map((p) => p.roundIds)).toEqual([[1, 2, 3, 4], [5]]);
    expect(posts.filter((p) => p.action === "opponents").every((p) => p.dataset === "hspf")).toBe(true);
    // Duplicate pending paths are only downloaded once.
    expect(posts.filter((p) => p.action === "file").map((p) => p.path)).toEqual(["x/a.docx", "x/b.docx", "y/c.docx"]);
    expect(root.textContent).toContain("Done: 3 seasons saved, 3 opponent rounds matched, 3 files stored.");
    expect(root.querySelector("details")).toBeNull();
    expect(onSynced).toHaveBeenCalledTimes(1);
    expect(syncButton(root).textContent).toContain("Sync from openCaselist");
  });

  it("maps the Sep/Oct high school LD dataset to hsld and numbers teams on a school page", async () => {
    installFetch({
      handler: (body) =>
        body.action === "pages" ? { data: { pages: [{ id: `${body.team}` }], pendingFiles: [] } } : { data: {} },
    });
    const root = await show([
      { dataset: "hsld_sepoct", school: "Nueva", team: "AW" },
      { dataset: "cpd", school: "Nueva", team: "BB" },
    ]);
    await click(syncButton(root));
    await advance(0);
    const pages = posts.filter((p) => p.action === "pages");
    expect(pages.map((p) => p.dataset)).toEqual(["hsld", "cpd"]);
    expect(posts.filter((p) => p.action === "opponents-plan").map((p) => p.pageIds)).toEqual([["AW"], ["BB"]]);
    expect(root.textContent).toContain("Done: 2 seasons saved, 0 opponent rounds matched, 0 files stored.");
  });

  it("waits out a 429 on a file download and retries once", async () => {
    let fileCalls = 0;
    installFetch({
      handler: (body) => {
        if (body.action === "pages") return { data: { pages: [{ id: "p1" }], pendingFiles: ["x/a.docx"] } };
        if (body.action === "opponents-plan") return { data: { roundIds: [] } };
        fileCalls++;
        return fileCalls === 1 ? { status: 429, data: {} } : { data: {} };
      },
    });
    const root = await show([TEAM]);
    await click(syncButton(root));
    await advance(0);
    expect(root.textContent).toContain("waiting out openCaselist's limit");
    expect(fileCalls).toBe(1);
    await advance(61_000);
    expect(fileCalls).toBe(2);
    expect(root.textContent).toContain("Done: 1 season saved, 0 opponent rounds matched, 1 file stored.");
    expect(root.querySelector("details")).toBeNull();
  });

  it("lists problems without aborting the run", async () => {
    installFetch({
      handler: (body) => {
        switch (body.action) {
          case "pages":
            if (body.team === "AW") return { status: 500, data: { error: "caselist down" } };
            if (body.team === "BB") return { data: { pages: [] } };
            return { data: { pages: [{ id: "p9" }], pendingFiles: ["dir/bad.docx"] } };
          case "opponents-plan":
            return { status: 400, data: {} };
          default:
            return { status: 502, data: {} };
        }
      },
    });
    const onSynced = vi.fn();
    const root = await show(
      [
        { dataset: "hspf", school: "Nueva", team: "AW" },
        { dataset: "hspf", school: "Nueva", team: "BB" },
        { dataset: "hspf", school: "Nueva", team: "CC" },
      ],
      { onSynced },
    );
    await click(syncButton(root));
    await advance(0);
    const failures = [...root.querySelectorAll("details li")].map((li) => li.textContent);
    expect(failures).toEqual([
      "Nueva AW: caselist down",
      "Nueva BB: not found on openCaselist",
      "Opponents: HTTP 400",
      "bad.docx: HTTP 502",
    ]);
    expect(root.querySelector("summary")?.textContent).toBe("4 problems");
    expect(root.textContent).toContain("Done: 1 season saved");
    expect(onSynced).toHaveBeenCalledTimes(1);
  });

  it("records failed opponent batches", async () => {
    installFetch({
      handler: (body) => {
        if (body.action === "pages") return { data: { pages: [{ id: "p1" }] } };
        if (body.action === "opponents-plan") return { data: { roundIds: [7] } };
        return { status: 500, data: { error: "boom" } };
      },
    });
    const root = await show([TEAM]);
    await click(syncButton(root));
    await advance(0);
    expect(root.querySelector("summary")?.textContent).toBe("1 problem");
    expect(root.querySelector("details li")?.textContent).toBe("Opponents: boom");
  });

  it("shows the server's message when openCaselist is not configured (503) and does not call onSynced", async () => {
    const onSynced = vi.fn();
    installFetch({ handler: () => ({ status: 503, data: { error: "No caselist session." } }) });
    const root = await show([TEAM], { onSynced });
    await click(syncButton(root));
    await advance(0);
    expect(root.textContent).toContain("No caselist session.");
    expect(onSynced).not.toHaveBeenCalled();
    expect(syncButton(root).disabled).toBe(false);
  });

  it("falls back to a generic message for a 503 without a body", async () => {
    installFetch({ handler: () => ({ status: 503, data: {} }) });
    const root = await show([TEAM]);
    await click(syncButton(root));
    await advance(0);
    expect(root.textContent).toContain("openCaselist is not configured on the server.");
  });

  it("stops after the download already waiting out its pause when Stop is pressed", async () => {
    installFetch({
      handler: (body) => {
        if (body.action === "pages") return { data: { pages: [{ id: "p1" }], pendingFiles: ["a/1", "a/2", "a/3"] } };
        if (body.action === "opponents-plan") return { data: { roundIds: [] } };
        return { data: {} };
      },
    });
    const root = await show([TEAM]);
    await click(syncButton(root));
    await advance(0);
    expect(posts.filter((p) => p.action === "file")).toHaveLength(1);
    await click(buttonText(root, "Stop")!);
    await advance(6500 * 3);
    expect(posts.filter((p) => p.action === "file").map((p) => p.path)).toEqual(["a/1", "a/2"]);
    expect(buttonText(root, "Stop")).toBeUndefined();
    expect(syncButton(root).disabled).toBe(false);
  });
});
