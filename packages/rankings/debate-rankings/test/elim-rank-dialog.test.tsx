// @vitest-environment jsdom
/**
 * @fileoverview The full "Elim finish rank" modal: tabs per span, the page's
 * own school summary, the school filter and paging.
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { ElimRankDialog, type ElimRankSpan } from "../src/leaderboard/profile/ElimRankDialog";
import type { NdtSchoolHistory } from "../src/sync/ndt-school-history";
import { click, flush, mount, type, type Mounted } from "./helpers/mount";

const school = (name: string, elims: NdtSchoolHistory["elims"]): NdtSchoolHistory => ({
  school: name,
  years: [],
  elims,
  championships: [],
  atLargeBids: [],
  copelandWinners: [],
  speakerAwards: [],
  coachingAwards: [],
});

const SPANS: ElimRankSpan[] = [
  { id: "decade", label: "Elim finish rank, 2016–2025", short: "Last decade", sinceYear: 2016, recentFromYear: 2016 },
  { id: "allYears", label: "Elim finish rank, all years", short: "All years", sinceYear: -Infinity, recentFromYear: 2016 },
];

const SCHOOLS = [
  school("Harvard University (MA)", [
    { year: 2023, team: "A & B", round: "Champion" },
    { year: 2022, team: "C & D", round: "Octas" },
  ]),
  school("Wake Forest University (NC)", [{ year: 2023, team: "E & F", round: "Finals" }]),
  school("Old Timers College (OH)", [{ year: 1990, team: "G & H", round: "Semis" }]),
  school("No Round University (TX)", [{ year: 2023, team: "I & J" }]),
];

let view: Mounted | null = null;
afterEach(async () => {
  await view?.unmount();
  view = null;
});

interface Props {
  spanId: ElimRankSpan["id"] | null;
  ownSchool?: string;
  schools?: NdtSchoolHistory[];
  onSpan?: (id: ElimRankSpan["id"]) => void;
  onClose?: () => void;
}
const dialogEl = (p: Props) => (
  <ElimRankDialog
    schools={p.schools ?? SCHOOLS}
    spans={SPANS}
    spanId={p.spanId}
    ownSchool={p.ownSchool ?? "Harvard University (MA)"}
    onSpan={p.onSpan ?? (() => {})}
    onClose={p.onClose ?? (() => {})}
  />
);
async function show(p: Props) {
  view = await mount(dialogEl(p));
  return view.container;
}
const rowsOf = (root: HTMLElement) =>
  [...root.querySelectorAll("ol li")].map((li) => ({
    school: li.querySelector("a")?.textContent,
    rank: li.querySelector("span")?.textContent,
    href: li.querySelector("a")?.getAttribute("href"),
    own: li.hasAttribute("data-own-school"),
  }));

describe("ElimRankDialog", () => {
  it("renders nothing inside the dialog while closed", async () => {
    const root = await show({ spanId: null });
    expect(root.querySelector("dialog")?.hasAttribute("open")).toBe(false);
    expect(root.querySelector("h2")).toBeNull();
  });

  it("opens the modal and ranks schools by elim finish score, marking the page's school", async () => {
    const root = await show({ spanId: "decade" });
    const dialog = root.querySelector("dialog") as HTMLDialogElement;
    expect(dialog.hasAttribute("open")).toBe(true);
    expect(root.querySelector("h2")?.textContent).toBe("Elim finish rank, 2016–2025");
    const rows = rowsOf(root);
    expect(rows.map((r) => [r.school, r.rank])).toEqual([
      ["Harvard University (MA)", "#1"],
      ["Wake Forest University (NC)", "#2"],
    ]);
    expect(rows[0].own).toBe(true);
    expect(rows[1].own).toBe(false);
    expect(rows[0].href).toMatch(/^\/@/);
    expect(root.textContent).toContain("Harvard University (MA): #1 of 2");
    expect(root.textContent).toContain("2 elims");
    expect(root.textContent).toContain("1 elim");
  });

  it("says the school is unranked when it has no elims in the span, and includes older elims in all years", async () => {
    const root = await show({ spanId: "decade", ownSchool: "Old Timers College (OH)" });
    expect(root.textContent).toContain("unranked in this span (no elims)");
    await view!.rerender(dialogEl({ spanId: "allYears", ownSchool: "Old Timers College (OH)" }));
    expect(rowsOf(root).map((r) => r.school)).toContain("Old Timers College (OH)");
    expect(root.textContent).toContain("seasons before 2016 at");
  });

  it("switches span through the tabs", async () => {
    const onSpan = vi.fn();
    const root = await show({ spanId: "decade", onSpan });
    const tabs = [...root.querySelectorAll('[role="tab"]')] as HTMLElement[];
    expect(tabs.map((t) => [t.textContent, t.getAttribute("aria-selected")])).toEqual([
      ["Last decade", "true"],
      ["All years", "false"],
    ]);
    await click(tabs[1]);
    expect(onSpan).toHaveBeenCalledWith("allYears");
  });

  it("filters by school name case-insensitively and reports no matches", async () => {
    const root = await show({ spanId: "decade" });
    const search = root.querySelector('input[type="search"]') as HTMLInputElement;
    await type(search, "  WAKE ");
    expect(rowsOf(root).map((r) => r.school)).toEqual(["Wake Forest University (NC)"]);
    await type(search, "zzz");
    expect(root.textContent).toContain("No matches.");
  });

  it("closes from the close button, from the backdrop, and when the dialog closes itself", async () => {
    const onClose = vi.fn();
    const root = await show({ spanId: "decade", onClose });
    await click(root.querySelector('button[aria-label="Close"]') as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(1);
    await click(root.querySelector("dialog")!);
    expect(onClose).toHaveBeenCalledTimes(2);
    await click(root.querySelector("ol")!);
    expect(onClose).toHaveBeenCalledTimes(2);
    await flush(() => {
      root.querySelector("dialog")!.dispatchEvent(new Event("close"));
    });
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("hides the modal again when spanId goes back to null", async () => {
    const root = await show({ spanId: "decade" });
    await view!.rerender(dialogEl({ spanId: null }));
    expect(root.querySelector("dialog")?.hasAttribute("open")).toBe(false);
  });

  it("pages long lists 50 rows at a time", async () => {
    const many = Array.from({ length: 120 }, (_, i) =>
      school(`School ${String(i).padStart(3, "0")}`, [{ year: 2023, team: "X & Y", round: "Octas" }]),
    );
    const root = await show({ spanId: "decade", schools: many, ownSchool: "School 000" });
    expect(rowsOf(root)).toHaveLength(50);
    const more = () => [...root.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Show more"))!;
    expect(more().textContent).toBe("Show more (70 left)");
    await click(more());
    expect(rowsOf(root)).toHaveLength(100);
    await click(more());
    expect(rowsOf(root)).toHaveLength(120);
    expect(root.textContent).not.toContain("Show more");
    // Ties share a rank.
    expect(rowsOf(root).every((r) => r.rank === "#1")).toBe(true);
  });
});
