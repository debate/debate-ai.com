/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  search: new URLSearchParams(),
  shared: null as null | { flow: any; edits: any[]; onApply: (flow: any) => void; onSyncPulled: () => void },
  editLog: null as null | { onChange: () => void },
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => mocks.search }));
vi.mock("../../../src/components/research/identity/PrepNotesWithIdentity", async () =>
  (await import("../../helpers/cov-app-panel-stubs")).stubModule(["PrepNotesWithIdentity"]),
);
vi.mock("@debate-ai/round", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/round")>()),
  ...(await import("../../helpers/cov-app-panel-stubs")).stubModule([
    "OpponentTeamProfilesPanel",
    "DebaterStatsPanel",
    "PreRoundBriefingsPanel",
    "StrategyPanel",
  ]),
  SharedFlowSyncPanel: (props: any) => {
    mocks.shared = props;
    return <div data-stub="SharedFlowSyncPanel" />;
  },
  FlowEditLogPanel: (props: any) => {
    mocks.editLog = props;
    return <div data-stub="FlowEditLogPanel" />;
  },
}));
vi.mock("@debate-ai/practice-rounds", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/practice-rounds")>()),
  ...(await import("../../helpers/cov-app-panel-stubs")).stubModule([
    "AiVersusRoundPanel",
    "ArgumentTreePanel",
    "CoachingSessionsPanel",
    "DrillSetsPanel",
    "FlowAnnotationsPanel",
    "FlowSummariesPanel",
    "JudgeDecisionPanel",
    "PracticePartnersPanel",
    "PracticeRoundSimulatorPanel",
    "WordCountRoundsPanel",
  ]),
}));
vi.mock("@debate-ai/team-collaboration", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/team-collaboration")>()),
  ...(await import("../../helpers/cov-app-panel-stubs")).stubModule(["CoachingProgramsPanel"]),
}));
vi.mock("@debate-ai/speech-writer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/speech-writer")>()),
  ...(await import("../../helpers/cov-app-panel-stubs")).stubModule(["CoachMaterialsPanel", "JudgeProfilesPanel"]),
}));
vi.mock("@debate-ai/community", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/community")>()),
  ...(await import("../../helpers/cov-app-panel-stubs")).stubModule(["NewsStreamPanel"]),
}));

import { useFlowStore } from "@debate-ai/round";
import { COACH_SECTIONS, CoachHub, isCoachStageId } from "../../../src/components/coach/CoachHub";
import { allByText, click, cleanup, flush, installDomShims, mount } from "../../helpers/dom";

const flowOf = (id: number, content: string) => ({
  content,
  level: 0,
  columns: [],
  invert: false,
  focus: false,
  index: 0,
  lastFocus: [],
  children: [],
  id,
});
const edit = (id: string, flowId: number) => ({ id, flowId, boxPath: [0], authorId: "a", content: "x", timestampMs: Number(id.replace(/\D/g, "")) || 1 });
const seedEdits = (edits: unknown[]) => localStorage.setItem("flowEdits", JSON.stringify(edits));
const storedEdits = () => JSON.parse(localStorage.getItem("flowEdits") ?? "[]") as Array<{ id: string }>;
const stubs = () => [...document.querySelectorAll("[data-stub]")].map((el) => el.getAttribute("data-stub"));
const tab = (label: string) => allByText(label, "[role=tab]")[0];
const roundLabel = () => document.querySelector("section[aria-label='Current round'] p[aria-live]")!.textContent;
const roundLink = () => document.querySelector<HTMLAnchorElement>("section[aria-label='Current round'] a")!;

beforeAll(() => installDomShims());
beforeEach(() => {
  mocks.search = new URLSearchParams();
  mocks.shared = null;
  mocks.editLog = null;
  localStorage.clear();
  window.history.replaceState({}, "", "/");
  useFlowStore.setState({ flows: [], selected: 0 });
});
afterEach(() => {
  cleanup();
  useFlowStore.setState({ flows: [], selected: 0 });
});

describe("isCoachStageId", () => {
  it("accepts exactly the hub's stage ids", () => {
    for (const section of COACH_SECTIONS) expect(isCoachStageId(section.id)).toBe(true);
    expect(isCoachStageId("programs")).toBe(false);
    expect(isCoachStageId("")).toBe(false);
    expect(isCoachStageId(null)).toBe(false);
    expect(isCoachStageId(undefined)).toBe(false);
  });
});

describe("CoachHub sections", () => {
  it("opens on the Flow stage with its four panels", async () => {
    mount(<CoachHub />);
    await flush();
    expect(stubs()).toEqual(["ArgumentTreePanel", "FlowSummariesPanel", "SharedFlowSyncPanel", "FlowEditLogPanel"]);
  });

  it.each([
    ["Coaching", ["CoachingSessionsPanel", "CoachingProgramsPanel", "DrillSetsPanel", "CoachMaterialsPanel", "NewsStreamPanel"]],
    ["Prep", ["PreRoundBriefingsPanel", "PrepNotesWithIdentity", "DebaterStatsPanel", "FlowAnnotationsPanel"]],
    ["Scouting", ["OpponentTeamProfilesPanel", "JudgeProfilesPanel", "StrategyPanel"]],
    ["Practice", ["PracticePartnersPanel", "PracticeRoundSimulatorPanel", "AiVersusRoundPanel", "WordCountRoundsPanel", "JudgeDecisionPanel"]],
  ])("switches to %s and mounts only that stage's panels", async (label, expected) => {
    mount(<CoachHub />);
    await flush();
    click(tab(label));
    await flush();
    expect(stubs()).toEqual(expected);
  });

  it("remembers the chosen stage and reflects it in ?stage=", async () => {
    mount(<CoachHub />);
    await flush();
    click(tab("Scouting"));
    expect(localStorage.getItem("coachHubSection")).toBe("scouting");
    expect(new URLSearchParams(window.location.search).get("stage")).toBe("scouting");
  });

  it("restores the remembered stage on a fresh mount", async () => {
    localStorage.setItem("coachHubSection", "prep");
    mount(<CoachHub />);
    await flush();
    expect(stubs()).toContain("PreRoundBriefingsPanel");
  });

  it("opens the stage named by ?stage=, over the remembered one", async () => {
    localStorage.setItem("coachHubSection", "prep");
    mocks.search = new URLSearchParams({ stage: "practice" });
    mount(<CoachHub />);
    await flush();
    expect(stubs()).toContain("PracticePartnersPanel");
    expect(stubs()).not.toContain("PreRoundBriefingsPanel");
  });

  it("honours a stage in the legacy ?section= parameter", async () => {
    mocks.search = new URLSearchParams({ section: "scouting" });
    mount(<CoachHub />);
    await flush();
    expect(stubs()).toContain("JudgeProfilesPanel");
  });

  it("ignores a ?section= that is not a stage (the Coaching page's own tabs)", async () => {
    mocks.search = new URLSearchParams({ section: "programs" });
    mount(<CoachHub />);
    await flush();
    expect(stubs()).toContain("ArgumentTreePanel");
  });
});

describe("CoachHub coach material deep link", () => {
  const materialProps = () =>
    JSON.parse(document.querySelector("[data-stub='CoachMaterialsPanel']")?.getAttribute("data-props") ?? "{}");

  it("hands ?material= to the Coaching stage's Coach Materials panel", async () => {
    mocks.search = new URLSearchParams({ stage: "coaching", material: "mat-7" });
    mount(<CoachHub />);
    await flush();
    expect(materialProps()).toEqual({ linkedMaterialId: "mat-7" });
  });

  it("opens the Coaching stage for a material link that names no stage, over the remembered one", async () => {
    localStorage.setItem("coachHubSection", "prep");
    mocks.search = new URLSearchParams({ material: "mat-7" });
    mount(<CoachHub />);
    await flush();
    expect(stubs()).toContain("CoachMaterialsPanel");
    expect(stubs()).not.toContain("PreRoundBriefingsPanel");
    expect(materialProps()).toEqual({ linkedMaterialId: "mat-7" });
  });

  it("keeps the stage a link names, even with ?material=", async () => {
    mocks.search = new URLSearchParams({ stage: "scouting", material: "mat-7" });
    mount(<CoachHub />);
    await flush();
    expect(stubs()).toContain("JudgeProfilesPanel");
    expect(stubs()).not.toContain("CoachMaterialsPanel");
  });

  it("passes no link without the parameter, and ignores a blank one", async () => {
    mocks.search = new URLSearchParams({ stage: "coaching" });
    mount(<CoachHub />);
    await flush();
    expect(materialProps()).toEqual({ linkedMaterialId: null });
    cleanup();
    // URL-driven stages persist to storage (same path as clicking a tab); clear
    // so a blank `?material=` does not reopen Coaching via the remembered stage.
    localStorage.removeItem("coachHubSection");

    mocks.search = new URLSearchParams({ material: "  " });
    mount(<CoachHub />);
    await flush();
    expect(stubs()).toContain("ArgumentTreePanel");
  });
});

describe("CoachHub current round bar", () => {
  it("invites the user to flow a round when none exists", async () => {
    mount(<CoachHub />);
    await flush();
    expect(roundLabel()).toBe("No round selected");
    expect(roundLink().textContent).toContain("Flow a round");
    expect(roundLink().getAttribute("href")).toBe("/debate");
  });

  it("names the selected round by the first line of its text", async () => {
    useFlowStore.setState({ flows: [flowOf(1, "  Harvard vs Emory  \nsecond line")], selected: 0 });
    mount(<CoachHub />);
    await flush();
    expect(roundLabel()).toBe("Harvard vs Emory");
    expect(roundLink().textContent).toContain("Change round");
  });

  it("calls an unnamed lone round 'Untitled round'", async () => {
    useFlowStore.setState({ flows: [flowOf(1, "")], selected: 0 });
    mount(<CoachHub />);
    await flush();
    expect(roundLabel()).toBe("Untitled round");
  });

  it("locates an unnamed round among several", async () => {
    useFlowStore.setState({ flows: [flowOf(1, "A"), flowOf(2, ""), flowOf(3, "C")], selected: 1 });
    mount(<CoachHub />);
    await flush();
    expect(roundLabel()).toBe("Untitled round (2 of 3)");
  });

  it("shows 'No round selected' when the selection points past the flows", async () => {
    useFlowStore.setState({ flows: [flowOf(1, "A")], selected: 4 });
    mount(<CoachHub />);
    await flush();
    expect(roundLabel()).toBe("No round selected");
  });
});

describe("CoachHub shared flow sync wiring", () => {
  it("hands the sync panel the selected flow and only that flow's logged edits", async () => {
    seedEdits([edit("e2", 2), edit("e1", 1), edit("e3", 2)]);
    useFlowStore.setState({ flows: [flowOf(1, "One"), flowOf(2, "Two")], selected: 1 });
    mount(<CoachHub />);
    await flush();
    expect(mocks.shared!.flow.id).toBe(2);
    expect(mocks.shared!.edits.map((e) => e.id)).toEqual(["e2", "e3"]);
  });

  it("falls back to an empty flow before one exists", async () => {
    seedEdits([edit("e1", 1)]);
    mount(<CoachHub />);
    await flush();
    expect(mocks.shared!.flow).toMatchObject({ id: 0, content: "", children: [] });
    expect(mocks.shared!.edits).toEqual([]);
  });

  it("applies an accepted merge to the selected flow and clears that flow's edit log", async () => {
    seedEdits([edit("e1", 1), edit("e2", 2), edit("e3", 2)]);
    useFlowStore.setState({ flows: [flowOf(1, "One"), flowOf(2, "Two")], selected: 1 });
    mount(<CoachHub />);
    await flush();

    const merged = flowOf(2, "Two merged");
    act(() => mocks.shared!.onApply(merged));
    await flush();

    expect(useFlowStore.getState().flows.map((f) => f.content)).toEqual(["One", "Two merged"]);
    expect(storedEdits().map((e) => e.id)).toEqual(["e1"]);
    expect(mocks.shared!.edits).toEqual([]);
    expect(roundLabel()).toBe("Two merged");
  });

  it("re-reads the log when the edit-log panel changes it or a sync pulls edits in", async () => {
    useFlowStore.setState({ flows: [flowOf(1, "One")], selected: 0 });
    mount(<CoachHub />);
    await flush();
    expect(mocks.shared!.edits).toEqual([]);

    seedEdits([edit("e1", 1)]);
    act(() => mocks.editLog!.onChange());
    expect(mocks.shared!.edits.map((e) => e.id)).toEqual(["e1"]);

    seedEdits([edit("e1", 1), edit("e2", 1)]);
    act(() => mocks.shared!.onSyncPulled());
    expect(mocks.shared!.edits.map((e) => e.id)).toEqual(["e1", "e2"]);
  });
});
