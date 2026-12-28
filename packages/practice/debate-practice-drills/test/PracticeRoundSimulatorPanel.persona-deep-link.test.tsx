// @vitest-environment jsdom
/**
 * @fileoverview `?personaEntry=` deep links on the Practice Round Simulator's
 * "My persona library" — the link Settings → More saved work → Opponent
 * personas → Manage puts on each saved persona. The practice page wraps the
 * panel in a collapsed `<details>`, which the link opens; the named entry is
 * outlined, marked `aria-current` and scrolled into view; an id that isn't on
 * this device shows a note instead.
 */
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  OPPONENT_PERSONAS_PAGE_HREF,
  OPPONENT_PERSONAS_SECTION_ID,
  OPPONENT_PERSONA_LINK_PARAM,
  buildOpponentPersonaOpenHref,
  type SavedCustomOpponentPersona,
} from "../src/state/customOpponentPersonaLibrary";
import { flush, mount, type Mounted } from "./helpers/mount";

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }));
const account = vi.hoisted(() => ({ mine: null as SavedCustomOpponentPersona[] | null }));
vi.mock("next/navigation", () => ({ useSearchParams: () => nav.params }));
vi.mock("../src/round/ai-versus-speech-client", () => ({ requestAiVersusSpeech: vi.fn() }));
vi.mock("../src/round/opponent-persona-speech-client", () => ({ requestAiVersusSpeechWithPersona: vi.fn() }));
vi.mock("../src/round/judge-decision-client", () => ({ requestJudgeDecision: vi.fn() }));
vi.mock("../src/round/custom-opponent-persona-library-client", () => ({
  loadMyCustomOpponentPersonas: async () => account.mine && { records: account.mine, accountId: "alex" },
  listSharedCustomOpponentPersonas: async () => null,
  saveCustomOpponentPersonaToAccount: async () => {},
  deleteCustomOpponentPersonaFromAccount: async () => {},
}));

let view: Mounted | null = null;
const scrolled: Element[] = [];

const persona = (id: string, name: string, updatedAt = 1): SavedCustomOpponentPersona => ({
  id,
  name,
  notes: `${name} spreads fast.`,
  shared: false,
  createdAt: 1,
  updatedAt,
});

/** Seeds the local library, then mounts the panel inside a closed `<details>`, as the practice page does. */
async function open(search: string, local: SavedCustomOpponentPersona[]) {
  const { saveCustomOpponentPersonaLibraryEntry } = await import("../src/state/customOpponentPersonaLibrary");
  for (const entry of local) saveCustomOpponentPersonaLibraryEntry(entry);
  nav.params = new URLSearchParams(search);
  const { PracticeRoundSimulatorPanel } = await import("../src/panels/PracticeRoundSimulatorPanel");
  view = await mount(createElement("details", { id: OPPONENT_PERSONAS_SECTION_ID }, createElement(PracticeRoundSimulatorPanel)));
  await flush(async () => {});
  return view.container;
}

const details = () => view!.container.querySelector("details") as HTMLDetailsElement;
const note = () =>
  Array.from(view!.container.querySelectorAll('[role="status"]')).find((el) => el.textContent?.includes("linked persona"));

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
  account.mine = null;
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
});

afterEach(async () => {
  await view?.unmount();
  view = null;
});

describe("buildOpponentPersonaOpenHref", () => {
  it("links to the practice page's Round simulator with the entry id encoded", () => {
    expect(OPPONENT_PERSONAS_PAGE_HREF).toBe("/practice/versus-ai");
    expect(OPPONENT_PERSONA_LINK_PARAM).toBe("personaEntry");
    expect(OPPONENT_PERSONAS_SECTION_ID).toBe("round-simulator");
    expect(buildOpponentPersonaOpenHref("p-1")).toBe("/practice/versus-ai?personaEntry=p-1#round-simulator");
    expect(buildOpponentPersonaOpenHref("a&b c#")).toBe("/practice/versus-ai?personaEntry=a%26b%20c%23#round-simulator");
  });
});

describe("PracticeRoundSimulatorPanel ?personaEntry=", () => {
  it("opens the collapsed section, then outlines and scrolls to the linked entry only", async () => {
    const container = await open("personaEntry=p-2", [persona("p-1", "Alpha"), persona("p-2", "Bravo"), persona("p-3", "Charlie")]);
    expect(details().open).toBe(true);
    const linked = container.querySelectorAll('[data-linked="true"]');
    expect(linked).toHaveLength(1);
    expect(linked[0].textContent).toContain("Bravo");
    expect(linked[0].getAttribute("aria-current")).toBe("true");
    expect(container.querySelectorAll('[aria-current="true"]')).toHaveLength(1);
    expect(scrolled).toEqual([linked[0]]);
    expect(note()).toBeUndefined();
  });

  it("trims the id from the URL", async () => {
    const container = await open("personaEntry=%20p-1%20", [persona("p-1", "Alpha")]);
    expect(container.querySelector('[data-linked="true"]')?.textContent).toContain("Alpha");
  });

  it("finds an entry that only arrives with the account merge", async () => {
    account.mine = [persona("p-9", "From another device", 5)];
    const container = await open("personaEntry=p-9", [persona("p-1", "Alpha")]);
    const linked = container.querySelector('[data-linked="true"]');
    expect(linked?.textContent).toContain("From another device");
    expect(scrolled).toEqual([linked]);
    expect(note()).toBeUndefined();
  });

  it("says so when no entry on this device has the linked id, even with an empty library", async () => {
    await open("personaEntry=gone", []);
    expect(details().open).toBe(true);
    expect(note()?.textContent).toContain("isn't in your persona library on this device");
    expect(scrolled).toEqual([]);
  });

  it("changes nothing without the param or with a blank one", async () => {
    for (const search of ["", "personaEntry=%20%20"]) {
      const container = await open(search, [persona("p-1", "Alpha")]);
      expect(details().open).toBe(false);
      expect(container.querySelector('[data-linked="true"]')).toBeNull();
      expect(note()).toBeUndefined();
      expect(scrolled).toEqual([]);
      await view!.unmount();
      view = null;
      vi.resetModules();
    }
  });

  it("does not reopen the section after the user closes it", async () => {
    await open("personaEntry=p-1", [persona("p-1", "Alpha")]);
    details().open = false;
    await view!.rerender(
      createElement("details", { id: OPPONENT_PERSONAS_SECTION_ID }, createElement((await import("../src/panels/PracticeRoundSimulatorPanel")).PracticeRoundSimulatorPanel)),
    );
    expect(details().open).toBe(false);
  });
});
