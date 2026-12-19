/**
 * @fileoverview Paper concert conversion: Google Doc text → journal MDX
 * sections, with References kept on a separate RefDoc page.
 */
import { describe, expect, it } from "vite-plus/test";
import { convertPaperText } from "../convert";
import { mergeSectionPage } from "../merge";
import { paperConcertPaper } from "../papers";
import { buildRefDocPage, parseBibliography, parseExistingRefDoc } from "../refdoc";
import { hashPaperText, paperTextFromExtract, stripPaperMarkup } from "../text";

const CRITIQUES = paperConcertPaper("critiques")!;
const CRITICAL = paperConcertPaper("critical-theory")!;

const CRITIQUES_DOC = `Synergy Slayer of Critique Decision-Frames in Debate
Abstract. Critiques are misapplied as gateways.
Introduction & Outline Summaries
This paper argues that critique should not preclude the plan.
Part I: The Standard
1. The Concerned Reader Standard
 1. Reader-centered ballot: Judges should read the affirmative as an article.
 2. Distrust of systematizers: Reducing every round to whose system is right lacks integrity.
Part II: Drowning in a Flood of Logic Fallacies
2. Original Sin? The Prior Question Is Why We Need Critiques to Test Assumptions
 1. Case comparison already tests assumptions: Every comparison of case quotes already scrutinizes discourse.
Part I. The Standard
1. The Concerned Reader Standard
Figure 3: The Concerned Reader Standard evaluates persuasive specifics over ideological reframing.
Judges can evaluate debates only through the lens of a reasonable intended reader.
Original sin body should not land here.
Part II. Drowning in a Flood of Logic Fallacies
1. Original Sin? The Prior Question is Why We Need Critiques to Test Assumptions
The claim that debate needs critiques as a gateway is wrong.
Conclusion
Critics commit the Nirvana fallacy.
References
Albert, Michael. “Looking Back, Moving Forward.” Z Magazine, September 1998. https://znetwork.org/albert
Feaver, Peter D. “Proliferation and Security.” Frank Cass, 2001.
`;

const CRITICAL_DOC = `Synergy Slayer of Critical Theory Fields in Debate
Abstract. Critical theory has a legitimate place in a policy discussion.
Introduction
Competitive debate was meant to train advocates.
Outline Summaries
1. Rejecting the System Isolates Debate and Risks Violent Neo-Fascism
 1. Who judges the judges?: Critics should say whether they reject all participation.
Major Fields of Critical Theory
1. Rejecting the System Isolates from Common Mindsets and Risks Violent Neo-Fascism
Figure 3: Totalizing rejection escalates ideological polarization toward radicalization and violence.
Who will judge the judges? Debate organizations may be liable.
2. Capitalism Is Not a Totality One Rejects as a Root Cause, But By Debating Solutions
Rejecting a capitalist mindset does not end capitalism.
Conclusion
The permutation expresses their position.
References
Chomsky, Noam. The Common Good. Monroe, ME: Odonian Press, 1998: 84-5.
`;

describe("paper text helpers", () => {
  it("turns extractor HTML into lined paper text", () => {
    const text = paperTextFromExtract("<p>Abstract. Hello</p><p>References</p><p>Cite.</p>");
    expect(text).toContain("Abstract. Hello");
    expect(text.split("\n")).toContain("References");
  });

  it("hashes ignore whitespace-only edits", async () => {
    expect(await hashPaperText("Hello   world\n\n")).toBe(await hashPaperText("Hello world"));
    expect(await hashPaperText("Hello world")).not.toBe(await hashPaperText("Hello there"));
  });
});

describe("convertPaperText", () => {
  it("splits critiques into MDX sections and a separate References page", () => {
    const converted = convertPaperText(CRITIQUES, CRITIQUES_DOC);
    const slugs = converted.pages.map((page) => page.slug);
    expect(slugs).toContain("critiques/index");
    expect(slugs).toContain("critiques/01-concerned-reader-standard");
    expect(slugs).toContain("critiques/02-original-sin");
    expect(slugs).toContain("critiques/conclusion");
    expect(slugs).toContain("critiques/references");
    expect(converted.bibliography).toHaveLength(2);

    const section = converted.pages.find((page) => page.slug === "critiques/01-concerned-reader-standard")!;
    expect(section.content).toContain('title: "1. The Concerned Reader Standard"');
    expect(section.content).toContain("Summaries");
    expect(section.content).toContain("Reader-centered ballot");
    expect(section.content).toContain("reasonable intended reader");
    expect(section.content).not.toContain("Albert, Michael");

    const refs = converted.pages.find((page) => page.slug === "critiques/references")!;
    expect(refs.content).toContain("<CitationStyleSwitcher />");
    expect(refs.content).toContain("<ExpandAllDetails />");
    expect(refs.content).toContain("<details><summary>");
    expect(refs.content).toContain('className="debate-card"');
    expect(refs.content).toContain("znetwork.org/albert");
    expect(refs.content).not.toContain("reasonable intended reader");
  });

  it("maps the critical-theory Google Doc onto the published section slugs", () => {
    const converted = convertPaperText(CRITICAL, CRITICAL_DOC);
    const slugs = converted.pages.map((page) => page.slug);
    expect(slugs).toContain("critical-theory/02-rejecting-the-system");
    expect(slugs).toContain("critical-theory/03-capitalism-is-not-a-totality");
    expect(slugs).not.toContain("critical-theory/01-vote-synergy-or-die");
    const section = converted.pages.find((page) => page.slug === "critical-theory/02-rejecting-the-system")!;
    expect(section.content).toContain("Who will judge the judges?");
    expect(section.content).toContain("Who judges the judges?");
  });

  it("maps the Heidegger outline heading onto the published section slug", () => {
    const converted = convertPaperText(
      CRITICAL,
      `${CRITICAL_DOC.replace(
        "Conclusion",
        `4. Ontological Rejection of Calculative Thought
Figure 6: Calculative thought treats debate as a means.
Heidegger’s calculative thinking is worse than debating specifics.
Conclusion`,
      )}`,
    );
    const section = converted.pages.find((page) => page.slug === "critical-theory/05-heidegger-calculative-thinking")!;
    expect(section.content).toContain("debating specifics");
  });
});

describe("RefDoc", () => {
  it("reuses a published card when the bibliography line still matches", () => {
    const existing = `---
title: "References"
---

1. <details><summary>Albert, Michael. “Looking Back, Moving Forward.” <em>Z Magazine</em>, September 1998.</summary><div className="debate-card"><p><u>Keep this card</u></p></div></details>
`;
    expect(parseExistingRefDoc(existing)).toHaveLength(1);
    const page = buildRefDocPage({
      paperTitle: "Paper",
      bibliography: parseBibliography("Albert, Michael. “Looking Back, Moving Forward.” Z Magazine, September 1998."),
      existingSource: existing,
    });
    expect(page).toContain("Keep this card");
    expect(page).toContain("| 🗂️ Quotes |");
  });

  it("keeps a published RefDoc card that is missing from the Google Doc bibliography", () => {
    const existing = `---
title: "References"
---

1. <details><summary>Albert, Michael. “Looking Back, Moving Forward.” Z Magazine, September 1998.</summary><div className="debate-card"><p>Albert card</p></div></details>
2. <details><summary>Kasparov, Garry. Winter Is Coming. 2015.</summary><div className="debate-card"><p>Keep leftover card</p></div></details>
`;
    const page = buildRefDocPage({
      paperTitle: "Paper",
      bibliography: ["Albert, Michael. “Looking Back, Moving Forward.” Z Magazine, September 1998."],
      existingSource: existing,
    });
    expect(page).toContain("Albert card");
    expect(page).toContain("Keep leftover card");
    expect(page).toContain("| 2 |");
  });
});

describe("mergeSectionPage", () => {
  it("keeps published highlights when the Google Doc wording is unchanged", () => {
    const converted = {
      slug: "critiques/01-concerned-reader-standard",
      title: "1. The Concerned Reader Standard",
      description: "desc",
      content: '---\ntitle: "1. The Concerned Reader Standard"\n---\n\n1. Judges can evaluate debates only through the lens of a reasonable intended reader.\n',
    };
    const existing =
      '---\ntitle: "1. The Concerned Reader Standard"\n---\n\n1. **==Judges can evaluate debates only through the lens of a reasonable== intended ==reader==**\n';
    const merged = mergeSectionPage(converted, existing);
    expect(merged.content).toContain("==Judges can evaluate");
    expect(stripPaperMarkup(merged.content)).toContain("reasonable intended reader");
  });
});
