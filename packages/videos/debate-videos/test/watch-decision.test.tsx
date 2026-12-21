/**
 * @fileoverview The revealed decision panel: overall decision, Aff/Neg judges
 * beside it (also under the watch-header team cards), and "?" when unknown.
 */
import { describe, expect, it } from "vite-plus/test";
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
  it("shows the winner, ballots, and judges under the Aff/Neg teams they voted for", () => {
    const html = render({ decision: known });
    expect(html).toContain("Harker LL (Aff)  2-1");
    expect(html).toContain("Results on College Debate Results");
    expect(html).toContain('data-testid="decision-judges-aff"');
    expect(html).toContain('data-testid="decision-judges-neg"');
    expect(html).toContain("Ann Lee");
    expect(html).toContain("Bo Kim");
    expect(html).toContain("Cy Diaz*");
  });

  it("renders the vote panel under the judges when the watch page passes one", () => {
    const html = render({ decision: known, votePanel: createElement("div", { "data-testid": "watch-round-vote" }, "Your vote") });
    expect(html).toContain('data-testid="watch-round-vote"');
    expect(html).toContain("Your vote");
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

  it("lists a judge whose side the ballots don't say separately from Aff/Neg columns", () => {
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
    expect(html).toContain("Bo Kim");
    expect(html).toContain('data-testid="decision-judges-neg"');
  });
});
