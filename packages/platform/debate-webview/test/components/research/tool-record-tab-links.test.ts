/**
 * @fileoverview Pins that every synced tool collection whose tool lives on a
 * Teamwork (`/research`) tab links to that tab, and that the tab exists.
 *
 * The catalog's `href` is where Settings → Saved data → Tool data, each
 * Manage row without a page of its own, and Ctrl/Cmd-K's **Tool data** group
 * send someone. A bare `/research` opened whichever tab the hub fell back to,
 * so a judge profile could land on Topic Coverage. A renamed or removed tab
 * id would quietly do the same, which this test catches.
 */

import { describe, expect, it } from "vite-plus/test";
import { TOOL_RECORD_COLLECTIONS } from "@debate-ai/research-evidence/src/account-sync/toolRecordCollections";
import { RESEARCH_WORKSPACE_SECTIONS } from "../../../src/components/research/ResearchHub";

const TAB_IDS = new Set(RESEARCH_WORKSPACE_SECTIONS.map((section) => section.id as string));
const PREFIX = "/research?section=";

/** The `?section=` tab an href names (a Coach Workspace link also carries `&stage=`). */
const sectionOf = (href: string): string | null => new URL(href, "https://debate-ai.com").searchParams.get("section");

const tabOf = (key: string): string | undefined => {
  const href = TOOL_RECORD_COLLECTIONS.find((collection) => collection.key === key)?.href;
  return href?.startsWith(PREFIX) ? (sectionOf(href) ?? undefined) : undefined;
};

describe("synced tool collections on Teamwork tabs", () => {
  it("only name tabs the workspace has", () => {
    const linked = TOOL_RECORD_COLLECTIONS.filter((collection) => collection.href.startsWith(PREFIX));
    expect(linked.length).toBeGreaterThan(0);
    for (const collection of linked) {
      expect(TAB_IDS.has(sectionOf(collection.href) ?? ""), `${collection.key} → ${collection.href}`).toBe(true);
    }
  });

  it.each([
    ["debaterLevel", "level"],
    ["preRoundBriefings", "briefings"],
    ["opponentTeamProfiles", "opponents"],
    ["opponentRoundRecords", "opponents"],
    ["judgeProfiles", "judges"],
    ["judgeRoundRecords", "judges"],
    ["coachingSessions", "ai-coach"],
    ["coachingPrograms", "programs"],
    ["teamCalendarItems", "calendar"],
    ["cardScores", "scoring"],
    ["cardScoreHistory", "scoring"],
    ["aiCardAssessments", "scoring"],
    ["peerReviews", "review"],
    ["contributions", "rewards"],
    ["topicCoverageSnapshots", "coverage"],
    ["prepRoomChecklist", "sprint"],
    ["sprintNotes", "sprint"],
    ["brainstormIdeas", "sprint"],
    ["routedTaskQueues", "routing"],
    ["coachConversation", "materials"],
    ["coachingSessionHistory", "ai-coach"],
    ["sprintWhiteboardNotes", "sprint"],
    ["pendingTaskVerifications", "routing"],
    ["docsFavoriteReferences", "references"],
  ])("%s opens the %s tab", (key, tab) => {
    expect(tabOf(key)).toBe(tab);
  });

  it("leaves a collection whose panel has no tab of its own on the hub", () => {
    expect(TOOL_RECORD_COLLECTIONS.find((collection) => collection.key === "coachPersonaPreferences")?.href).toBe("/research");
  });

  it.each([
    ["prepNotes", "prep", "Prep Notes"],
    ["flowEdits", "flow", "Flow Edit Log"],
  ])("%s opens the Coach Workspace's %s stage, which mounts %s", async (key, stage, label) => {
    const { COACH_SECTIONS, COACH_STAGE_PARAM } = await import("../../../src/components/coach/CoachHub");
    const { panelAnchor } = await import("../../../src/components/hubs/hub-sections");
    const href = TOOL_RECORD_COLLECTIONS.find((collection) => collection.key === key)?.href ?? "";
    const url = new URL(href, "https://debate-ai.com");
    expect(url.pathname).toBe("/research");
    expect(url.searchParams.get("section")).toBe("workspace");
    expect(url.searchParams.get(COACH_STAGE_PARAM)).toBe(stage);
    const section = COACH_SECTIONS.find((entry) => entry.id === stage);
    expect(section?.panels.map((entry) => entry.anchor)).toContain(panelAnchor(label));
  });
});

describe("Prep note links", () => {
  it("open the Coach Workspace stage and hub anchor that mount PrepNotesPanel", async () => {
    const { PREP_NOTES_PAGE_HREF, PREP_NOTES_PANEL_ANCHOR, buildPrepNoteOpenHref } = await import(
      "@debate-ai/team-collaboration/src/state/prepNoteLinks"
    );
    const { COACH_SECTIONS, COACH_STAGE_PARAM } = await import("../../../src/components/coach/CoachHub");
    const url = new URL(buildPrepNoteOpenHref("n-1"), "https://debate-ai.com");
    expect(url.pathname + url.search).toContain(PREP_NOTES_PAGE_HREF);
    expect(TOOL_RECORD_COLLECTIONS.find((collection) => collection.key === "prepNotes")?.href).toBe(PREP_NOTES_PAGE_HREF);

    const tab = url.searchParams.get("section");
    expect(TAB_IDS.has(tab ?? ""), `section=${tab}`).toBe(true);
    const stage = COACH_SECTIONS.find((section) => section.id === url.searchParams.get(COACH_STAGE_PARAM));
    expect(stage?.panels.map((panel) => panel.anchor)).toContain(PREP_NOTES_PANEL_ANCHOR);
    expect(url.hash).toBe(`#${PREP_NOTES_PANEL_ANCHOR}`);
  });
});

describe("Flow edit links", () => {
  it("open the Coach Workspace stage and hub anchor that mount FlowEditLogPanel", async () => {
    const { FLOW_EDITS_PAGE_HREF, FLOW_EDIT_LOG_PANEL_ANCHOR, buildFlowEditOpenHref } = await import(
      "@debate-ai/round/src/state/flowEditLinks"
    );
    const { COACH_SECTIONS, COACH_STAGE_PARAM } = await import("../../../src/components/coach/CoachHub");
    const url = new URL(buildFlowEditOpenHref("edit-1"), "https://debate-ai.com");
    expect(url.pathname + url.search).toContain(FLOW_EDITS_PAGE_HREF);
    expect(TOOL_RECORD_COLLECTIONS.find((collection) => collection.key === "flowEdits")?.href).toBe(FLOW_EDITS_PAGE_HREF);

    const tab = url.searchParams.get("section");
    expect(TAB_IDS.has(tab ?? ""), `section=${tab}`).toBe(true);
    const stage = COACH_SECTIONS.find((section) => section.id === url.searchParams.get(COACH_STAGE_PARAM));
    expect(stage?.panels.map((panel) => panel.anchor)).toContain(FLOW_EDIT_LOG_PANEL_ANCHOR);
    expect(url.hash).toBe(`#${FLOW_EDIT_LOG_PANEL_ANCHOR}`);
  });
});

describe("Debate Versus AI round links", () => {
  it("open the Practice sidebar's Practice section and hub anchor that mount AiVersusRoundPanel", async () => {
    const { AI_VERSUS_ROUNDS_PAGE_HREF, AI_VERSUS_ROUNDS_PANEL_ANCHOR, buildAiVersusRoundOpenHref } = await import(
      "@debate-ai/practice-rounds/src/state/aiVersusRoundLinks"
    );
    const { PRACTICE_SECTIONS } = await import("../../../src/components/practice/practice-sections");
    const { PRACTICE_DEBATES_HREF } = await import("../../../src/components/practice/practice-debates-sections");
    const url = new URL(buildAiVersusRoundOpenHref("r-1"), "https://debate-ai.com");
    expect(url.pathname).toBe(PRACTICE_DEBATES_HREF);
    expect(url.pathname + url.search).toContain(AI_VERSUS_ROUNDS_PAGE_HREF);

    const tab = url.searchParams.get("section");
    expect(tab).toBe("practice");
    const practice = PRACTICE_SECTIONS.find((section) => section.id === tab);
    expect(practice?.panels.map((panel) => panel.anchor)).toContain(AI_VERSUS_ROUNDS_PANEL_ANCHOR);
    expect(url.hash).toBe(`#${AI_VERSUS_ROUNDS_PANEL_ANCHOR}`);
  });
});
