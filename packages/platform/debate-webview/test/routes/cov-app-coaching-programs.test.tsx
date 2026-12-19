/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  drillSets: undefined as undefined | unknown[],
  flows: [] as Array<{ contributorId: string; roundId: string; extra?: string }>,
  panel: null as null | { drillReviewEvents: unknown; memberDrillPracticeStatus: Record<string, any> },
  calendar: vi.fn(),
  stats: vi.fn(),
  practiceRounds: vi.fn(),
  coachingPage: vi.fn(),
}));

vi.mock("@debate-ai/community", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/community")>()),
  CoachingProgramRosterAnalyticsPanel: (props: any) => {
    mocks.panel = props;
    return <div data-testid="panel" />;
  },
}));
vi.mock("@debate-ai/practice-rounds", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/practice-rounds")>()),
  useDrillSets: () => ({ drillSets: mocks.drillSets }),
}));
vi.mock("@debate-ai/practice-rounds/src/state/drillSets", () => ({
  buildDrillReviewCalendarEvents: mocks.calendar,
  buildContributorDrillCompletionStats: mocks.stats,
}));
vi.mock("@debate-ai/team-collaboration/src/state/roundContributorFlows", () => ({
  listRoundContributorFlows: () => mocks.flows,
  buildCoachingProgramMemberPracticeRounds: mocks.practiceRounds,
}));
vi.mock("../../src/routes/coach/page", () => ({
  CoachingPage: (props: { initialSection?: string }) => {
    mocks.coachingPage(props);
    return <div data-testid="coaching-page" data-section={props.initialSection} />;
  },
}));

import { CoachingProgramRosterAnalyticsWithDrills } from "../../src/routes/coaching-programs/CoachingProgramRosterAnalyticsWithDrills";
import CoachingProgramsPage from "../../src/routes/coaching-programs/page";
import { cleanup, flush, installDomShims, mount } from "../helpers/dom";

beforeAll(() => installDomShims());
beforeEach(() => {
  mocks.drillSets = [];
  mocks.flows = [];
  mocks.panel = null;
  mocks.calendar.mockReturnValue([{ id: "event" }]);
  mocks.stats.mockReturnValue({});
  mocks.practiceRounds.mockReturnValue([]);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("CoachingProgramRosterAnalyticsWithDrills", () => {
  it("passes the drill review calendar built from the coach's drill sets", async () => {
    mocks.drillSets = [{ id: "set-1" }];
    mount(<CoachingProgramRosterAnalyticsWithDrills />);
    await flush();
    expect(mocks.calendar).toHaveBeenCalledWith([{ id: "set-1" }]);
    expect(mocks.panel!.drillReviewEvents).toEqual([{ id: "event" }]);
  });

  it("treats drill sets that have not loaded as an empty list", async () => {
    mocks.drillSets = undefined;
    mount(<CoachingProgramRosterAnalyticsWithDrills />);
    await flush();
    expect(mocks.calendar).toHaveBeenCalledWith([]);
    expect(mocks.stats).toHaveBeenLastCalledWith([], []);
  });

  it("has no member status without any recorded rounds", async () => {
    mount(<CoachingProgramRosterAnalyticsWithDrills />);
    await flush();
    expect(mocks.panel!.memberDrillPracticeStatus).toEqual({});
  });

  it("joins each roster member's drill completion with their practice round", async () => {
    mocks.drillSets = [{ id: "set-1" }];
    mocks.flows = [
      { contributorId: "ann", roundId: "r1", extra: "dropped" },
      { contributorId: "bo", roundId: "r2" },
      { contributorId: "cy", roundId: "r3" },
    ];
    mocks.stats.mockReturnValue({ ann: { completed: 2, total: 5 }, bo: { completed: 0, total: 3 } });
    mocks.practiceRounds.mockReturnValue([
      { contributorId: "ann", feedback: { score: 4 } },
      { contributorId: "bo" },
    ]);
    mount(<CoachingProgramRosterAnalyticsWithDrills />);
    await flush();

    expect(mocks.stats).toHaveBeenLastCalledWith(
      [
        { contributorId: "ann", roundId: "r1" },
        { contributorId: "bo", roundId: "r2" },
        { contributorId: "cy", roundId: "r3" },
      ],
      [{ id: "set-1" }],
    );
    expect(mocks.practiceRounds).toHaveBeenLastCalledWith(["ann", "bo", "cy"]);
    expect(mocks.panel!.memberDrillPracticeStatus).toEqual({
      ann: { completedDrills: 2, totalDrills: 5, practiceRoundRecorded: true, practiceRoundHasFeedback: true },
      bo: { completedDrills: 0, totalDrills: 3, practiceRoundRecorded: true, practiceRoundHasFeedback: false },
      cy: { completedDrills: 0, totalDrills: 0, practiceRoundRecorded: false, practiceRoundHasFeedback: false },
    });
  });
});

describe("coaching programs page", () => {
  it("is the Coaching page opened on its programs tab", () => {
    mount(<CoachingProgramsPage />);
    expect(document.querySelector("[data-testid=coaching-page]")!.getAttribute("data-section")).toBe("programs");
  });
});
