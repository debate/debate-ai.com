/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  session: { user: null as null | { id?: string; name?: string; email?: string } },
  sampleChange: null as null | (() => void),
  search: new URLSearchParams(),
  sprintProps: null as null | { onShowTopic?: (topic: string) => void },
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => mocks.search }));
vi.mock("../../../src/lib/hooks/useSession", () => ({ useSession: () => mocks.session }));
vi.mock("../../../src/components/hubs/SampleDataBar", () => ({
  SampleDataBar: ({ workspace, onChange }: { workspace: string; onChange: () => void }) => {
    mocks.sampleChange = onChange;
    return <div data-testid="sample-bar">{workspace}</div>;
  },
}));
vi.mock("../../../src/components/research/FavoriteReferencesPanel", async () =>
  (await import("../../helpers/cov-app-panel-stubs")).stubModule(["FavoriteReferencesPanel"]),
);
vi.mock("../../../src/components/research/identity/TaskInboxWithIdentity", async () =>
  (await import("../../helpers/cov-app-panel-stubs")).stubModule(["TaskInboxWithIdentity"]),
);
vi.mock("../../../src/components/research/identity/ContributionLeaderboardWithIdentity", async () =>
  (await import("../../helpers/cov-app-panel-stubs")).stubModule(["ContributionLeaderboardWithIdentity"]),
);
vi.mock("../../../src/components/research/identity/ContributionsFeedWithIdentity", async () =>
  (await import("../../helpers/cov-app-panel-stubs")).stubModule(["ContributionsFeedWithIdentity"]),
);
vi.mock("../../../src/components/research/identity/ProgressUnlocksWithIdentity", async () =>
  (await import("../../helpers/cov-app-panel-stubs")).stubModule(["ProgressUnlocksWithIdentity"]),
);
vi.mock("../../../src/components/research/identity/ResearchProgressWithIdentity", async () =>
  (await import("../../helpers/cov-app-panel-stubs")).stubModule(["ResearchProgressWithIdentity"]),
);
vi.mock("../../../src/components/research/identity/DailyQuestsWithIdentity", async () =>
  (await import("../../helpers/cov-app-panel-stubs")).stubModule(["DailyQuestsWithIdentity"]),
);
vi.mock("../../../src/components/research/identity/ReviewQueueWithIdentity", async () =>
  (await import("../../helpers/cov-app-panel-stubs")).stubModule(["ReviewQueueWithIdentity"]),
);
vi.mock("../../../src/components/research/identity/SprintNotesWithIdentity", async () =>
  (await import("../../helpers/cov-app-panel-stubs")).stubModule(["SprintNotesWithIdentity"]),
);
vi.mock("../../../src/components/research/identity/BrainstormBoardWithIdentity", async () =>
  (await import("../../helpers/cov-app-panel-stubs")).stubModule(["BrainstormBoardWithIdentity"]),
);
vi.mock("../../../src/components/research/identity/GroupChallengesWithIdentity", async () =>
  (await import("../../helpers/cov-app-panel-stubs")).stubModule(["GroupChallengesWithIdentity"]),
);
vi.mock("../../../src/components/research/identity/PrepRoomWithIdentity", async () =>
  (await import("../../helpers/cov-app-panel-stubs")).stubModule(["PrepRoomWithIdentity"]),
);
vi.mock("../../../src/components/research/identity/DailyBestCardWithIdentity", async () =>
  (await import("../../helpers/cov-app-panel-stubs")).stubModule(["DailyBestCardWithIdentity"]),
);
vi.mock("@debate-ai/research-evidence", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/research-evidence")>()),
  ...(await import("../../helpers/cov-app-panel-stubs")).stubModule([
    "ArgumentLibraryPanel",
    "CardScoringPanel",
    "EvidenceLibraryPanel",
    "RevisionIncentivesPanel",
    "TopicCoverageDashboardPanel",
  ]),
}));
vi.mock("@debate-ai/community", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/community")>()),
  ...(await import("../../helpers/cov-app-panel-stubs")).stubModule(["ContributorAwardsPanel", "DebaterLevelPanel", "QuestStreaksPanel"]),
}));
vi.mock("@debate-ai/team-collaboration", async (importOriginal) => {
  const { stubPanel } = await import("../../helpers/cov-app-panel-stubs");
  const Stub = stubPanel("TopicSprintPanel");
  return {
    ...(await importOriginal<typeof import("@debate-ai/team-collaboration")>()),
    TopicSprintPanel: (props: Record<string, unknown>) => {
      mocks.sprintProps = props;
      return Stub(props);
    },
  };
});

import {
  RESEARCH_SECTIONS,
  ResearchIdentityCard,
  ResearchSampleBar,
  ResearchSectionPanels,
  isResearchSectionId,
  useResearchWorkspace,
  type ResearchWorkspaceState,
} from "../../../src/components/research/ResearchPanels";
import { cleanup, change, installDomShims, mount } from "../../helpers/dom";
import { flush as flushHook, renderHook } from "../../helpers/render-hook";

const EXPECTED_PANELS: Record<string, string[]> = {
  coverage: ["TopicCoverageDashboardPanel"],
  library: ["ArgumentLibraryPanel", "FavoriteReferencesPanel"],
  evidence: ["EvidenceLibraryPanel"],
  sprint: ["PrepRoomWithIdentity", "TopicSprintPanel", "SprintNotesWithIdentity", "BrainstormBoardWithIdentity"],
  routing: ["TaskInboxWithIdentity"],
  progress: ["ProgressUnlocksWithIdentity"],
  "research-progress": ["ResearchProgressWithIdentity"],
  quests: ["DailyQuestsWithIdentity", "QuestStreaksPanel", "GroupChallengesWithIdentity"],
  rewards: ["ContributorAwardsPanel", "ContributionsFeedWithIdentity", "DailyBestCardWithIdentity", "RevisionIncentivesPanel"],
  leaderboard: ["ContributionLeaderboardWithIdentity"],
  review: ["ReviewQueueWithIdentity"],
  scoring: ["CardScoringPanel"],
  level: ["DebaterLevelPanel"],
};

const state = (over: Partial<ResearchWorkspaceState> = {}): ResearchWorkspaceState => ({
  contributorId: "me",
  hasSetContributorId: false,
  updateContributorId: vi.fn(),
  topic: "",
  setTopic: vi.fn(),
  activeTopic: "Untagged",
  sampleVersion: 0,
  handleSampleChange: vi.fn(),
  ...over,
});

beforeAll(() => installDomShims());
beforeEach(() => {
  localStorage.clear();
  mocks.session = { user: null };
  mocks.search = new URLSearchParams();
  mocks.sprintProps = null;
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

describe("isResearchSectionId", () => {
  it("accepts every tab id and rejects anything else", () => {
    for (const section of RESEARCH_SECTIONS) expect(isResearchSectionId(section.id)).toBe(true);
    expect(isResearchSectionId("prep-room")).toBe(false);
    expect(isResearchSectionId("")).toBe(false);
  });

  it("covers exactly the sections this test knows the panels of", () => {
    expect(RESEARCH_SECTIONS.map((s) => s.id).sort()).toEqual(Object.keys(EXPECTED_PANELS).sort());
  });

  it("groups every tab and gives each panel an anchor", () => {
    for (const section of RESEARCH_SECTIONS) {
      expect(section.group).toBeTruthy();
      expect(section.panels.length).toBeGreaterThan(0);
      for (const item of section.panels) expect(item.anchor).toBeTruthy();
    }
  });
});

describe("ResearchSectionPanels", () => {
  it.each(Object.entries(EXPECTED_PANELS))("mounts the %s tab's panels, each in its anchor", (section, panels) => {
    mount(<ResearchSectionPanels section={section as never} state={state()} />);
    const mounted = [...document.querySelectorAll("[data-stub]")].map((el) => el.getAttribute("data-stub"));
    expect(mounted).toEqual(panels);
    const sectionDef = RESEARCH_SECTIONS.find((s) => s.id === section)!;
    const anchors = [...document.querySelectorAll("[data-stub]")].map((el) => el.parentElement!.id);
    expect(anchors).toEqual(sectionDef.panels.map((p) => p.anchor));
  });

  it("gives the sprint panel the active topic and the contributor id", () => {
    mount(<ResearchSectionPanels section="sprint" state={state({ activeTopic: "Healthcare", contributorId: "ada" })} />);
    const props = JSON.parse(document.querySelector("[data-stub=TopicSprintPanel]")!.getAttribute("data-props")!);
    expect(props).toEqual({ topic: "Healthcare", authorId: "ada", linkedSessionId: null });
  });

  it("passes ?sprintSession= to the sprint panel and lets it switch the workspace topic", () => {
    mocks.search = new URLSearchParams({ section: "sprint", sprintSession: "session 7" });
    const s = state({ activeTopic: "Healthcare" });
    mount(<ResearchSectionPanels section="sprint" state={s} />);
    const props = JSON.parse(document.querySelector("[data-stub=TopicSprintPanel]")!.getAttribute("data-props")!);
    expect(props).toEqual({ topic: "Healthcare", authorId: "me", linkedSessionId: "session 7" });
    mocks.sprintProps!.onShowTopic!("AI");
    expect(s.setTopic).toHaveBeenCalledWith("AI");
  });

  it("leaves the other tabs alone when a ?sprintSession= is in the URL", () => {
    mocks.search = new URLSearchParams({ sprintSession: "session 7" });
    mount(<ResearchSectionPanels section="evidence" state={state()} />);
    expect(document.querySelector("[data-stub=TopicSprintPanel]")).toBeNull();
    expect(mocks.sprintProps).toBeNull();
  });
});

describe("ResearchSampleBar and ResearchIdentityCard", () => {
  it("hands the workspace's change handler to the research sample bar", () => {
    const s = state();
    mount(<ResearchSampleBar state={s} />);
    expect(document.querySelector("[data-testid=sample-bar]")!.textContent).toBe("research");
    mocks.sampleChange!();
    expect(s.handleSampleChange).toHaveBeenCalledTimes(1);
  });

  it("edits the contributor id and topic, hinting by whether the id was chosen", () => {
    const s = state({ activeTopic: "Healthcare" });
    const view = mount(<ResearchIdentityCard state={s} />);
    const [id, topic] = [...document.querySelectorAll<HTMLInputElement>("input")];
    expect(id.value).toBe("me");
    expect(topic.placeholder).toBe("Healthcare");
    expect(document.body.textContent).toContain("Prefilled from your signed-in account");
    change(id, "ada");
    expect(s.updateContributorId).toHaveBeenCalledWith("ada");
    change(topic, "Space");
    expect(s.setTopic).toHaveBeenCalledWith("Space");
    view.rerender(<ResearchIdentityCard state={state({ hasSetContributorId: true })} />);
    expect(document.body.textContent).toContain("Every panel below attributes submissions");
  });
});

describe("useResearchWorkspace", () => {
  const entry = (argBlock: string, caseArea: string) => ({ argBlock, caseArea });

  it("starts with the placeholder id and an 'Untagged' topic", async () => {
    const { result } = await renderHook(() => useResearchWorkspace());
    expect(result.current.contributorId).toBe("me");
    expect(result.current.hasSetContributorId).toBe(false);
    expect(result.current.activeTopic).toBe("Untagged");
    expect(result.current.sampleVersion).toBe(0);
  });

  it("restores a saved contributor id", async () => {
    localStorage.setItem("researchHubContributorId", "grace");
    const { result } = await renderHook(() => useResearchWorkspace());
    expect(result.current.contributorId).toBe("grace");
    expect(result.current.hasSetContributorId).toBe(true);
  });

  // Known bug: on mount both effects run against the same `hasSetContributorId`
  // (false), so the session prefill lands after, and replaces, the saved id.
  // `it.fails` flips to a failure once the prefill effect respects the saved id.
  it.fails("keeps a saved contributor id over the signed-in name", async () => {
    localStorage.setItem("researchHubContributorId", "grace");
    mocks.session = { user: { name: "Someone Else" } };
    const { result } = await renderHook(() => useResearchWorkspace());
    expect(result.current.contributorId).toBe("grace");
  });

  it("prefills from the signed-in account when nothing was saved", async () => {
    mocks.session = { user: { name: "Ada Lovelace" } };
    const { result } = await renderHook(() => useResearchWorkspace());
    expect(result.current.contributorId).toBe("Ada Lovelace");
    expect(result.current.hasSetContributorId).toBe(false);
  });

  it("falls back to the email's local part, then the account id", async () => {
    mocks.session = { user: { email: "ada@example.com" } };
    const first = await renderHook(() => useResearchWorkspace());
    expect(first.result.current.contributorId).toBe("ada");
    mocks.session = { user: { id: "u-9" } };
    const second = await renderHook(() => useResearchWorkspace());
    expect(second.result.current.contributorId).toBe("u-9");
  });

  it("saves a typed id, and a later session never overwrites it", async () => {
    const { result, rerender } = await renderHook(() => useResearchWorkspace());
    await flushHook(() => result.current.updateContributorId("typed"));
    expect(localStorage.getItem("researchHubContributorId")).toBe("typed");
    mocks.session = { user: { name: "Session Name" } };
    await rerender(undefined);
    expect(result.current.contributorId).toBe("typed");
    expect(result.current.hasSetContributorId).toBe(true);
  });

  it("uses the typed topic, trimmed, ahead of the evidence library's first case area", async () => {
    localStorage.setItem("evidenceLibraryEntries", JSON.stringify([entry("b-arg", "Zebra"), entry("a-arg", "Alpha")]));
    const { result } = await renderHook(() => useResearchWorkspace());
    expect(result.current.activeTopic).toBe("Alpha");
    await flushHook(() => result.current.setTopic("  Custom  "));
    expect(result.current.activeTopic).toBe("Custom");
    await flushHook(() => result.current.setTopic("   "));
    expect(result.current.activeTopic).toBe("Alpha");
  });

  it("bumps the sample version so panels remount after a load or clear", async () => {
    const { result } = await renderHook(() => useResearchWorkspace());
    await flushHook(() => result.current.handleSampleChange());
    await flushHook(() => result.current.handleSampleChange());
    expect(result.current.sampleVersion).toBe(2);
  });
});
