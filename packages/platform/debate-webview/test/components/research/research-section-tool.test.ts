import { describe, expect, it } from "vite-plus/test";
import { isValidToolHref } from "@debate-ai/round";
import { ALL_TOOLS } from "../../../src/routes/tools/tool-groups";
import { RESEARCH_WORKSPACE_SECTIONS } from "../../../src/components/research/ResearchHub";
import { researchSectionHref, researchSectionTool } from "../../../src/components/research/research-section-tool";

const SECTION_TOOL_HREFS = ALL_TOOLS.map((tool) => tool.href).filter((href) => href.startsWith("/research?section="));

describe("researchSectionTool", () => {
  it("builds the tab's href", () => {
    expect(researchSectionHref("programs")).toBe("/research?section=programs");
  });

  it("finds the catalog tool a tab stands for", () => {
    expect(researchSectionTool("programs")?.label).toBe("Coaching Programs");
    expect(researchSectionTool("level")?.label).toBe("Debater Level");
    expect(researchSectionTool("laptopless")?.href).toBe("/research?section=laptopless");
  });

  it("returns null for a tab that is no catalog tool, and for an unknown id", () => {
    expect(researchSectionTool("briefings")).toBeNull();
    expect(researchSectionTool("coverage")).toBeNull();
    expect(researchSectionTool("nope")).toBeNull();
    expect(researchSectionTool("")).toBeNull();
  });

  it("searches the catalog it is given", () => {
    expect(researchSectionTool("programs", [])).toBeNull();
  });

  it("maps every catalog section tool to a real, starrable workspace tab", () => {
    // The six tools that open a /research tab; a new one fails here until its tab exists.
    expect(SECTION_TOOL_HREFS).toHaveLength(6);
    const tabIds = new Set(RESEARCH_WORKSPACE_SECTIONS.map((section) => section.id));
    for (const href of SECTION_TOOL_HREFS) {
      const id = href.slice("/research?section=".length);
      expect(tabIds.has(id as never), href).toBe(true);
      expect(researchSectionTool(id)?.href).toBe(href);
      expect(isValidToolHref(href), href).toBe(true);
    }
  });
});
