// @vitest-environment jsdom
/**
 * @fileoverview The rest of a topic sprint, simulated with mock data: quest
 * board, routing, progress, sprint notes, the whiteboard and the retrospective
 * download, all on the real stores. The Sprint Notes panel is mounted next to
 * it in some tests, as it is on Teamwork's Sprint tab.
 *
 * jsdom has no layout, so `getBoundingClientRect` is faked: an 800×400 board
 * and 160×100 notes drawn at their stored position.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { saveContribution } from "@debate-ai/research-evidence/src/state/contributions";
import { saveTrackedArgument } from "@debate-ai/research-evidence/src/state/trackedArguments";
import { saveContributorAvailability } from "../src/state/contributorAvailability";
import { saveQuestTemplate } from "../src/state/dailyQuests";
import { saveRoutedTaskQueue } from "../src/state/routedTaskQueues";
import { getSprintNote, listSprintNotes, saveSprintNote } from "../src/state/sprintNotes";
import { listWhiteboardNotes, saveWhiteboardNote } from "../src/state/sprintWhiteboard";
import type { SprintNote, WhiteboardNote } from "../src/lib/team-collaboration-mode";
import { SprintNotesPanel } from "../src/panels/SprintNotesPanel";
import { TopicSprintPanel, type TopicSprintPanelProps } from "../src/panels/TopicSprintPanel";
import { button, captureDownloads } from "./helpers/dom";
import { click, flush, mount, type, type Mounted } from "./helpers/mount";

const NOW = Date.UTC(2026, 0, 15, 12, 0, 0);
const BOARD = { left: 100, top: 50, width: 800, height: 400 };
const NOTE = { width: 160, height: 100 };

let view: Mounted | null = null;
let clock = 0;

const text = () => view!.container.textContent ?? "";
const board = () => view!.container.querySelector<HTMLElement>('[data-testid="whiteboard-note-board"]')!;
const sticky = (id: string) => view!.container.querySelector<HTMLElement>(`[data-testid="whiteboard-note-${id}"]`)!;
const storedSticky = (id: string) => listWhiteboardNotes().find((note) => note.id === id)!;

function field<T extends HTMLElement = HTMLInputElement>(label: string): T {
  const found = Array.from(view!.container.querySelectorAll("label")).find(
    (node) => node.querySelector("span")?.textContent === label,
  );
  const input = found?.querySelector<T>("input, textarea");
  if (!input) throw new Error(`No field "${label}"`);
  return input;
}

const note = (id: string, overrides: Partial<SprintNote> = {}): SprintNote => ({
  id,
  topic: "Tariffs",
  authorId: "alice",
  text: `Note ${id}`,
  status: "open",
  createdAt: 1,
  updatedAt: 1,
  ...overrides,
});

const stickyNote = (id: string, overrides: Partial<WhiteboardNote> = {}): WhiteboardNote => ({
  id,
  topic: "Tariffs",
  authorId: "alice",
  text: `Sticky ${id}`,
  color: "yellow",
  createdAt: 1,
  x: 10,
  y: 10,
  ...overrides,
});

async function open(props: Partial<TopicSprintPanelProps> = {}, withSprintNotes = false) {
  view = await mount(
    <>
      <TopicSprintPanel topic="Tariffs" now={NOW} authorId="alice" {...props} />
      {withSprintNotes ? <SprintNotesPanel signedInContributorId="alice" /> : null}
    </>,
  );
  await flush(async () => {});
}

async function pointer(target: Element, kind: string, x: number, y: number, init: PointerEventInit = {}) {
  await flush(() => {
    target.dispatchEvent(
      new PointerEvent(kind, { bubbles: true, cancelable: true, pointerId: 1, button: 0, clientX: x, clientY: y, ...init }),
    );
  });
}

const capture = vi.fn();

beforeEach(() => {
  localStorage.clear();
  clock = NOW;
  capture.mockClear();
  vi.spyOn(Date, "now").mockImplementation(() => ++clock);
  globalThis.fetch = vi.fn(async () => new Response("{}", { status: 401 })) as typeof fetch;
  Element.prototype.setPointerCapture = capture;
  Element.prototype.hasPointerCapture = () => true;
  Element.prototype.releasePointerCapture = () => {};
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const id = this.getAttribute("data-testid") ?? "";
    if (id === "whiteboard-note-board") return new DOMRect(BOARD.left, BOARD.top, BOARD.width, BOARD.height);
    const stored = listWhiteboardNotes().find((entry) => id === `whiteboard-note-${entry.id}`);
    if (!stored) return new DOMRect();
    // Drawn where the panel's CSS puts it: inside the board, 160px / 96px from the far edges.
    const left = Math.min((stored.x / 100) * BOARD.width, BOARD.width - 160);
    const top = Math.min((stored.y / 100) * BOARD.height, BOARD.height - 96);
    return new DOMRect(BOARD.left + left, BOARD.top + top, NOTE.width, NOTE.height);
  });
});

afterEach(async () => {
  await view?.unmount();
  view = null;
  vi.restoreAllMocks();
});

describe("TopicSprintPanel — a sprint from stored data", () => {
  it("shows quests, routing and progress, and downloads the retrospective", async () => {
    saveQuestTemplate({ id: "q1", description: "Cut 1 tariff card", target: { kind: "card" }, targetCount: 1 });
    saveContribution({
      id: "c1", contributorId: "alice", kind: "card", likes: 0, saves: 0,
      qualitySignals: [], reviewerEndorsements: [], submittedAt: NOW,
    } as Parameters<typeof saveContribution>[0]);
    saveTrackedArgument({ id: "t1", topic: "Tariffs", argBlock: "Trade war DA", category: "DA" });
    saveContributorAvailability({
      contributorId: "alice", skillLevel: "intermediate", activeTaskCount: 0, maxConcurrentTasks: 3,
    });
    saveRoutedTaskQueue({
      topicId: "Tariffs",
      result: {
        assignments: [
          { task: { argBlock: "Trade war DA", level: "missing", requiredSkill: "novice" }, contributorId: "alice" },
        ],
        unassignedTasks: [],
      },
    });
    saveSprintNote(note("n1", { status: "needs-follow-up", text: "Update the uniqueness card" }));
    await open();

    expect(text()).toContain("Cut 1 tariff card");
    expect(text()).toContain("1 / 1");
    expect(text()).toContain("0 / 1");
    expect(text()).toContain("Carrying into the next sprint");

    const names = captureDownloads();
    let blob: Blob | null = null;
    URL.createObjectURL = (value) => {
      blob = value as Blob;
      return "blob:test";
    };
    await click(button(view!.container, "Download retrospective"));
    expect(names).toEqual(["sprint-retrospective-tariffs.txt"]);
    const report = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsText(blob!);
    });
    expect(report).toContain("Quests: 1/1 complete");
    expect(report).toContain("- alice: Update the uniqueness card");
  });

  it("skips malformed notes and sticky notes instead of blanking the panel", async () => {
    localStorage.setItem("sprintNotes", JSON.stringify([null, { id: "x" }, 7, note("n1", { status: "done" as never })]));
    localStorage.setItem(
      "sprintWhiteboardNotes",
      JSON.stringify([null, { id: "x" }, { id: "s1", topic: "Tariffs", text: "Saved before positions" }]),
    );
    await open();
    expect(text()).toContain("Note n1");
    expect(text()).toContain("Saved before positions");
    expect(getSprintNote("n1")?.status).toBe("open");
    expect(storedSticky("s1")).toMatchObject({ x: 0, y: 0, color: "yellow", authorId: "me" });
  });
});

describe("TopicSprintPanel — sprint notes", () => {
  it("adds, marks, unassigns and removes a note", async () => {
    await open();
    await type(field("New note"), "Find a 2026 tariff card");
    await type(field("Assign to (optional)"), "bob");
    await click(button(view!.container, "Add note"));
    expect(text()).toContain("alice → bob");

    await click(button(view!.container, "covered"));
    expect(listSprintNotes()[0]).toMatchObject({ status: "covered", assignedToId: "bob" });
    await click(button(view!.container, "Unassign"));
    expect(listSprintNotes()[0]).not.toHaveProperty("assignedToId");
    await click(button(view!.container, "Remove"));
    expect(listSprintNotes()).toEqual([]);
  });

  it("still adds notes when the contributor id field is blank", async () => {
    await open({ authorId: "  " });
    await type(field("New note"), "No author typed");
    await click(button(view!.container, "Add note"));
    expect(listSprintNotes()).toMatchObject([{ text: "No author typed", authorId: "me" }]);
  });

  it("changes the stored note, not the copy it rendered", async () => {
    saveSprintNote(note("n1"));
    saveSprintNote(note("n2"));
    await open();
    // Written behind the panel's back, with no event to refresh it.
    localStorage.setItem("sprintNotes", JSON.stringify([note("n1", { assignedToId: "carol", text: "Edited" })]));
    await click(button(view!.container, "covered", 0));
    expect(listSprintNotes()).toMatchObject([{ id: "n1", text: "Edited", assignedToId: "carol", status: "covered" }]);
  });

  it("doesn't bring back a note removed since it was rendered", async () => {
    saveSprintNote(note("n1"));
    await open();
    localStorage.setItem("sprintNotes", "[]");
    await click(button(view!.container, "covered"));
    expect(listSprintNotes()).toEqual([]);
  });

  it("stays in step with the Sprint Notes panel on the same page", async () => {
    await open({}, true);
    const [sprint, notes] = Array.from(view!.container.children) as HTMLElement[];
    await type(field("New note"), "Shared between panels");
    await click(button(sprint, "Add note"));
    expect(notes.textContent).toContain("Shared between panels");

    await type(notes.querySelector<HTMLInputElement>('input[placeholder="Assign to…"]')!, "bob");
    await click(button(notes, "Assign"));
    expect(sprint.textContent).toContain("alice → bob");
  });
});

describe("TopicSprintPanel — whiteboard", () => {
  it("removes a sticky note without capturing the pointer, so the click arrives", async () => {
    saveWhiteboardNote(stickyNote("s1"));
    await open();
    const remove = button(sticky("s1"), "Remove");
    await pointer(remove, "pointerdown", 200, 100);
    expect(capture).not.toHaveBeenCalled();
    await pointer(remove, "pointerup", 200, 100);
    await click(remove);
    expect(listWhiteboardNotes()).toEqual([]);
  });

  it("saves a drag once, on release", async () => {
    saveWhiteboardNote(stickyNote("s1"));
    await open();
    await pointer(sticky("s1"), "pointerdown", 200, 100);
    await pointer(sticky("s1"), "pointermove", 280, 140);
    expect(storedSticky("s1")).toMatchObject({ x: 10, y: 10 });
    await pointer(sticky("s1"), "pointerup", 280, 140);
    expect(storedSticky("s1").x).toBeCloseTo(20);
    expect(storedSticky("s1").y).toBeCloseTo(20);
  });

  it("keeps a note dragged past the edge fully on the board", async () => {
    saveWhiteboardNote(stickyNote("s1"));
    await open();
    await pointer(sticky("s1"), "pointerdown", 200, 100);
    await pointer(sticky("s1"), "pointermove", 5000, 5000);
    await pointer(sticky("s1"), "pointerup", 5000, 5000);
    expect(storedSticky("s1").x).toBeCloseTo(80); // (800 - 160) / 800
    expect(storedSticky("s1").y).toBeCloseTo(75); // (400 - 100) / 400
  });

  it("picks a note stored at the far edge up from where it is drawn", async () => {
    saveWhiteboardNote(stickyNote("s1", { x: 100, y: 10 }));
    await open();
    await pointer(sticky("s1"), "pointerdown", 800, 100);
    await pointer(sticky("s1"), "pointermove", 720, 100);
    await pointer(sticky("s1"), "pointerup", 720, 100);
    expect(storedSticky("s1").x).toBeCloseTo(70); // drawn at 80%, moved 10% left
  });

  it("writes nothing for a press without a move, a right-click or a cancelled drag", async () => {
    saveWhiteboardNote(stickyNote("s1"));
    await open();
    const before = localStorage.getItem("sprintWhiteboardNotes");
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    await pointer(sticky("s1"), "pointerdown", 200, 100);
    await pointer(sticky("s1"), "pointerup", 200, 100);
    await pointer(sticky("s1"), "pointerdown", 200, 100, { button: 2 });
    await pointer(sticky("s1"), "pointermove", 300, 100);
    await pointer(sticky("s1"), "pointerup", 300, 100);
    await pointer(sticky("s1"), "pointerdown", 200, 100);
    await pointer(sticky("s1"), "pointermove", 300, 100);
    await pointer(sticky("s1"), "pointercancel", 0, 0);
    expect(setItem.mock.calls.filter(([key]) => key === "sprintWhiteboardNotes")).toEqual([]);
    expect(localStorage.getItem("sprintWhiteboardNotes")).toBe(before);
  });

  it("keeps note text unselectable, since a selection turns the next drag into a text drag", async () => {
    saveWhiteboardNote(stickyNote("s1"));
    await open();
    expect(sticky("s1").classList.contains("select-none")).toBe(true);
  });

  it("ignores a second finger during a drag", async () => {
    saveWhiteboardNote(stickyNote("s1"));
    saveWhiteboardNote(stickyNote("s2", { x: 50 }));
    await open();
    await pointer(sticky("s1"), "pointerdown", 200, 100);
    await pointer(sticky("s1"), "pointermove", 280, 100);
    await pointer(sticky("s2"), "pointerdown", 600, 100, { pointerId: 2 });
    await pointer(sticky("s2"), "pointermove", 100, 300, { pointerId: 2 });
    await pointer(sticky("s2"), "pointerup", 100, 300, { pointerId: 2 });
    await pointer(sticky("s1"), "pointerup", 280, 100);
    expect(storedSticky("s1").x).toBeCloseTo(20);
    expect(storedSticky("s2")).toMatchObject({ x: 50, y: 10 });
  });

  it("puts a new note in a free spot after one is removed", async () => {
    await open({ authorId: "" });
    const add = async (value: string) => {
      await type(field<HTMLTextAreaElement>("New sticky note"), value);
      await click(button(view!.container, "Add sticky note"));
    };
    for (const value of ["A", "B", "C"]) await add(value);
    await click(button(board(), "Remove", 0));
    await add("D");
    const spots = listWhiteboardNotes().map(({ x, y }) => `${x},${y}`);
    expect(new Set(spots).size).toBe(3);
    expect(listWhiteboardNotes().every((entry) => entry.authorId === "me")).toBe(true);
  });
});
