// @vitest-environment jsdom
/**
 * @fileoverview `?prepNote=` deep links into the Prep Notes panel — the link
 * Settings → Saved data → **Prep Notes** → **Manage** uses for a note it
 * can't open on a flow or a round summary (`buildPrepNoteOpenHref`). The
 * named note is outlined, marked `aria-current` and scrolled into view once
 * (also when it only arrives with the account's tool-record pull); an id that
 * isn't on this device shows a note instead.
 */

import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  beginToolRecordPull,
  markToolRecordCollectionPulled,
  resetToolRecordPull,
} from "@debate-ai/research-evidence/src/account-sync/tool-record-pull-state";

import { PrepNotesPanel } from "../src/panels/PrepNotesPanel";
import {
  PREP_NOTE_ID_MAX,
  PREP_NOTE_LINK_PARAM,
  PREP_NOTES_PAGE_HREF,
  PREP_NOTES_PANEL_ANCHOR,
  buildPrepNoteOpenHref,
  parsePrepNoteLinkId,
} from "../src/state/prepNoteLinks";
import { mount, type Mounted } from "./helpers/mount";

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => nav.params }));

const note = (id: string, text: string) => ({
  id,
  roundId: "round-1",
  authorId: "coach",
  text,
  status: "open",
  createdAt: 1,
  updatedAt: 1,
});

let view: Mounted | undefined;
const scrolled: Element[] = [];

async function open(search: string, notes: ReturnType<typeof note>[]) {
  localStorage.setItem("prepNotes", JSON.stringify(notes));
  nav.params = new URLSearchParams(search);
  view = await mount(<PrepNotesPanel />);
}

/** The wrapper of the note whose text is `text`. */
const row = (text: string) =>
  [...document.querySelectorAll('[data-slot="panel-row"]')].find((el) => el.textContent?.includes(text))
    ?.parentElement ?? null;

const linkedNote = () =>
  [...document.querySelectorAll('[role="status"]')].find((el) => el.textContent?.includes("linked prep note")) ?? null;

beforeEach(() => {
  localStorage.clear();
  resetToolRecordPull();
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
});

afterEach(async () => {
  await view?.unmount();
  view = undefined;
  resetToolRecordPull();
  localStorage.clear();
});

describe("prep note links", () => {
  it("builds the Prep stage link with the note id encoded and the panel anchor", () => {
    expect(PREP_NOTE_LINK_PARAM).toBe("prepNote");
    expect(PREP_NOTES_PAGE_HREF).toBe("/research?section=workspace&stage=prep");
    expect(PREP_NOTES_PANEL_ANCHOR).toBe("panel-prep-notes");
    expect(buildPrepNoteOpenHref("n1")).toBe("/research?section=workspace&stage=prep&prepNote=n1#panel-prep-notes");
    expect(buildPrepNoteOpenHref("a b&c#d")).toBe(
      "/research?section=workspace&stage=prep&prepNote=a%20b%26c%23d#panel-prep-notes",
    );
  });

  it("accepts a trimmed, bounded id without control characters", () => {
    expect(parsePrepNoteLinkId(" round-note-1 ")).toBe("round-note-1");
    expect(parsePrepNoteLinkId("x".repeat(PREP_NOTE_ID_MAX))).toBe("x".repeat(PREP_NOTE_ID_MAX));
    for (const value of [undefined, null, 42, {}, "", "   ", "a\nb", "a\u007fb", "x".repeat(PREP_NOTE_ID_MAX + 1)]) {
      expect(parsePrepNoteLinkId(value), JSON.stringify(value) ?? "undefined").toBeNull();
    }
  });
});

describe("PrepNotesPanel ?prepNote= deep link", () => {
  it("outlines, marks and scrolls to the linked note only", async () => {
    await open("section=workspace&stage=prep&prepNote=n2", [note("n1", "First"), note("n2", "Second"), note("n3", "Third")]);
    const linked = row("Second")!;
    expect(linked.getAttribute("aria-current")).toBe("true");
    expect(linked.hasAttribute("data-linked")).toBe(true);
    expect(linked.querySelector('[data-slot="panel-row"]')!.className).toContain("ring-2");
    expect(scrolled).toEqual([linked]);
    for (const other of [row("First")!, row("Third")!]) {
      expect(other.hasAttribute("aria-current")).toBe(false);
      expect(other.querySelector('[data-slot="panel-row"]')!.className).not.toContain("ring-2");
    }
    expect(linkedNote()).toBeNull();
  });

  it("decodes an id with symbols and ignores surrounding blanks", async () => {
    await open(`prepNote=${encodeURIComponent(" a b&c ")}`, [note("a b&c", "Symbols")]);
    expect(row("Symbols")!.getAttribute("aria-current")).toBe("true");
  });

  it("says so when the linked note isn't on this device and the account wasn't checked", async () => {
    await open("prepNote=missing", [note("n1", "First")]);
    expect(linkedNote()?.textContent).toContain("isn't on this device, and your account couldn't be checked");
    expect(row("First")!.hasAttribute("aria-current")).toBe(false);
    expect(scrolled).toEqual([]);
  });

  it("shows the note above the empty state when there are no notes at all", async () => {
    await open("prepNote=missing", []);
    expect(linkedNote()).not.toBeNull();
    expect(document.body.textContent).toContain("No prep notes yet.");
  });

  it("waits for the account pull, then finds a note that arrives with it", async () => {
    beginToolRecordPull();
    await open("prepNote=n9", [note("n1", "First")]);
    expect(linkedNote()?.textContent).toContain("Looking for the linked prep note");
    expect(scrolled).toEqual([]);

    await act(async () => {
      const merged = JSON.stringify([note("n1", "First"), note("n9", "From the account")]);
      localStorage.setItem("prepNotes", merged);
      window.dispatchEvent(new StorageEvent("storage", { key: "prepNotes", newValue: merged }));
      markToolRecordCollectionPulled("prepNotes", true);
    });

    const linked = row("From the account")!;
    expect(linked.getAttribute("aria-current")).toBe("true");
    expect(scrolled).toEqual([linked]);
    expect(linkedNote()).toBeNull();
  });

  it("says the account was checked when the pull finished without the note", async () => {
    beginToolRecordPull();
    await open("prepNote=gone", [note("n1", "First")]);
    await act(async () => {
      markToolRecordCollectionPulled("prepNotes", true);
    });
    expect(linkedNote()?.textContent).toContain("isn't on this device or in your account");
  });

  it("does nothing without the param", async () => {
    await open("section=workspace&stage=prep", [note("n1", "First")]);
    expect(document.querySelector('[aria-current="true"]')).toBeNull();
    expect(linkedNote()).toBeNull();
    expect(scrolled).toEqual([]);
  });
});
