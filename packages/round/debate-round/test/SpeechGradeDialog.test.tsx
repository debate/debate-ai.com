/**
 * Render test for the grading modal's radar chart. Vitest runs in `node`, so
 * this asserts on `react-dom/server` markup (the dialog itself portals).
 */

import { describe, expect, it } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";

import { RubricRadar } from "../src/dialogs/SpeechGradeDialog";
import { defaultScores } from "../src/round/speech-rubric";

describe("RubricRadar", () => {
  it("describes every category score for assistive tech", () => {
    const html = renderToStaticMarkup(
      <RubricRadar scores={{ ...defaultScores(), evidence: 5, reasoning: 2 }} label="1AC" />,
    );
    expect(html).toContain('role="img"');
    expect(html).toContain('viewBox="-52 -8 364 276"');
    expect(html).toContain("Evidence 5.0");
    expect(html).toContain("Reasoning 2.0");
  });

  it("draws one labelled spoke per category", () => {
    const html = renderToStaticMarkup(<RubricRadar scores={defaultScores()} label="1AC" />);
    for (const label of ["Structure", "Evidence", "Reasoning", "Clash"]) {
      expect(html).toContain(`>${label}</text>`);
    }
    expect(html).not.toContain(">Organization</text>");
    expect(html).not.toContain(">Presentation</text>");
    expect(html).not.toContain(">Analysis</text>");
  });
});
