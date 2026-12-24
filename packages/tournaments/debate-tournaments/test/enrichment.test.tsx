// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { RoundSchematic } from "../src/ui/client";
import { createTournamentsClient } from "../src/ui/client";
import {
  TournamentSeasonContext,
  tabroomParadigmUrl,
  tournamentSeasonYear,
  type JudgeParadigmLookup,
  type TeamRatingLookup,
} from "../src/ui/enrichment";
import { Schematic } from "../src/ui/pages/RoundPage";
import { ResultSetView } from "../src/ui/pages/ResultSetPage";
import { TournamentsContext, defaultLink, type TournamentsContextValue } from "../src/ui/shared";
import { tournamentHrefs } from "../src/routes";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const round: RoundSchematic = {
  id: 1,
  name: 1,
  label: "Round 1",
  type: "prelim",
  tz: "UTC",
  startTime: null,
  Event: { id: 9, name: "Varsity Public Forum", abbr: "VPF", type: "debate" },
  Sections: {
    1: {
      id: 11,
      letter: "1",
      flight: "1",
      Room: { id: 1, name: "101" },
      Entries: { 1: { id: 21, code: "Harker LL", side: 1 }, 2: { id: 22, code: "Nowhere AB", side: 2 } },
      Judges: { 5: { id: 5, first: "Sam", last: "Lee", paradigm: 777 }, 6: { id: 6, first: "Ann", last: "Yu" }, 7: { id: 7, first: "Pat", last: "Common" } },
    },
  },
};

const lookupTeamRating: TeamRatingLookup = vi.fn(async (query) =>
  query.code === "Harker LL" ? { names: "Le & Luo", rating: 91.25, rank: 2, school: "Harker", rankingLabel: "HS Public Forum", logoSrc: "/harker.png" } : null,
);
const lookupJudgeParadigm: JudgeParadigmLookup = vi.fn(async (first) => (first === "Ann" ? 888 : null));

function context(extra: Partial<TournamentsContextValue> = {}): TournamentsContextValue {
  const client = createTournamentsClient("/api/tabroom");
  return { client, hrefs: tournamentHrefs("/tournament", client.slugOf), Link: defaultLink, lookupTeamRating, lookupJudgeParadigm, ...extra };
}

let container: HTMLDivElement | null = null;
let mounted: ReturnType<typeof createRoot> | null = null;
afterEach(() => {
  // Unmounting also removes the judge overlays, which portal to the body.
  act(() => mounted?.unmount());
  mounted = null;
  container?.remove();
  container = null;
});

async function render(node: React.ReactNode, value = context()) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  mounted = root;
  await act(async () => {
    root.render(<TournamentsContext.Provider value={value}>{node}</TournamentsContext.Provider>);
  });
  // Let the lookups settle.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return container;
}

describe("pairings enrichment", () => {
  it("labels a ranked entry with its logo and last names, then its rank inside the box; others by school and initials", async () => {
    const el = await render(<Schematic round={round} />);
    const ranks = el.querySelectorAll("[data-team-rank]");
    expect(ranks).toHaveLength(1);
    expect(ranks[0].textContent).toBe("#2");
    expect(ranks[0].textContent).not.toMatch(/91\.3|\$/);
    expect(ranks[0].closest("[data-entry-label]")).not.toBeNull();
    expect(ranks[0].getAttribute("title")).toContain("#2 in the HS Public Forum rankings");
    const labels = [...el.querySelectorAll("[data-entry-label]")];
    const ranked = labels.find((l) => l.getAttribute("title") === "Harker LL")!;
    expect(ranked.textContent).toBe("Harker#2Le & Luo");
    expect(ranked.querySelector("img")?.getAttribute("src")).toBe("/harker.png");
    const unranked = labels.find((l) => l.getAttribute("title") === "Nowhere AB")!;
    expect(unranked.textContent).toBe("NowhereAB");
    expect(unranked.querySelector("img")).toBeNull();
    // School (logo or printed name) on one row, debaters on the next.
    expect(ranked.hasAttribute("data-stacked")).toBe(true);
    expect(unranked.hasAttribute("data-stacked")).toBe(true);
    expect(ranked.className).toContain("flex-col");
    expect(unranked.className).toContain("flex-col");
    // Tabroom's side 1 is the aff (blue border), 2 the neg (red).
    expect(ranked.getAttribute("data-side")).toBe("aff");
    expect(unranked.getAttribute("data-side")).toBe("neg");
    expect(ranked.className).toContain("bg-blue-50/95");
    expect(unranked.className).toContain("bg-red-50/95");
    expect(lookupTeamRating).toHaveBeenCalledWith(expect.objectContaining({ code: "Harker LL", event: round.Event }));
  });

  it("shows judges as buttons, not links out to Tabroom: from the pairing, or found by name", async () => {
    const el = await render(<Schematic round={round} />);
    expect(el.querySelector('a[href*="tabroom.com"]')).toBeNull();
    const judges = [...el.querySelectorAll("button[data-judge]")].map((b) => b.textContent);
    expect(judges).toEqual(expect.arrayContaining(["Sam Lee", "Ann Yu"]));
    // Sam Lee's pairing already names their paradigm, so only the others are searched.
    expect(lookupJudgeParadigm).not.toHaveBeenCalledWith("Sam", "Lee");
    expect(lookupJudgeParadigm).toHaveBeenCalledWith("Pat", "Common");
    expect(el.textContent).toContain("Pat Common");
  });

  it("opens a judge's paradigm in an overlay on click", async () => {
    const el = await render(<Schematic round={round} />);
    const link = [...el.querySelectorAll("button[data-judge]")].find((a) => a.textContent === "Ann Yu")!;
    await act(async () => {
      link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    });
    const frame = document.body.querySelector("iframe");
    expect(frame?.getAttribute("src")).toBe(tabroomParadigmUrl(888));
    expect(document.body.querySelector('[role="dialog"]')?.getAttribute("aria-label")).toBe("Ann Yu — paradigm");
  });

  it("renders plain names and codes without host lookups", async () => {
    const el = await render(<Schematic round={round} />, context({ lookupTeamRating: undefined, lookupJudgeParadigm: undefined }));
    expect(el.querySelectorAll("[data-team-rank]")).toHaveLength(0);
    expect([...el.querySelectorAll("a")].map((a) => a.textContent)).toEqual([]);
  });
});

describe("judge dialog", () => {
  const profile = {
    personId: 777,
    name: "Sam Lee",
    paradigmHtml: "<p>Tech over truth.</p>",
    lastReviewed: "2025-09-01T00:00:00.000Z",
    record: [
      { Tourn: { id: 1, name: "Glenbrooks" }, roundDate: "2025-11-15T00:00:00.000Z", roundLabel: "Octas", eventAbbr: "VCX", affTeam: "Harker LL", affLabel: "Aff", negTeam: "Lex AB", negLabel: "Neg", vote: "Aff", panelVote: "Neg", record: "1-2" },
      { Tourn: { id: 2, name: "Blake" }, roundDate: "2025-10-04T00:00:00.000Z", roundLabel: "R2", eventAbbr: "VCX", affTeam: "Strake CD", affLabel: "Aff", negTeam: "Plano EF", negLabel: "Neg", vote: "Neg", panelVote: "Neg", record: "0-1" },
    ],
    certifications: [{ label: "NSDA Accredited" }],
    source: "tabroom-api" as const,
    syncedAt: null,
  };

  const click = async (el: HTMLElement, name: string) => {
    const target = [...el.querySelectorAll<HTMLElement>("[data-judge]")].find((node) => node.textContent === name)!;
    await act(async () => {
      target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  };

  it("makes every named judge clickable and shows their paradigm and voting record", async () => {
    const lookupJudgeProfile = vi.fn(async (query: { personId: number | null }) => (query.personId === 777 ? profile : null));
    const el = await render(<Schematic round={round} />, context({ lookupJudgeProfile, paradigmEditorHref: "/practice/paradigm" }));
    // Pat Common has no Tabroom id, but can still be looked up by name.
    expect([...el.querySelectorAll("[data-judge]")].map((node) => node.textContent)).toEqual(["Sam Lee", "Ann Yu", "Pat Common"]);

    await click(el, "Sam Lee");
    expect(lookupJudgeProfile).toHaveBeenCalledWith({ personId: 777, first: "Sam", last: "Lee" });
    // The only frame is the judge's extinction.gg page, under the paradigm.
    expect([...document.body.querySelectorAll("iframe")].map((frame) => frame.getAttribute("src"))).toEqual([
      "https://extinction.gg/judges/Sam%20Lee",
    ]);
    expect(document.body.querySelector("[data-paradigm]")?.innerHTML).toContain("Tech over truth.");
    expect(document.body.textContent).toContain("NSDA Accredited");
    expect(document.body.querySelector('a[href="/practice/paradigm"]')).not.toBeNull();

    const recordTab = [...document.body.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((tab) => tab.textContent?.startsWith("Voting record"))!;
    expect(recordTab.textContent).toBe("Voting record (2)");
    await act(async () => {
      recordTab.click();
    });
    expect(document.body.querySelector("[data-judge-summary]")?.textContent).toContain("1 of 1 panels");
    expect(document.body.textContent).toContain("Glenbrooks");
  });

  it("wraps named judges in a hover-card trigger for compact lookup", async () => {
    const lookupJudgeProfile = vi.fn(async (query: { personId: number | null }) => (query.personId === 777 ? profile : null));
    const el = await render(<Schematic round={round} />, context({ lookupJudgeProfile }));
    const sam = [...el.querySelectorAll<HTMLElement>("[data-judge]")].find((node) => node.textContent === "Sam Lee")!;
    // Radix HoverCard.Root is context-only; asChild merges the trigger slot onto the name control.
    expect(sam.getAttribute("data-slot")).toBe("hover-card-trigger");
  });

  it("looks a judge without an id up by name and says when nothing is found", async () => {
    const lookupJudgeProfile = vi.fn(async () => null);
    const el = await render(<Schematic round={round} />, context({ lookupJudgeProfile }));
    await click(el, "Pat Common");
    expect(lookupJudgeProfile).toHaveBeenCalledWith({ personId: null, first: "Pat", last: "Common" });
    expect(document.body.textContent).toContain("No Tabroom paradigm or judging record was found for Pat Common.");
  });

  it("reads a hosted tournament's judges from this site's own API", async () => {
    const client = createTournamentsClient("/api/tabroom");
    const hostedJudgeProfile = vi.spyOn(client, "hostedJudgeProfile").mockResolvedValue({ ...profile, paradigmHtml: null, paradigmText: "Plain words.", source: "hosted" });
    const lookupJudgeProfile = vi.fn(async () => null);
    const el = await render(<Schematic round={round} source="hosted" />, context({ client, lookupJudgeProfile }));
    await click(el, "Sam Lee");
    expect(hostedJudgeProfile).toHaveBeenCalledWith(777);
    expect(lookupJudgeProfile).not.toHaveBeenCalled();
    expect(document.body.querySelector("[data-paradigm]")?.textContent).toBe("Plain words.");
  });
});

describe("results enrichment", () => {
  it("labels a ranked entry and adds its rank inside the box without repeating printed names", async () => {
    const el = await render(
      <ResultSetView
        set={{
          id: 1,
          tag: "final",
          label: "Final Places",
          Event: { id: 9, name: "Varsity Public Forum", abbr: "VPF" },
          results: [{ place: "1st", Entry: { id: 21, code: "Harker LL", name: "Le & Luo" }, School: { id: 2, code: null, name: "Harker" } }],
        }}
      />,
    );
    const rank = el.querySelector("[data-team-rank]");
    expect(rank?.textContent).toBe("#2");
    expect(rank?.closest("[data-entry-label]")).not.toBeNull();
    // The names print once, inside the entry's label (school + names on two rows).
    expect(el.querySelector("[data-entry-label]")?.textContent).toBe("Harker#2Le & Luo");
    expect(el.textContent?.match(/Le & Luo/g)).toHaveLength(1);
    expect(lookupTeamRating).toHaveBeenCalledWith(expect.objectContaining({ code: "Harker LL", name: "Le & Luo", school: "Harker" }));
  });

  it("looks entries up for the season the tournament ran in", async () => {
    const set = {
      id: 1,
      tag: "final",
      label: "Final Places",
      Event: { id: 9, name: "Varsity Public Forum", abbr: "VPF" },
      results: [{ place: "1st", Entry: { id: 21, code: "Harker LL", name: null }, School: null }],
    };
    await render(
      <TournamentSeasonContext.Provider value={tournamentSeasonYear("2018-11-02 08:00:00")}>
        <ResultSetView set={set as never} />
      </TournamentSeasonContext.Provider>,
    );
    expect(lookupTeamRating).toHaveBeenCalledWith(expect.objectContaining({ code: "Harker LL", season: 2019 }));
  });

  it("dates a tournament's season from July to June", () => {
    expect(tournamentSeasonYear("2018-11-02 08:00:00")).toBe(2019);
    expect(tournamentSeasonYear("2019-03-28")).toBe(2019);
    expect(tournamentSeasonYear(null)).toBeNull();
  });

  it("still server-renders outside the app", () => {
    expect(renderToString(<ResultSetView set={{ id: 1, tag: "rank", label: "Rank", results: [{ place: "1st", Entry: { id: 7, code: "AAA", name: null } }] }} />)).toContain("AAA");
  });
});

describe("rating badge on entry labels", () => {
  const rated = (names: string, adjustedRating: number | undefined): Awaited<ReturnType<TeamRatingLookup>> => ({
    names,
    rating: 91.25,
    adjustedRating,
    rank: 2,
    school: "Harker",
    rankingLabel: "HS Public Forum",
    logoSrc: null,
  });
  const lookup: TeamRatingLookup = async (query) =>
    query.code === "Harker LL" ? rated("Le & Luo", 95) : query.code === "Nowhere AB" ? rated("Ab", 40) : null;
  // The host's badge draws a tier only at 80 and up, the way the rankings' badge does.
  const RatingBadge = ({ rating }: { rating: number | null | undefined }) =>
    typeof rating === "number" && rating >= 80 ? <span data-rating-tier="gold">Legend</span> : null;
  const withBadge = () => context({ lookupTeamRating: lookup, RatingBadge });

  it("puts the host's badge at the bottom of a ranked entry's label in pairings, below its names", async () => {
    const el = await render(<Schematic round={round} />, withBadge());
    const labels = [...el.querySelectorAll("[data-entry-label]")];
    const ranked = labels.find((l) => l.getAttribute("title") === "Harker LL")!;
    expect(ranked.querySelector("[data-rating-tier]")?.textContent).toBe("Legend");
    expect(ranked.textContent).toBe("Harker#2Le & LuoLegend");
    expect(ranked.lastElementChild?.getAttribute("data-entry-rating-badge")).toBe("");
    expect(ranked.className).toContain("flex-col");
    expect(ranked.hasAttribute("data-stacked")).toBe(true);
    // A matched entry whose rating earns no tier, and an unmatched one, show no badge.
    const lowRated = labels.find((l) => l.getAttribute("title") === "Nowhere AB")!;
    expect(lowRated.querySelector("[data-rating-tier]")).toBeNull();
    expect(lowRated.querySelector("[data-entry-rating-badge]")?.textContent).toBe("");
    expect(el.querySelectorAll("[data-rating-tier]")).toHaveLength(1);
  });

  it("puts it under a logo-stacked label too, and shows it on results", async () => {
    const withLogo: TeamRatingLookup = async () => ({ ...rated("Le & Luo", 95)!, logoSrc: "/harker.png" });
    const el = await render(
      <ResultSetView
        set={{
          id: 1,
          tag: "final",
          label: "Final Places",
          Event: { id: 9, name: "Varsity Public Forum", abbr: "VPF" },
          results: [{ place: "1st", Entry: { id: 21, code: "Harker LL", name: "Le & Luo" }, School: { id: 2, code: null, name: "Harker" } }],
        }}
      />,
      context({ lookupTeamRating: withLogo, RatingBadge }),
    );
    const label = el.querySelector("[data-entry-label]")!;
    expect(label.hasAttribute("data-stacked")).toBe(true);
    expect(label.lastElementChild?.querySelector("[data-rating-tier]")?.textContent).toBe("Legend");
  });

  it("shows no badge without a host badge component, for a past season's team, or without a rating", async () => {
    expect((await render(<Schematic round={round} />, context({ lookupTeamRating: lookup }))).querySelectorAll("[data-rating-tier]")).toHaveLength(0);
    const past: TeamRatingLookup = async () => rated("Le & Luo", undefined);
    const el = await render(<Schematic round={round} />, context({ lookupTeamRating: past, RatingBadge }));
    expect(el.querySelectorAll("[data-rating-tier]")).toHaveLength(0);
    // Without a host badge, school + debaters still stack onto two rows.
    const plain = await render(<Schematic round={round} />, context({ lookupTeamRating: past }));
    const plainLabel = plain.querySelector("[data-entry-label]")!;
    expect(plainLabel.className).toContain("flex-col");
    expect(plainLabel.hasAttribute("data-stacked")).toBe(true);
  });
});
