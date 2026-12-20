/**
 * Render test for the judge grading modal's radar chart. Vitest runs in `node`, so
 * this asserts on `react-dom/server` markup (the dialog itself portals).
 */

import { describe, expect, it } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";

import { JudgeRubricRadar } from "../src/dialogs/JudgeGradeDialog";
import { defaultJudgeScores } from "../src/round/judge-rubric";

describe("JudgeRubricRadar", () => {
  it("describes every category score for assistive tech", () => {
    const html = renderToStaticMarkup(
      <JudgeRubricRadar scores={{ ...defaultJudgeScores(), flowing: 5, feedback: 2 }} label="judy" />,
    );
    expect(html).toContain('role="img"');
    expect(html).toContain("Flowing 5");
    expect(html).toContain("Feedback 2");
  });

  it("draws one labelled spoke per category", () => {
    const html = renderToStaticMarkup(<JudgeRubricRadar scores={defaultJudgeScores()} label="judy" />);
    for (const label of ["Flowing", "Decision", "Feedback"]) {
      expect(html).toContain(`>${label}</text>`);
    }
  });

  it("pads the viewBox so the side labels are not clipped", () => {
    const html = renderToStaticMarkup(<JudgeRubricRadar scores={defaultJudgeScores()} label="judy" />);
    expect(html).toContain('viewBox="-48 -8 356 276"');
  });
});
