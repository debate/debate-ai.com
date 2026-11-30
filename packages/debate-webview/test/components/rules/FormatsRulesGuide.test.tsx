/**
 * @fileoverview The `/practice/rules` guide lists World Schools apart from
 * Parliamentary / BP, each with its own heading and anchor, and describes the
 * three Parliamentary styles as mini cards inside the Parliamentary section.
 */

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FormatsRulesGuide } from "../../../src/components/rules/FormatsRulesGuide";

const html = renderToStaticMarkup(<FormatsRulesGuide />);

function headings(level: "h3" | "h4" | "h5"): string[] {
  return [...html.matchAll(new RegExp(`<${level}[^>]*>(.*?)</${level}>`, "g"))].map((m) => m[1]);
}

describe("FormatsRulesGuide", () => {
  it("lists World Schools and Parliamentary / BP as separate format cards", () => {
    const titles = headings("h3");
    expect(titles).toContain("World Schools");
    expect(titles).toContain("Parliamentary / BP");
    expect(titles).not.toContain("World Schools / Parliamentary / BP");
  });

  it("gives World Schools and Parli / BP separate rules sections, each with its own anchor", () => {
    const titles = headings("h3");
    expect(titles).toContain("World Schools");
    expect(titles).toContain("Parliamentary &amp; British Parliamentary (Parli)");
    expect(titles).not.toContain("World Schools, Parliamentary &amp; British Parliamentary");
    expect(html).toContain('id="world-schools"');
    expect(html).toContain('id="parliamentary"');
  });

  it("keeps Parliamentary and BP rules out of World Schools, and the reverse", () => {
    const worldSchools = html.slice(html.indexOf('id="world-schools"'), html.indexOf('id="parliamentary"'));
    const parli = html.slice(html.indexOf('id="parliamentary"'));
    expect(worldSchools).toContain("In World Schools, points of information");
    expect(worldSchools).not.toContain("In BP, closing teams");
    expect(worldSchools).not.toContain("British Parliamentary");
    expect(parli).toContain("In BP, closing teams");
    expect(parli).not.toContain("In World Schools, points of information");
  });

  it("describes American, British and Asian Parliamentary as mini cards in the Parli section only", () => {
    const styles = ["American Parliamentary", "British Parliamentary", "Asian Parliamentary"];
    expect(headings("h5")).toEqual(styles);
    const parli = html.slice(html.indexOf('id="parliamentary"'));
    const worldSchools = html.slice(html.indexOf('id="world-schools"'), html.indexOf('id="parliamentary"'));
    for (const style of styles) {
      expect(parli).toContain(`>${style}</h5>`);
      expect(worldSchools).not.toContain(style);
    }
    for (const label of ["Teams:", "Speakers:", "Speeches:", "Time &amp; prep:"]) {
      expect(parli.split(label).length - 1).toBeGreaterThanOrEqual(3);
    }
    expect(parli).toContain("vary by circuit");
  });
});
