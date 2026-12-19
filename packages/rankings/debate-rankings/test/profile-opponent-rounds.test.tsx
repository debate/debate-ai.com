// @vitest-environment jsdom
/**
 * @fileoverview The team caselist table's "Full round" block (the opponent's
 * side and speech doc under the team's own), the Full debates section (both
 * speech docs, above one-side rows), and the compact stat tiles.
 */

import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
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
        file: {
          path: "a/own.docx",
          name: "own.docx",
          url: "https://files/own.docx",
          stored: true,
          textUrl: "/api/caselist-team/text?path=a%2Fown.docx",
        },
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
              file: {
                path: "n/opp.docx",
                name: "opp.docx",
                url: "https://files/opp.docx",
                stored: true,
                textUrl: "/api/caselist-team/text?path=n%2Fopp.docx",
              },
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
  it("lists a both-Read round in Full debates with both sides' files", async () => {
    await open(payload(true));
    const section = view!.container.querySelector('[data-testid="full-debates-section"]');
    expect(section).not.toBeNull();
    expect(section!.textContent).toContain("Both Reads");
    expect(section!.textContent).toContain("Carrollton CD");
    expect(section!.textContent).toContain("Neg");
    expect(section!.querySelector('a[href="/@carrollton-cd"]')).not.toBeNull();
    expect(section!.querySelector('a[aria-label="Download opp.docx"]')).not.toBeNull();
    expect(view!.container.querySelector('[data-testid="one-side-caselist-section"] tbody')).toBeNull();
  });

  it("keeps a paired round with disclosed files but no Read buttons in the one-side table", async () => {
    const data = payload(true);
    data.rounds[0].file = { path: "a/own.docx", name: "own.docx", url: "https://files/own.docx" };
    data.rounds[0].opponentRound!.file = { path: "n/opp.docx", name: "opp.docx", url: "https://files/opp.docx" };
    await open(data);
    expect(view!.container.querySelector('[data-testid="full-debates-section"]')).toBeNull();
    expect(view!.container.querySelector('[data-testid="opponent-status"]')!.textContent).toBe("Both sides found");
    expect(view!.container.querySelector('[data-testid="one-side-caselist-section"] tbody tr')).not.toBeNull();
  });

  it("leaves the round in the one-side table when the opponent is not synced", async () => {
    await open(payload(false));
    expect(view!.container.querySelector('[data-testid="full-debates-section"]')).toBeNull();
    expect(view!.container.querySelector('[data-testid="opponent-round"]')).toBeNull();
    expect(view!.container.querySelector('[data-testid="one-side-caselist-section"] tbody tr')).not.toBeNull();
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

const fullDebateCardToggle = () =>
  view!.container.querySelector('[data-testid="full-debate-card"] button[aria-expanded]') as HTMLButtonElement | null;

describe("full debate view", () => {
  it("surfaces both-Read rounds above one-side rows and opens aff and neg side by side, aff first even when neg is ours", async () => {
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
      file: {
        path: "n/opp.docx",
        name: "opp.docx",
        url: "/api/caselist-team/file?path=n%2Fopp.docx",
        stored: true,
        textUrl: "/text?path=n",
      },
    });
    await open(data);
    expect(view!.container.querySelector('[data-testid="caselist-round-metrics"]')!.textContent).toContain("Full debates");
    expect(view!.container.textContent).toContain("1 full debate with Read on both sides.");
    const debate = view!.container.querySelector('[data-testid="full-debate"]')!;
    expect(debate).not.toBeNull();
    expect(debate.textContent).toContain("Judge Judge Jo");
    expect(debate.textContent).toContain("their entry names this team");
    const sides = Array.from(debate.querySelectorAll('[data-testid^="debate-side-"]'));
    expect(sides.map((side) => side.getAttribute("data-testid"))).toEqual(["debate-side-A", "debate-side-N"]);
    expect(sides[0].textContent).toContain("Aff: Space");
    expect(sides[1].textContent).toContain("Neg: Politics DA");
    expect(sides[1].textContent).toContain("(this team)");
    const reads = Array.from(debate.querySelectorAll("a")).filter((link) => link.textContent?.trim() === "Read");
    expect(reads).toHaveLength(2);
    expect(reads.every((link) => link.getAttribute("href")?.startsWith("/import/docx"))).toBe(true);
    expect(reads[0].getAttribute("href")).toContain("name=opp.docx");
    expect(reads[1].getAttribute("href")).toContain("name=own.docx");

    await click(fullDebateCardToggle());
    expect(view!.container.querySelector('[data-testid="full-debate"]')).toBeNull();
  });

  it("keeps a paired round without the opponent's speech doc in the one-side table", async () => {
    const data = payload(true);
    data.rounds[0].opponentRound!.file = null;
    await open(data);
    expect(view!.container.querySelector('[data-testid="full-debates-section"]')).toBeNull();
    expect(view!.container.querySelector('[data-testid="opponent-status"]')!.textContent).toBe("Both sides found");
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
    expect(view!.container.querySelector('[data-testid="full-debates-section"]')).toBeNull();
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
