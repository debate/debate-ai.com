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

const tabOf = (key: string): string | undefined => {
  const href = TOOL_RECORD_COLLECTIONS.find((collection) => collection.key === key)?.href;
  return href?.startsWith(PREFIX) ? href.slice(PREFIX.length) : undefined;
};

describe("synced tool collections on Teamwork tabs", () => {
  it("only name tabs the workspace has", () => {
    const linked = TOOL_RECORD_COLLECTIONS.filter((collection) => collection.href.startsWith(PREFIX));
    expect(linked.length).toBeGreaterThan(0);
    for (const collection of linked) {
      expect(TAB_IDS.has(collection.href.slice(PREFIX.length)), `${collection.key} → ${collection.href}`).toBe(true);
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
    for (const key of ["prepNotes", "flowEdits", "coachPersonaPreferences"]) {
      expect(TOOL_RECORD_COLLECTIONS.find((collection) => collection.key === key)?.href).toBe("/research");
    }
  });
});

describe("Debate Versus AI round links", () => {
  it("open the Coach Workspace stage and hub anchor that mount AiVersusRoundPanel", async () => {
    const { AI_VERSUS_ROUNDS_PAGE_HREF, AI_VERSUS_ROUNDS_PANEL_ANCHOR, buildAiVersusRoundOpenHref } = await import(
      "@debate-ai/practice-rounds/src/state/aiVersusRoundLinks"
    );
    const { COACH_SECTIONS, COACH_STAGE_PARAM } = await import("../../../src/components/coach/CoachHub");
    const url = new URL(buildAiVersusRoundOpenHref("r-1"), "https://debate-ai.com");
    expect(url.pathname + url.search).toContain(AI_VERSUS_ROUNDS_PAGE_HREF);

    const tab = url.searchParams.get("section");
    expect(TAB_IDS.has(tab ?? ""), `section=${tab}`).toBe(true);
    const stage = COACH_SECTIONS.find((section) => section.id === url.searchParams.get(COACH_STAGE_PARAM));
    expect(stage?.panels.map((panel) => panel.anchor)).toContain(AI_VERSUS_ROUNDS_PANEL_ANCHOR);
    expect(url.hash).toBe(`#${AI_VERSUS_ROUNDS_PANEL_ANCHOR}`);
  });
});
