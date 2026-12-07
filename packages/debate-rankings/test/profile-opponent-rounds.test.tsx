// @vitest-environment jsdom
/**
 * @fileoverview The team caselist table's "Full round" block (the opponent's
 * side and speech doc under the team's own) and the compact stat tiles.
 */

import { act } from "react";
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

async function click(element: Element | null | undefined) {
  await act(async () => {
    (element as HTMLElement).click();
  });
  await flush();
}

const fullDebateButton = () =>
  Array.from(view!.container.querySelectorAll("button")).find((button) => button.textContent?.includes("Full debate"));

describe("full debate view", () => {
  it("flags a round whose both sides are found and opens aff and neg side by side, aff first even when neg is ours", async () => {
    const data = payload(true);
    data.rounds[0].side = "N";
    data.rounds[0].sideLabel = "Neg";
    data.rounds[0].report = "Neg: Politics DA";
    data.rounds[0].judge = "Judge Jo";
    Object.assign(data.rounds[0].opponentRound!, {
      side: "A",
      sideLabel: "Aff",
      report: "Aff: Space",
      matchedBy: "theirs",
      file: { path: "n/opp.docx", name: "opp.docx", url: "/api/caselist-team/file?path=n%2Fopp.docx", stored: true, textUrl: "/text?path=n" },
    });
    await open(data);
    expect(view!.container.querySelector('[data-testid="opponent-status"]')!.textContent).toBe("Both sides found");
    expect(view!.container.textContent).toContain("1 round with both sides found.");
    expect(view!.container.querySelector('[data-testid="full-debate"]')).toBeNull();

    await click(fullDebateButton());
    const debate = view!.container.querySelector('[data-testid="full-debate"]')!;
    expect(debate.textContent).toContain("Judge Judge Jo");
    expect(debate.textContent).toContain("their entry names this team");
    const sides = Array.from(debate.querySelectorAll('[data-testid^="debate-side-"]'));
    expect(sides.map((side) => side.getAttribute("data-testid"))).toEqual(["debate-side-A", "debate-side-N"]);
    expect(sides[0].textContent).toContain("Aff: Space");
    expect(sides[1].textContent).toContain("Neg: Politics DA");
    expect(sides[1].textContent).toContain("(this team)");
    const imports = Array.from(debate.querySelectorAll("a")).filter((link) => link.getAttribute("href")?.startsWith("/import/docx"));
    expect(imports).toHaveLength(2);

    await click(sides[0].querySelectorAll("button")[0]);
    expect(sides[0].textContent).toContain("No text could be read from this file.");
    await click(fullDebateButton());
    expect(view!.container.querySelector('[data-testid="full-debate"]')).toBeNull();
  });

  it("keeps our side first when it is aff, and shows no-doc and no-report states", async () => {
    const data = payload(true);
    data.rounds[0].opponentRound!.file = null;
    await open(data);
    await click(fullDebateButton());
    const sides = Array.from(view!.container.querySelectorAll('[data-testid^="debate-side-"]')).map((side) => side.getAttribute("data-testid"));
    expect(sides).toEqual(["debate-side-A", "debate-side-N"]);
    expect(view!.container.textContent).toContain("No speech doc disclosed");
    expect(view!.container.textContent).toContain("No round report.");
  });

  it("says the opponent is not in the caselist yet, and still opens our side", async () => {
    const data = payload(false);
    data.rounds[0].opponentStatus = "missing";
    await open(data);
    expect(view!.container.querySelector('[data-testid="opponent-status"]')!.textContent).toBe("Opponent not in caselist yet");
    await click(fullDebateButton());
    const missing = view!.container.querySelector('[data-testid="opponent-missing"]')!;
    expect(missing.textContent).toContain("Opponent not in caselist yet");
    expect(missing.textContent).toContain("Carrollton CD has not posted this round");
    expect(view!.container.querySelector('[data-testid="debate-side-A"]')).not.toBeNull();
  });

  it("explains a missing opponent that was never named, and offers nothing for a round with none", async () => {
    const data = payload(false);
    data.rounds[0].opponentStatus = "missing";
    data.rounds[0].opponent = null;
    await open(data);
    await click(fullDebateButton());
    expect(view!.container.querySelector('[data-testid="opponent-missing"]')!.textContent).toContain("No opponent was named");
  });

  it("offers no full debate when the round names no opponent or the payload predates pairing", async () => {
    const data = payload(false);
    data.rounds[0].opponentStatus = "none";
    await open(data);
    expect(fullDebateButton()).toBeUndefined();
    await view!.unmount();
    await open(payload(false));
    expect(fullDebateButton()).toBeUndefined();
  });
});

describe("StatTile", () => {
  it("renders label and value, with note folded into the hover title", async () => {
    view = await mount(<StatTile label="Policy · all time" value="#7 of 278" note="285.5 pts" title="since 2011" />);
    const text = view.container.textContent ?? "";
    expect(text).toContain("Policy · all time");
    expect(text).toContain("#7 of 278");
    expect(text).not.toContain("285.5 pts");
    expect(view.container.querySelector("div[title]")?.getAttribute("title")).toBe("since 2011\n285.5 pts");
  });
});
