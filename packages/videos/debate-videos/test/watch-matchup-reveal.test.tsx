// @vitest-environment jsdom
/**
 * @fileoverview The watch page's "Simulated matchup" card keeps the actual
 * decision (who won and whether it was an upset) hidden until "Reveal
 * decision" is clicked, while the simulation itself stays visible. After the
 * reveal it also fetches `/api/videos/decision` so the matchup Details modal
 * lists the judges with the ballots.
 */

import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { RankingDataset, RankingEntry } from "@debate-ai/rankings";
import { mount, type Mounted } from "./helpers/mount";
import { WatchMatchupPrediction } from "../src/components/videos/watch/WatchMatchupPrediction";
import { predictWatchMatchup } from "../src/lib/watch-matchup-prediction";
import { resetRevealedDecisions, revealDecision } from "../src/hooks/useDecisionReveal";
import { resetRoundDecisions } from "../src/hooks/useRoundDecision";

let view: Mounted | null = null;
let decisionRequests: string[] = [];

function stubDecision(body: unknown) {
  decisionRequests = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.startsWith("/api/videos/decision")) {
        decisionRequests.push(url);
        return new Response(JSON.stringify(body), { status: 200 });
      }
      throw new Error(`unexpected fetch: ${url}`);
    }),
  );
}

beforeEach(() => {
  resetRevealedDecisions();
  resetRoundDecisions();
  stubDecision({
    status: "known",
    source: "tabroom",
    affWin: false,
    decision: "2-1",
    judges: [
      { name: "Ann Lee", side: "neg", squirreled: false },
      { name: "Bo Kim", side: "neg", squirreled: false },
      { name: "Cy Diaz", side: "aff", squirreled: true },
    ],
    url: null,
  });
});

afterEach(async () => {
  await view?.unmount();
  view = null;
  resetRevealedDecisions();
  resetRoundDecisions();
  vi.unstubAllGlobals();
});

function entry(rank: number, school: string, name: string, rating: number): RankingEntry {
  return {
    rank,
    school,
    name,
    adjustedRating: rating,
    deviation: 6,
    matches: 40,
    rating,
    hash: `${school}-${name}`,
    affWinRate: 50,
    negWinRate: 50,
    affElimWinRate: null,
    negElimWinRate: null,
  };
}

const strong = entry(1, "Harker", "Lee & Liu", 90);
const weak = entry(40, "Gunn", "Adams & Bell", 60);
const dataset: RankingDataset = {
  id: "hspf",
  label: "PF",
  tournaments: [],
  majors: [],
  entries: [strong, weak],
  field: null,
};

async function mountCard(videoId: string, affWin: boolean): Promise<HTMLElement> {
  const prediction = predictWatchMatchup(strong, weak, dataset, [dataset], "Quarters", affWin, videoId);
  view = await mount(
    <WatchMatchupPrediction
      prediction={prediction}
      affLabel="Harker LL"
      negLabel="Gunn AB"
      decision="2-1"
      videoId={videoId}
    />,
  );
  return view.container;
}

describe("simulated matchup decision reveal", () => {
  it("hides the actual decision until Reveal decision is clicked", async () => {
    const root = await mountCard("vid-a", false);
    expect(root.textContent).toContain("Predicted winner:");
    expect(root.textContent).toContain("Simulated 1,000 rounds");
    expect(root.textContent).not.toContain("Actual decision:");
    expect(root.textContent).not.toContain("an upset");
    expect(decisionRequests).toEqual([]);

    const button = [...root.querySelectorAll("button")].find((b) => b.textContent?.includes("Reveal decision"));
    expect(button).toBeTruthy();
    await act(async () => button!.click());

    expect(root.textContent).toContain("Actual decision:");
    expect(root.textContent).toContain("Gunn AB (neg) 2-1 — an upset.");
    expect(root.textContent).not.toContain("Reveal decision");
    expect(decisionRequests).toEqual(["/api/videos/decision?id=vid-a"]);
    const judges = root.querySelector('[data-testid="judge-votes"]');
    expect(judges?.textContent).toContain("Ann Lee");
    expect(judges?.textContent).toContain("Bo Kim");
    expect(judges?.textContent).toContain("Cy Diaz*");
  });

  it("follows a reveal made elsewhere on the page for the same video only", async () => {
    const root = await mountCard("vid-b", true);
    await act(async () => revealDecision("vid-other"));
    expect(root.textContent).not.toContain("the favorite won");
    await act(async () => revealDecision("vid-b"));
    expect(root.textContent).toContain("the favorite won");
    expect(root.querySelector('[data-testid="judge-votes"]')?.textContent).toContain("Ann Lee");
  });
});
