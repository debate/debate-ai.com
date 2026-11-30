// @vitest-environment jsdom
/**
 * @fileoverview The team caselist table's "Full round" block (the opponent's
 * side and speech doc under the team's own) and the compact stat tiles.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { StatTile } from "../src/leaderboard/profile/StatTile";
import { ProfileCaselistTeam, type CaselistTeamPayload } from "../src/leaderboard/profile/ProfileCaselistTeam";
import { flush, mount, type Mounted } from "./helpers/mount";

let view: Mounted | null = null;

afterEach(async () => {
  await view?.unmount();
  view = null;
  vi.unstubAllGlobals();
});

function payload(withOpponent: boolean): CaselistTeamPayload {
  return {
    configured: true,
    found: true,
    caselist: { name: "hspolicy25", displayName: "HS Policy 2025-26", event: "cx", level: "hs", year: 2025 },
    school: { name: "Strake Jesuit", displayName: "Strake Jesuit" },
    team: { name: "Strake Jesuit AB", displayName: "AB", debaters: ["Ann Bell"] },
    pageUrl: "https://opencaselist.com/hspolicy25/Strake/AB",
    cites: [],
    rounds: [
      {
        id: 1,
        side: "A",
        sideLabel: "Aff",
        tournament: "Glenbrooks",
        round: "3",
        roundLabel: "Round 3",
        opponent: "Carrollton CD",
        judge: null,
        report: null,
        video: null,
        file: { path: "a/own.docx", name: "own.docx", url: "https://files/own.docx" },
        opponentRound: withOpponent
          ? {
              roundId: 9,
              school: "Carrollton",
              team: "Carrollton CD",
              debaters: ["Cy Doe"],
              side: "N",
              sideLabel: "Neg",
              report: null,
              pageUrl: "/@carrollton-cd",
              file: { path: "n/opp.docx", name: "opp.docx", url: "https://files/opp.docx" },
            }
          : null,
      },
    ],
  };
}

async function open(data: CaselistTeamPayload) {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => data })));
  view = await mount(<ProfileCaselistTeam dataset="hscx" school="Strake Jesuit" team="AB" />);
  await flush();
}

describe("opponent rounds in the team caselist", () => {
  it("shows the opponent's side and speech doc under the team's own file", async () => {
    await open(payload(true));
    const block = view!.container.querySelector('[data-testid="opponent-round"]');
    expect(block).not.toBeNull();
    expect(block!.textContent).toContain("Full round");
    expect(block!.textContent).toContain("Carrollton CD");
    expect(block!.textContent).toContain("Neg");
    expect(block!.querySelector('a[href="/@carrollton-cd"]')).not.toBeNull();
    expect(block!.querySelector('a[aria-label="Download opp.docx"]')).not.toBeNull();
  });

  it("leaves the round alone when the opponent is not synced", async () => {
    await open(payload(false));
    expect(view!.container.querySelector('[data-testid="opponent-round"]')).toBeNull();
  });
});

describe("StatTile", () => {
  it("renders label, value and note in one box", async () => {
    view = await mount(<StatTile label="Policy · all time" value="#7 of 278" note="285.5 pts" title="since 2011" />);
    const text = view.container.textContent ?? "";
    expect(text).toContain("Policy · all time");
    expect(text).toContain("#7 of 278");
    expect(text).toContain("285.5 pts");
    expect(view.container.querySelector("[title='since 2011']")).not.toBeNull();
  });
});
