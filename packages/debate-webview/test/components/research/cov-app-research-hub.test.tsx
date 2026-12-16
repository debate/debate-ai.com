/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  session: { user: null as null | { name?: string } },
  search: new URLSearchParams(),
  sampleChange: null as null | (() => void),
  sprintProps: null as null | { onShowTopic?: (topic: string) => void },
  favorites: [] as string[],
  toggled: [] as string[],
  recorded: [] as string[],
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
vi.mock("../../../src/lib/hooks/useFavoriteTools", () => ({
  useFavoriteTools: () => ({
    loaded: true,
    isFavorite: (href: string) => mocks.favorites.includes(href),
    toggleFavorite: (href: string) => mocks.toggled.push(href),
  }),
}));
vi.mock("../../../src/lib/hooks/useRecentTools", async (importOriginal) => {
  const { useEffect } = await import("react");
  return {
    ...(await importOriginal<typeof import("../../../src/lib/hooks/useRecentTools")>()),
    useRecordToolVisit: (href: string | undefined) => {
      useEffect(() => {
        if (href) mocks.recorded.push(href);
      }, [href]);
    },
  };
});
vi.mock("../../../src/components/hubs/SampleDataBar", () => ({
  SampleDataBar: ({ onChange }: { onChange: () => void }) => {
    mocks.sampleChange = onChange;
    return <div data-testid="sample-bar" />;
  },
}));
vi.mock("../../../src/components/research/PrepPanels", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/components/research/PrepPanels")>()),
  PrepSectionPanels: ({ section }: { section: string }) => <div data-stub={`Prep:${section}`} />,
}));
vi.mock("../../../src/components/research/CoachPanels", () => ({
  CoachingSectionPanels: ({ section }: { section: string }) => <div data-stub={`Coach:${section}`} />,
}));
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
vi.mock("../../../src/components/research/FavoriteReferencesPanel", async () =>
  (await import("../../helpers/cov-app-panel-stubs")).stubModule(["FavoriteReferencesPanel"]),
);
vi.mock("@debate-ai/research-evidence", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/research-evidence")>()),
  ...(await import("../../helpers/cov-app-panel-stubs")).stubModule([
    "CardScoringPanel",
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

import { RESEARCH_WORKSPACE_SECTIONS, ResearchHub } from "../../../src/components/research/ResearchHub";
import { RESEARCH_SECTIONS } from "../../../src/components/research/ResearchPanels";
import { PREP_SECTIONS } from "../../../src/components/research/PrepPanels";
import { allByText, change, click, cleanup, installDomShims, mount } from "../../helpers/dom";

const stubs = () => [...document.querySelectorAll("[data-stub]")].map((el) => el.getAttribute("data-stub"));
const tab = (label: string) => allByText(label, "[role=tab]")[0];
const identityInputs = () => [...document.querySelectorAll<HTMLInputElement>("section[aria-label='Workspace identity'] input")];

beforeAll(() => installDomShims());
beforeEach(() => {
  localStorage.clear();
  window.history.replaceState({}, "", "/research");
  mocks.session = { user: null };
  mocks.search = new URLSearchParams();
  mocks.favorites = [];
  mocks.toggled = [];
  mocks.recorded = [];
});
afterEach(() => cleanup());

describe("ResearchHub", () => {
  it("opens on the first tab with its panels and the sample bar", () => {
    mount(<ResearchHub />);
    expect(stubs()).toEqual([
      "PrepRoomWithIdentity",
      "TopicSprintPanel",
      "SprintNotesWithIdentity",
      "BrainstormBoardWithIdentity",
    ]);
    expect(document.querySelector("[data-testid=sample-bar]")).toBeTruthy();
    expect(document.querySelectorAll("[role=tab]")).toHaveLength(RESEARCH_WORKSPACE_SECTIONS.length);
  });

  it("lists the team & research, round-prep, and coaching tabs in SiteFooter-style category columns", () => {
    mount(<ResearchHub />);
    const tablist = document.querySelector('[role="tablist"]')!;
    expect(tablist.className).toContain("grid");
    expect(tablist.className).toContain("lg:grid-flow-col");
    const groups = [...document.querySelectorAll("[data-tab-group]")].map((el) => el.getAttribute("data-tab-group"));
    expect(groups).toEqual([
      "Team & Research",
      "Round Prep",
      "Coaching",
      "Progress & Rewards",
    ]);
    for (const name of groups) {
      const column = document.querySelector(`[data-tab-group="${name}"]`)!;
      expect(column.querySelector("h2")?.textContent).toBe(name);
      expect(column.querySelector("h2")?.className).toContain("uppercase");
      expect(column.querySelector("ul")).toBeTruthy();
    }
    const teamResearchGroup = document.querySelector('[data-tab-group="Team & Research"]')!;
    expect([...teamResearchGroup.querySelectorAll("[role=tab]")].map((t) => t.textContent)).toEqual([
      "Sprint",
      "Routing",
      "Quests",
      "Research Coverage",
      "Review",
      "Scoring",
      "References",
    ]);
    const prepGroup = document.querySelector('[data-tab-group="Round Prep"]')!;
    expect([...prepGroup.querySelectorAll("[role=tab]")].map((t) => t.textContent)).toEqual(PREP_SECTIONS.map((s) => s.label));
    const coachingGroup = document.querySelector('[data-tab-group="Coaching"]')!;
    expect([...coachingGroup.querySelectorAll("[role=tab]")].map((t) => t.textContent)).toEqual([
      "Coach Workspace",
      "AI Coach Mode",
      "Coaching Programs",
      "Team Calendar",
      "Coach Materials",
      "Prediction Markets",
      "Laptop-less Debating",
      "Debate Institute",
    ]);
    const rewardsGroup = document.querySelector('[data-tab-group="Progress & Rewards"]')!;
    expect([...rewardsGroup.querySelectorAll("[role=tab]")].map((t) => t.textContent)).toEqual([
      "Progress",
      "Research Progress",
      "Rewards",
      "Leaderboard",
      "Debater Level",
    ]);
  });

  it("opens a round-prep tab from the URL and hides the research sample bar there", () => {
    window.history.replaceState({}, "", "/research?section=briefings");
    mocks.search = new URLSearchParams({ section: "briefings" });
    mount(<ResearchHub />);
    expect(stubs()).toEqual(["Prep:briefings"]);
    expect(document.querySelector("[data-testid=sample-bar]")).toBeNull();
  });

  it("switches to a round-prep tab and remembers it", () => {
    mount(<ResearchHub />);
    click(tab("Judge Profiles"));
    expect(stubs()).toEqual(["Prep:judges"]);
    expect(localStorage.getItem("researchHubSection")).toBe("judges");
    expect(window.location.search).toBe("?section=judges");
  });

  it("opens on the section named by the page, then follows ?section= in the URL", () => {
    const view = mount(<ResearchHub initialSection="scoring" />);
    expect(stubs()).toEqual(["CardScoringPanel"]);
    mocks.search = new URLSearchParams({ section: "level" });
    view.rerender(<ResearchHub initialSection="scoring" />);
    expect(stubs()).toEqual(["DebaterLevelPanel"]);
  });

  it("stars a tab that is a /tools catalog tool from its intro card", () => {
    mocks.search = new URLSearchParams({ section: "programs" });
    mount(<ResearchHub />);
    const star = document.querySelector<HTMLButtonElement>('button[aria-label="Add Coaching Programs to favorites"]');
    expect(star).toBeTruthy();
    expect(star!.getAttribute("aria-pressed")).toBe("false");
    click(star!);
    expect(mocks.toggled).toEqual(["/research?section=programs"]);
  });

  it("shows the star as pressed when the section tool is already a favorite", () => {
    mocks.favorites = ["/research?section=level"];
    mocks.search = new URLSearchParams({ section: "level" });
    mount(<ResearchHub />);
    const star = document.querySelector<HTMLButtonElement>('button[aria-label="Remove Debater Level from favorites"]');
    expect(star?.getAttribute("aria-pressed")).toBe("true");
  });

  it("follows the active tab: the star names the new tab's tool, and other tabs get none", () => {
    mocks.search = new URLSearchParams({ section: "calendar" });
    mount(<ResearchHub />);
    expect(document.querySelector('button[aria-label="Add Team Calendar to favorites"]')).toBeTruthy();
    click(tab("Coach Materials"));
    expect(document.querySelector('button[aria-label="Add Team Calendar to favorites"]')).toBeNull();
    expect(document.querySelector('button[aria-label="Add Coach Materials to favorites"]')).toBeTruthy();
    click(tab("Judge Profiles"));
    expect(document.querySelector('button[aria-label$="to favorites"]')).toBeNull();
  });

  it("records a section tool under Recent when its tab opens from the URL", () => {
    mocks.search = new URLSearchParams({ section: "programs" });
    mount(<ResearchHub />);
    expect(mocks.recorded).toEqual(["/research?section=programs"]);
  });

  it("records each catalog tab opened from the tab strip, and nothing for other tabs", () => {
    mount(<ResearchHub />);
    expect(mocks.recorded).toEqual([]);
    click(tab("Team Calendar"));
    click(tab("Judge Profiles"));
    click(tab("Coach Materials"));
    expect(mocks.recorded).toEqual(["/research?section=calendar", "/research?section=materials"]);
  });

  it("records a reopened catalog tab again so it moves back to the front of Recent", () => {
    mocks.search = new URLSearchParams({ section: "level" });
    mount(<ResearchHub />);
    click(tab("Judge Profiles"));
    click(tab("Debater Level"));
    expect(mocks.recorded).toEqual(["/research?section=level", "/research?section=level"]);
  });

  it("puts no star on a tab that is not a catalog tool", () => {
    mount(<ResearchHub />);
    expect(document.querySelector('button[aria-label$="to favorites"]')).toBeNull();
  });

  it("has no Library or Evidence tab", () => {
    mount(<ResearchHub />);
    const labels = [...document.querySelectorAll("[role=tab]")].map((t) => t.textContent);
    expect(labels).not.toContain("Library");
    expect(labels).not.toContain("Evidence");
    const ids = RESEARCH_WORKSPACE_SECTIONS.map((s) => s.id) as string[];
    expect(ids).not.toContain("library");
    expect(ids).not.toContain("evidence");
  });

  it.each(["library", "evidence"])("opens the first tab and clears the stale '%s' id from the URL and storage", (id) => {
    mocks.search = new URLSearchParams({ section: id });
    window.history.replaceState({}, "", `/research?section=${id}`);
    localStorage.setItem("researchHubSection", id);
    mount(<ResearchHub />);
    expect(stubs()).toEqual([
      "PrepRoomWithIdentity",
      "TopicSprintPanel",
      "SprintNotesWithIdentity",
      "BrainstormBoardWithIdentity",
    ]);
    expect(localStorage.getItem("researchHubSection")).toBe("sprint");
    expect(window.location.search).toBe("?section=sprint");
  });

  it("sends a removed tab id in the URL to the first tab even when storage remembers another", () => {
    mocks.search = new URLSearchParams({ section: "library" });
    localStorage.setItem("researchHubSection", "routing");
    mount(<ResearchHub />);
    expect(stubs()).toEqual([
      "PrepRoomWithIdentity",
      "TopicSprintPanel",
      "SprintNotesWithIdentity",
      "BrainstormBoardWithIdentity",
    ]);
  });

  it("has no Prep Notes or Debater Stats tab", () => {
    mount(<ResearchHub />);
    const labels = [...document.querySelectorAll("[role=tab]")].map((t) => t.textContent);
    expect(labels).not.toContain("Prep Notes");
    expect(labels).not.toContain("Debater Stats");
    expect(RESEARCH_WORKSPACE_SECTIONS.map((s) => s.id)).not.toEqual(expect.arrayContaining(["notes"]));
    expect(RESEARCH_WORKSPACE_SECTIONS.map((s) => s.id)).not.toEqual(expect.arrayContaining(["stats"]));
  });

  it.each(["notes", "stats"])("falls back to the first tab for the removed '%s' id in the URL or storage", (id) => {
    mocks.search = new URLSearchParams({ section: id });
    const view = mount(<ResearchHub />);
    expect(stubs()).toEqual([
      "PrepRoomWithIdentity",
      "TopicSprintPanel",
      "SprintNotesWithIdentity",
      "BrainstormBoardWithIdentity",
    ]);
    view.unmount();
    mocks.search = new URLSearchParams();
    localStorage.setItem("researchHubSection", id);
    mount(<ResearchHub />);
    expect(stubs()).toEqual([
      "PrepRoomWithIdentity",
      "TopicSprintPanel",
      "SprintNotesWithIdentity",
      "BrainstormBoardWithIdentity",
    ]);
  });

  it("restores the last open tab from storage when the URL names none", () => {
    localStorage.setItem("researchHubSection", "routing");
    mount(<ResearchHub />);
    expect(stubs()).toEqual(["TaskInboxWithIdentity"]);
  });

  it("switching tabs swaps the panels and remembers the choice in storage and the URL", () => {
    mount(<ResearchHub />);
    click(tab("Sprint"));
    expect(stubs()).toEqual(["PrepRoomWithIdentity", "TopicSprintPanel", "SprintNotesWithIdentity", "BrainstormBoardWithIdentity"]);
    expect(localStorage.getItem("researchHubSection")).toBe("sprint");
    expect(window.location.search).toBe("?section=sprint");
    click(tab("Rewards"));
    expect(stubs()).toEqual(["ContributorAwardsPanel", "ContributionsFeedWithIdentity", "DailyBestCardWithIdentity", "RevisionIncentivesPanel"]);
  });

  it("mounts every research tab's panels in its own anchors", () => {
    mount(<ResearchHub />);
    for (const section of RESEARCH_SECTIONS) {
      click(tab(section.label));
      const anchors = [...document.querySelectorAll("[data-stub]")].map((el) => el.parentElement!.id);
      expect(anchors).toEqual(section.panels.map((p) => p.anchor));
    }
  });

  it("opens a coaching tab from the URL and hides the research sample bar there", () => {
    window.history.replaceState({}, "", "/research?section=ai-coach");
    mocks.search = new URLSearchParams({ section: "ai-coach" });
    mount(<ResearchHub />);
    expect(stubs()).toEqual(["Coach:ai-coach"]);
    expect(document.querySelector("[data-testid=sample-bar]")).toBeNull();
  });

  it("shows the References tab without the sample bar or contributor card", () => {
    mount(<ResearchHub />);
    click(tab("References"));
    expect(document.querySelector("#panel-favorite-references [data-stub]")).toBeTruthy();
    expect(document.querySelector("[data-testid=sample-bar]")).toBeNull();
    expect(document.querySelector('[aria-label="Workspace identity"]')).toBeNull();
  });

  it("describes the active tab in its intro", () => {
    mount(<ResearchHub />);
    expect(document.body.textContent).toContain(RESEARCH_WORKSPACE_SECTIONS[0].description);
    click(tab("Review"));
    expect(document.body.textContent).toContain(RESEARCH_SECTIONS.find((s) => s.id === "review")!.description);
  });

  it("passes the typed topic and the contributor id to the sprint panel", () => {
    mount(<ResearchHub initialSection="sprint" />);
    const [id, topic] = identityInputs();
    change(id, "ada");
    change(topic, "  Healthcare ");
    const props = JSON.parse(document.querySelector("[data-stub=TopicSprintPanel]")!.getAttribute("data-props")!);
    expect(props).toEqual({ topic: "Healthcare", authorId: "ada", linkedSessionId: null });
    expect(localStorage.getItem("researchHubContributorId")).toBe("ada");
  });

  it("passes ?sprintSession= to the sprint panel and lets it switch the topic", () => {
    mocks.search = new URLSearchParams({ section: "sprint", sprintSession: "session 7" });
    mount(<ResearchHub />);
    const props = () => JSON.parse(document.querySelector("[data-stub=TopicSprintPanel]")!.getAttribute("data-props")!);
    expect(props()).toMatchObject({ linkedSessionId: "session 7", topic: "Untagged" });
    act(() => mocks.sprintProps!.onShowTopic!("AI"));
    expect(props().topic).toBe("AI");
    expect(identityInputs()[1].value).toBe("AI");
  });

  it("defaults the topic to 'Untagged' and shows it as the placeholder", () => {
    mount(<ResearchHub />);
    expect(identityInputs()[1].placeholder).toBe("Untagged");
  });

  it("uses the first tagged case area as the default topic", () => {
    localStorage.setItem("evidenceLibraryEntries", JSON.stringify([{ argBlock: "z", caseArea: "Zed" }, { argBlock: "a", caseArea: "Alpha" }]));
    mount(<ResearchHub />);
    expect(identityInputs()[1].placeholder).toBe("Alpha");
  });

  it("prefills the contributor id from the signed-in account and says so", () => {
    mocks.session = { user: { name: "Ada Lovelace" } };
    mount(<ResearchHub />);
    expect(identityInputs()[0].value).toBe("Ada Lovelace");
    expect(document.body.textContent).toContain("Prefilled from your signed-in account");
  });

  it("restores a saved contributor id", () => {
    localStorage.setItem("researchHubContributorId", "grace");
    mount(<ResearchHub />);
    expect(identityInputs()[0].value).toBe("grace");
    expect(document.body.textContent).toContain("Every panel below attributes submissions");
  });

  it("remounts the panels after the sample data changes", () => {
    mount(<ResearchHub />);
    const before = document.querySelector("[data-stub]");
    act(() => mocks.sampleChange!());
    expect(document.querySelector("[data-stub]")).not.toBe(before);
    expect(stubs()).toEqual([
      "PrepRoomWithIdentity",
      "TopicSprintPanel",
      "SprintNotesWithIdentity",
      "BrainstormBoardWithIdentity",
    ]);
  });
});
