// @vitest-environment jsdom
/**
 * @fileoverview `CoachMaterialsPanel`'s `linkedMaterialId` — the material a
 * `/coaching?section=materials&material=<id>` deep link from Settings → More
 * saved work → **Manage** names. Runs against the real localStorage stores;
 * `fetch` is stubbed so the account sync is signed out unless a test serves
 * account materials. The panel module is re-imported per test so the sync
 * hook's module-level merge state starts fresh.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createElement } from "react";

import { buttonByText, click, flush, mount, query, type } from "./helpers/mount";
import type { Mounted } from "./helpers/mount";
import type { CoachMaterial } from "../src/coach/team-coach-materials";
import {
  COACH_MATERIAL_LINK_PARAM,
  COACH_MATERIALS_PAGE_HREF,
  buildCoachMaterialOpenHref,
} from "../src/state/savedCoachMaterials";

let view: Mounted;
let scrollIntoView: ReturnType<typeof vi.fn>;

const text = () => view.container.textContent ?? "";
const linked = () => view.container.querySelectorAll<HTMLElement>("[data-linked]");
const status = () => Array.from(view.container.querySelectorAll('[role="status"]')).map((node) => node.textContent ?? "");

function material(id: string, overrides: Partial<CoachMaterial> = {}): CoachMaterial {
  return { id, kind: "lecture_transcript", title: `Title ${id}`, tags: [], text: `Lecture text for ${id}`, ...overrides };
}

async function load({
  account = null as CoachMaterial[] | null,
  gate = null as Promise<void> | null,
} = {}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (init?.method) return new Response("{}");
    // Holds the mount-time account merge open until the test releases it.
    if (gate) await gate;
    if (account === null) return new Response(null, { status: 401 });
    if (url === "/api/coach-materials") return new Response(JSON.stringify(account));
    return new Response("[]");
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.resetModules();
  const { CoachMaterialsPanel } = await import("../src/panels/CoachMaterialsPanel");
  const materials = await import("../src/state/coachMaterials");
  return { CoachMaterialsPanel, materials };
}

beforeEach(() => {
  localStorage.clear();
  scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView as unknown as Element["scrollIntoView"];
});

afterEach(async () => {
  await view?.unmount();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("buildCoachMaterialOpenHref", () => {
  it("links to the Coaching page's Materials tab with the material id encoded", () => {
    expect(COACH_MATERIALS_PAGE_HREF).toBe("/research?section=materials");
    expect(COACH_MATERIAL_LINK_PARAM).toBe("material");
    expect(buildCoachMaterialOpenHref("m-1")).toBe("/research?section=materials&material=m-1");
    expect(buildCoachMaterialOpenHref("a b&c")).toBe("/research?section=materials&material=a%20b%26c");
  });
});

describe("CoachMaterialsPanel deep link", () => {
  it("outlines, marks and scrolls to the linked material once", async () => {
    const { CoachMaterialsPanel, materials } = await load();
    materials.saveCoachMaterial(material("m1"));
    materials.saveCoachMaterial(material("m2"));
    view = await mount(<CoachMaterialsPanel linkedMaterialId=" m2 " />);
    await flush();

    const rows = linked();
    expect(rows).toHaveLength(1);
    expect(rows[0].getAttribute("aria-current")).toBe("true");
    expect(rows[0].textContent).toContain("Title m2");
    expect(rows[0].className).toContain("border-primary");
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(status()).toEqual([]);

    // Re-renders (a search keystroke that still shows it) don't scroll again.
    await type(query<HTMLInputElement>(view.container, "#coach-material-search"), "Title");
    expect(linked()).toHaveLength(1);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("changes nothing without a link or with a blank one", async () => {
    const { CoachMaterialsPanel, materials } = await load();
    materials.saveCoachMaterial(material("m1"));
    for (const linkedMaterialId of [undefined, null, "", "   "]) {
      view = await mount(<CoachMaterialsPanel linkedMaterialId={linkedMaterialId} />);
      await flush();
      expect(linked()).toHaveLength(0);
      expect(status()).toEqual([]);
      expect(text()).toContain("Title m1");
      await view.unmount();
    }
    expect(scrollIntoView).not.toHaveBeenCalled();
    view = await mount(createElement(CoachMaterialsPanel));
  });

  it("says when the linked material isn't on this device (signed out, so the account wasn't checked)", async () => {
    const { CoachMaterialsPanel, materials } = await load();
    materials.saveCoachMaterial(material("m1"));
    view = await mount(<CoachMaterialsPanel linkedMaterialId="gone" />);
    await flush();

    expect(linked()).toHaveLength(0);
    expect(status()).toEqual([
      "The linked material isn't on this device, and your account couldn't be checked (signed out or offline).",
    ]);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("says when the search filter hides the linked material, and finds it once cleared", async () => {
    const { CoachMaterialsPanel, materials } = await load();
    materials.saveCoachMaterial(material("m1"));
    materials.saveCoachMaterial(material("m2", { title: "Kritik answers", text: "Cap K" }));
    view = await mount(<CoachMaterialsPanel linkedMaterialId="m1" />);
    await flush();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);

    await type(query<HTMLInputElement>(view.container, "#coach-material-search"), "Kritik");
    expect(linked()).toHaveLength(0);
    expect(status().join(" ")).toContain("hidden by the search or tag filter");
    expect(status().join(" ")).not.toContain("isn't on this device");

    await click(buttonByText(view.container, "Clear filters"));
    expect(linked()).toHaveLength(1);
    expect(status()).toEqual([]);
  });

  it("finds a material that only arrives with the account merge", async () => {
    const { CoachMaterialsPanel } = await load({ account: [{ ...material("remote"), updatedAt: Date.now() } as CoachMaterial] });
    view = await mount(<CoachMaterialsPanel linkedMaterialId="remote" />);
    await flush();
    await flush();

    const rows = linked();
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain("Title remote");
    expect(status()).toEqual([]);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  describe("a material waiting for review", () => {
    const pendingSection = () =>
      Array.from(view.container.querySelectorAll<HTMLElement>("section, div")).find((node) =>
        (node.firstElementChild?.textContent ?? "").startsWith("Pending review ("),
      ) ?? null;

    it("is outlined in Pending review, next to its Approve/Reject buttons, not in the main list", async () => {
      const { CoachMaterialsPanel, materials } = await load();
      materials.saveCoachMaterial(material("m1"));
      materials.saveCoachMaterial(material("m2", { status: "pending" }));
      view = await mount(<CoachMaterialsPanel linkedMaterialId="m2" />);
      await flush();

      const rows = linked();
      expect(rows).toHaveLength(1);
      expect(rows[0].getAttribute("aria-current")).toBe("true");
      expect(rows[0].className).toContain("border-primary");
      expect(rows[0].textContent).toContain("Title m2");
      expect(rows[0].textContent).toContain("Approve");
      expect(rows[0].textContent).toContain("Reject");
      expect(rows[0].textContent).not.toContain("History");
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      expect(status()).toEqual([]);
    });

    it("stays outlined while the search filter hides it from the main list", async () => {
      const { CoachMaterialsPanel, materials } = await load();
      materials.saveCoachMaterial(material("m1"));
      materials.saveCoachMaterial(material("m2", { status: "pending" }));
      view = await mount(<CoachMaterialsPanel linkedMaterialId="m2" />);
      await flush();

      await type(query<HTMLInputElement>(view.container, "#coach-material-search"), "Title m1");
      expect(linked()).toHaveLength(1);
      expect(linked()[0].textContent).toContain("Approve");
      expect(status()).toEqual([]);
    });

    it("moves the outline to the main list once approved, without scrolling again", async () => {
      const { CoachMaterialsPanel, materials } = await load();
      materials.saveCoachMaterial(material("m2", { status: "pending" }));
      view = await mount(<CoachMaterialsPanel linkedMaterialId="m2" />);
      await flush();
      expect(linked()[0].textContent).toContain("Approve");

      await type(query<HTMLInputElement>(view.container, "#coach-material-reviewer"), "Coach Kim");
      await click(buttonByText(view.container, "Approve"));
      await flush();

      expect(pendingSection()).toBeNull();
      const rows = linked();
      expect(rows).toHaveLength(1);
      expect(rows[0].textContent).toContain("Title m2");
      expect(rows[0].textContent).toContain("History");
      expect(rows[0].textContent).toContain("Approved");
      expect(rows[0].textContent).not.toContain("Reject");
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
    });

    it("is outlined in Pending review when it only arrives with the account merge", async () => {
      const { CoachMaterialsPanel } = await load({
        account: [{ ...material("remote", { status: "pending" }), updatedAt: Date.now() } as CoachMaterial],
      });
      view = await mount(<CoachMaterialsPanel linkedMaterialId="remote" />);
      await flush();
      await flush();

      const rows = linked();
      expect(rows).toHaveLength(1);
      expect(rows[0].textContent).toContain("Approve");
      expect(status()).toEqual([]);
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
    });
  });

  describe("while the account merge runs", () => {
    /** A merge the test finishes by calling `release()`. */
    function heldMerge() {
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      return { gate, release };
    }

    it("says it is looking instead of 'not here', then finds a material the merge brings in", async () => {
      const { gate, release } = heldMerge();
      const { CoachMaterialsPanel } = await load({
        account: [{ ...material("remote"), updatedAt: Date.now() } as CoachMaterial],
        gate,
      });
      view = await mount(<CoachMaterialsPanel linkedMaterialId="remote" />);
      await flush();

      expect(status()).toEqual(["Looking for the linked material in your account…"]);
      expect(text()).not.toContain("isn't on this device");
      expect(scrollIntoView).not.toHaveBeenCalled();

      release();
      await flush();
      await flush();

      expect(linked()).toHaveLength(1);
      expect(status()).toEqual([]);
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
    });

    it("shows the 'not here' note only after the merge, saying the account was checked", async () => {
      const { gate, release } = heldMerge();
      const { CoachMaterialsPanel, materials } = await load({ account: [], gate });
      materials.saveCoachMaterial(material("m1"));
      view = await mount(<CoachMaterialsPanel linkedMaterialId="gone" />);
      await flush();
      expect(status()).toEqual(["Looking for the linked material in your account…"]);

      release();
      await flush();
      await flush();

      expect(status()).toEqual([
        "The linked material isn't on this device or in your account. It may have been removed.",
      ]);
      expect(linked()).toHaveLength(0);
    });

    it("says the account couldn't be checked when the merge finds the browser signed out", async () => {
      const { gate, release } = heldMerge();
      const { CoachMaterialsPanel } = await load({ account: null, gate });
      view = await mount(<CoachMaterialsPanel linkedMaterialId="gone" />);
      await flush();
      expect(status()).toEqual(["Looking for the linked material in your account…"]);

      release();
      await flush();
      await flush();

      expect(status()).toEqual([
        "The linked material isn't on this device, and your account couldn't be checked (signed out or offline).",
      ]);
    });

    it("outlines a material already on this device without waiting for the merge", async () => {
      const { gate, release } = heldMerge();
      const { CoachMaterialsPanel, materials } = await load({ account: [], gate });
      materials.saveCoachMaterial(material("m1"));
      view = await mount(<CoachMaterialsPanel linkedMaterialId="m1" />);
      await flush();

      expect(status()).toEqual([]);
      expect(linked()).toHaveLength(1);
      expect(scrollIntoView).toHaveBeenCalledTimes(1);

      release();
      await flush();
      expect(status()).toEqual([]);
    });
  });
});
