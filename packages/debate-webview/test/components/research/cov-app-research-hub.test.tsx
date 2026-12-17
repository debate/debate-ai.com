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
import { TEAMWORK_SIDEBAR_GROUPS, TEAMWORK_SIDEBAR_SECTIONS } from "../../../src/components/layout/app-sidebar/teamwork-sidebar-sections";
import { change, click, cleanup, installDomShims, mount, type Mounted } from "../../helpers/dom";

const stubs = () => [...document.querySelectorAll("[data-stub]")].map((el) => el.getAttribute("data-stub"));
const identityInputs = () => [...document.querySelectorAll<HTMLInputElement>("section[aria-label='Workspace identity'] input")];

/** Opens a Teamwork section the way the sidebar does: `?section=` + remount. */
function openSection(id: string, view?: Mounted) {
  mocks.search = new URLSearchParams({ section: id });
  window.history.replaceState({}, "", `/research?section=${id}`);
  if (view) view.rerender(<ResearchHub />);
  else mount(<ResearchHub />);
}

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
  it("opens on the first section with its panels and the sample bar", () => {
    mount(<ResearchHub />);
    expect(stubs()).toEqual([
      "PrepRoomWithIdentity",
      "TopicSprintPanel",
      "SprintNotesWithIdentity",
      "BrainstormBoardWithIdentity",
    ]);
    expect(document.querySelector("[data-testid=sample-bar]")).toBeTruthy();
    // In-page tab strip is gone; mobile sidebar list is the section nav here.
    expect(document.querySelectorAll("[role=tab]")).toHaveLength(0);
    expect(document.querySelector("[data-teamwork-sidebar]")).toBeTruthy();
  });

  it("lists Teamwork sections in the mobile sidebar nav (desktop uses AppSidebarShell)", () => {
    mount(<ResearchHub />);
    const groups = [...document.querySelectorAll("[data-teamwork-group]")].map((el) =>
      el.getAttribute("data-teamwork-group"),
    );
    expect(groups).toEqual([...TEAMWORK_SIDEBAR_GROUPS]);
    expect(
      [...document.querySelectorAll("[data-teamwork-section]")].map((el) => el.getAttribute("data-teamwork-section")),
    ).toEqual(TEAMWORK_SIDEBAR_SECTIONS.map((section) => section.id));
    expect(TEAMWORK_SIDEBAR_SECTIONS.map((section) => section.id)).toEqual(
      RESEARCH_WORKSPACE_SECTIONS.map((section) => section.id),
    );
  });

  it("opens a round-prep section from the URL and hides the research sample bar there", () => {
    window.history.replaceState({}, "", "/research?section=briefings");
    mocks.search = new URLSearchParams({ section: "briefings" });
    mount(<ResearchHub />);
    expect(stubs()).toEqual(["Prep:briefings"]);
    expect(document.querySelector("[data-testid=sample-bar]")).toBeNull();
  });

  it("follows a sidebar ?section= change and remembers it", () => {
    const view = mount(<ResearchHub />);
    openSection("judges", view);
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

  it("stars a section that is a /tools catalog tool from its intro card", () => {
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

  it("follows the active section: the star names the new section's tool, and other sections get none", () => {
    mocks.search = new URLSearchParams({ section: "calendar" });
    const view = mount(<ResearchHub />);
    expect(document.querySelector('button[aria-label="Add Team Calendar to favorites"]')).toBeTruthy();
    openSection("materials", view);
    expect(document.querySelector('button[aria-label="Add Team Calendar to favorites"]')).toBeNull();
    expect(document.querySelector('button[aria-label="Add Coach Materials to favorites"]')).toBeTruthy();
    openSection("judges", view);
    expect(document.querySelector('button[aria-label$="to favorites"]')).toBeNull();
  });

  it("records a section tool under Recent when its section opens from the URL", () => {
    mocks.search = new URLSearchParams({ section: "programs" });
    mount(<ResearchHub />);
    expect(mocks.recorded).toEqual(["/research?section=programs"]);
  });

  it("records each catalog section opened from ?section=, and nothing for other sections", () => {
    const view = mount(<ResearchHub />);
    expect(mocks.recorded).toEqual([]);
    openSection("calendar", view);
    openSection("judges", view);
    openSection("materials", view);
    expect(mocks.recorded).toEqual(["/research?section=calendar", "/research?section=materials"]);
  });

  it("records a reopened catalog section again so it moves back to the front of Recent", () => {
    mocks.search = new URLSearchParams({ section: "level" });
    const view = mount(<ResearchHub />);
    openSection("judges", view);
    openSection("level", view);
    expect(mocks.recorded).toEqual(["/research?section=level", "/research?section=level"]);
  });

  it("puts no star on a section that is not a catalog tool", () => {
    mount(<ResearchHub />);
    expect(document.querySelector('button[aria-label$="to favorites"]')).toBeNull();
  });

  it("has no Library or Evidence section", () => {
    mount(<ResearchHub />);
    const labels = TEAMWORK_SIDEBAR_SECTIONS.map((section) => section.label);
    expect(labels).not.toContain("Library");
    expect(labels).not.toContain("Evidence");
    const ids = RESEARCH_WORKSPACE_SECTIONS.map((s) => s.id) as string[];
    expect(ids).not.toContain("library");
    expect(ids).not.toContain("evidence");
  });

  it.each(["library", "evidence"])("opens the first section and clears the stale '%s' id from the URL and storage", (id) => {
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

  it("sends a removed section id in the URL to the first section even when storage remembers another", () => {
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

  it("has no Prep Notes or Debater Stats section", () => {
    mount(<ResearchHub />);
    const labels = TEAMWORK_SIDEBAR_SECTIONS.map((section) => section.label);
    expect(labels).not.toContain("Prep Notes");
    expect(labels).not.toContain("Debater Stats");
    expect(RESEARCH_WORKSPACE_SECTIONS.map((s) => s.id)).not.toEqual(expect.arrayContaining(["notes"]));
    expect(RESEARCH_WORKSPACE_SECTIONS.map((s) => s.id)).not.toEqual(expect.arrayContaining(["stats"]));
  });

  it.each(["notes", "stats"])("falls back to the first section for the removed '%s' id in the URL or storage", (id) => {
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

  it("restores the last open section from storage when the URL names none", () => {
    localStorage.setItem("researchHubSection", "routing");
    mount(<ResearchHub />);
    expect(stubs()).toEqual(["TaskInboxWithIdentity"]);
  });

  it("switching sections via ?section= swaps the panels and remembers the choice", () => {
    const view = mount(<ResearchHub />);
    openSection("sprint", view);
    expect(stubs()).toEqual(["PrepRoomWithIdentity", "TopicSprintPanel", "SprintNotesWithIdentity", "BrainstormBoardWithIdentity"]);
    expect(localStorage.getItem("researchHubSection")).toBe("sprint");
    expect(window.location.search).toBe("?section=sprint");
    openSection("rewards", view);
    expect(stubs()).toEqual(["ContributorAwardsPanel", "ContributionsFeedWithIdentity", "DailyBestCardWithIdentity", "RevisionIncentivesPanel"]);
    expect(localStorage.getItem("researchHubSection")).toBe("rewards");
  });

  it("mounts every research section's panels in its own anchors", () => {
    const view = mount(<ResearchHub />);
    for (const section of RESEARCH_SECTIONS) {
      openSection(section.id, view);
      const anchors = [...document.querySelectorAll("[data-stub]")].map((el) => el.parentElement!.id);
      expect(anchors).toEqual(section.panels.map((p) => p.anchor));
    }
  });

  it("opens a coaching section from the URL and hides the research sample bar there", () => {
    window.history.replaceState({}, "", "/research?section=ai-coach");
    mocks.search = new URLSearchParams({ section: "ai-coach" });
    mount(<ResearchHub />);
    expect(stubs()).toEqual(["Coach:ai-coach"]);
    expect(document.querySelector("[data-testid=sample-bar]")).toBeNull();
  });

  it("shows the References section without the sample bar or contributor card", () => {
    openSection("references");
    expect(document.querySelector("#panel-favorite-references [data-stub]")).toBeTruthy();
    expect(document.querySelector("[data-testid=sample-bar]")).toBeNull();
    expect(document.querySelector('[aria-label="Workspace identity"]')).toBeNull();
  });

  it("describes the active section in its intro", () => {
    const view = mount(<ResearchHub />);
    expect(document.body.textContent).toContain(RESEARCH_WORKSPACE_SECTIONS[0].description);
    openSection("review", view);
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
