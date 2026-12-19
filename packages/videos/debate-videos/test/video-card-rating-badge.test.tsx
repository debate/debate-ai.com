// @vitest-environment jsdom
/**
 * @fileoverview The rating badge on a video card's aff and neg team labels:
 * a team whose rankings row earns a tier (Elite, Legend, Perfect 10) shows it at
 * the bottom of its label, below the last names; an unranked team or one with
 * no tier shows none.
 */

import { afterEach, describe, expect, it } from "vite-plus/test";
import { mount, type Mounted } from "./helpers/mount";
import { VideoCard } from "../src/components/videos/card/VideoCard";
import { VideoTeamRankingContext } from "../src/hooks/useVideoTeamRankings";
import type { VideoType } from "../src/types/videos";

let view: Mounted | null = null;

afterEach(async () => {
  await view?.unmount();
  view = null;
});

const round = [
  "vid-badge", "NDT Finals", "2025-03-30", "Channel", 100, "", 1, "NDT", "Finals", "Harker LL", "Damien AS", true, "3-0 Aff",
] as unknown as VideoType;

const noop = () => {};

const rankingFor = (rating: number | null) =>
  rating === null ? null : ({ school: "Harker", name: "Le & Luo", rank: 2, adjustedRating: rating } as never);

async function mountCard(affRating: number | null, negRating: number | null): Promise<HTMLElement> {
  const lookup = (_video: unknown, team: string | null | undefined) =>
    team === "Harker LL" ? rankingFor(affRating) : team === "Damien AS" ? rankingFor(negRating) : null;
  view = await mount(
    <VideoTeamRankingContext.Provider value={lookup}>
      <VideoCard video={round} showThumbnails onBadgeClick={noop} onHideVideo={noop} onUnhideVideo={noop} isHidden={false} isTopPick={false} />
    </VideoTeamRankingContext.Provider>,
  );
  return view.container;
}

const badgeIn = (label: Element | undefined) => label?.querySelector("[data-rating-tier]")?.getAttribute("data-rating-tier") ?? null;

describe("video card team rating badges", () => {
  it("shows each team's tier at the bottom of its label, after the last names", async () => {
    const root = await mountCard(95, 85);
    const labels = [...root.querySelectorAll("[data-team-label]")];
    expect(labels.map((label) => label.getAttribute("data-side"))).toEqual(["aff", "neg"]);
    expect(labels.map(badgeIn)).toEqual(["gold", "silver"]);
    expect(labels[0].textContent).toContain("Le & Luo");
    expect(labels[0].lastElementChild?.getAttribute("data-rating-tier")).toBe("gold");
  });

  it("shows a Perfect 10 diamond for the cap", async () => {
    const labels = [...(await mountCard(100, null)).querySelectorAll("[data-team-label]")];
    expect(labels.map(badgeIn)).toEqual(["diamond", null]);
  });

  it("shows nothing for unranked teams or ratings with no tier", async () => {
    expect([...(await mountCard(null, 40)).querySelectorAll("[data-team-label]")].map(badgeIn)).toEqual([null, null]);
  });
});
