/**
 * @fileoverview Debate Card-Cutting Standard prompt: loaded at assignment
 * start, five-step workflow, task brief, and no personal Master-file path.
 */
import { describe, expect, it } from "vite-plus/test";
import {
  CARD_CUTTING_WORKFLOW_STEPS,
  DEFAULT_CARD_CUTTING_MASTER_FILE_PATH,
  buildCardCuttingAssignmentBrief,
  buildCardCuttingSystemPrompt,
  debateCardCuttingStandardPrompt,
  loadCardCuttingStandard,
} from "../src/prompts/debate-card-cutting-standard";

describe("debate card-cutting standard prompt", () => {
  it("exports a substantial operating prompt", () => {
    expect(typeof debateCardCuttingStandardPrompt).toBe("string");
    expect(debateCardCuttingStandardPrompt.trim().length).toBeGreaterThan(5_000);
    expect(loadCardCuttingStandard()).toBe(debateCardCuttingStandardPrompt);
  });

  it("adapts Codex/Browser language to speech-writer + qwksearch", () => {
    expect(debateCardCuttingStandardPrompt).toMatch(/qwksearch/i);
    expect(debateCardCuttingStandardPrompt).toMatch(/full.?text/i);
    expect(debateCardCuttingStandardPrompt).toMatch(/speech-writer/i);
    expect(debateCardCuttingStandardPrompt).not.toMatch(/\bCodex\b/);
    expect(debateCardCuttingStandardPrompt).not.toMatch(/in-app Browser/);
  });

  it("maps Master file to caller masterFilePath instead of a personal Mac path", () => {
    expect(debateCardCuttingStandardPrompt).toMatch(/masterFilePath/);
    expect(debateCardCuttingStandardPrompt).not.toMatch(/\/Users\/zheng\//);
    expect(DEFAULT_CARD_CUTTING_MASTER_FILE_PATH).toBe("Master file.docx");
  });

  it("keeps the debate methodology and formatting rules", () => {
    expect(debateCardCuttingStandardPrompt).toMatch(/claim and the source/);
    expect(debateCardCuttingStandardPrompt).toMatch(/Calibri/);
    expect(debateCardCuttingStandardPrompt).toMatch(/yellow highlight/i);
    expect(debateCardCuttingStandardPrompt).toMatch(/AT:/);
    expect(debateCardCuttingStandardPrompt).toMatch(/Final quality checklist/);
  });

  it("defines the five-step workflow in order", () => {
    expect(CARD_CUTTING_WORKFLOW_STEPS.map((s) => s.id)).toEqual([
      "map",
      "research",
      "draft",
      "audit",
      "integrate",
    ]);
    expect(CARD_CUTTING_WORKFLOW_STEPS[1]?.summary).toMatch(/qwksearch/i);
  });

  it("leaves no unreplaced template placeholders", () => {
    expect(debateCardCuttingStandardPrompt).not.toMatch(/\$\{/);
  });
});

describe("buildCardCuttingAssignmentBrief", () => {
  it("requires an argument", () => {
    expect(() => buildCardCuttingAssignmentBrief({ argument: "  " })).toThrow(/argument/i);
  });

  it("fills defaults and includes the five-step order", () => {
    const brief = buildCardCuttingAssignmentBrief({
      argument: "Space Colonization",
      direction: "No Solvency",
      targetAtSection: "AT: Space Colonization",
      masterFilePath: "prep/Master file.docx",
    });
    expect(brief.masterFilePath).toBe("prep/Master file.docx");
    expect(brief.text).toContain("Argument: Space Colonization");
    expect(brief.text).toContain("Direction: No Solvency");
    expect(brief.text).toContain("map → research (qwksearch full text) → draft → audit → integrate/render");
  });
});

describe("buildCardCuttingSystemPrompt", () => {
  it("prepends the standard and attaches step + brief", () => {
    const brief = buildCardCuttingAssignmentBrief({ argument: "Inequality DA" });
    const prompt = buildCardCuttingSystemPrompt({ stepId: "research", brief });
    expect(prompt.startsWith(debateCardCuttingStandardPrompt.trim())).toBe(true);
    expect(prompt).toContain("CURRENT WORKFLOW STEP");
    expect(prompt).toContain("research:");
    expect(prompt).toContain("TASK BRIEF");
    expect(prompt).toContain("Inequality DA");
  });
});
