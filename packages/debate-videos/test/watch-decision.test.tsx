/**
 * @fileoverview The revealed decision panel: overall decision, judges whose
 * side is unknown, and "?" when the round's result is unknown. Aff/Neg votes
 * sit under the watch-header team cards (see video-watch-page tests).
 */
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { WatchDecision } from "../src/components/videos/watch/WatchDecision";
import { UNKNOWN_DECISION, type RoundDecision } from "../src/lib/round-decision";

const render = (props: Record<string, unknown>) =>
  renderToStaticMarkup(
    createElement(WatchDecision, { affTeam: "Harker LL", negTeam: "Gunn AB", decision: UNKNOWN_DECISION, loading: false, ...props } as never),
  );

const known: RoundDecision = {
  status: "known",
  source: "college-debate-results",
  affWin: true,
  decision: "2-1",
  judges: [
    { name: "Ann Lee", side: "aff", squirreled: false },
    { name: "Bo Kim", side: "aff", squirreled: false },
    { name: "Cy Diaz", side: "neg", squirreled: true },
  ],
  url: "https://collegedebateresults.vercel.app/tournament/1",
};

describe("WatchDecision", () => {
  it("shows the winner and ballots; Aff/Neg judges live under the team cards", () => {
    const html = render({ decision: known });
    expect(html).toContain("Harker LL (Aff)  2-1");
    expect(html).toContain("Results on College Debate Results");
    // Named Aff/Neg votes are under the header team cards, not this panel.
    expect(html).not.toContain("decision-judges-aff");
    expect(html).not.toContain("decision-judges-neg");
    expect(html).not.toContain("Ann Lee");
    expect(html).not.toContain("Cy Diaz");
  });

  it("shows ? for a round with no findable result", () => {
    const html = render({});
    expect(html).toContain('data-testid="decision-unknown"');
    expect(html).toContain("?");
    expect(html).not.toContain("decision-summary");
    expect(html).not.toContain("Error");
  });

  it("shows a progress line while looking up, and keeps looking up judges under a stored decision", () => {
    expect(render({ loading: true })).toContain("Looking up the decision");
    const stored = render({ loading: true, storedAffWin: false, storedDecision: "3-0 Neg" });
    expect(stored).toContain("Gunn AB (Neg)  3-0");
    expect(stored).not.toContain("Looking up the decision");
    expect(stored).toContain("Looking up judges");
    expect(stored).toContain('data-testid="decision-judges-loading"');
    expect(render({ loading: true, storedAffWin: false, storedDecision: "3-0 Neg", decision: known })).not.toContain(
      "Looking up judges",
    );
  });

  it("lists a judge whose side the ballots don't say, never under a team", () => {
    const html = render({
      decision: {
        ...known,
        judges: [
          { name: "Ann Lee", side: null, squirreled: false },
          { name: "Bo Kim", side: "neg", squirreled: false },
        ],
      },
    });
    expect(html).toContain('data-testid="decision-judges-unknown"');
    expect(html).toContain("Ann Lee");
    expect(html).toContain("side unknown");
    // Named sides are under the team cards, not this panel.
    expect(html).not.toContain("Bo Kim");
  });
});
