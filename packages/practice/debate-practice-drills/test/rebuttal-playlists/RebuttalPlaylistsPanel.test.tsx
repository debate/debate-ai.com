// @vitest-environment jsdom
/**
 * @fileoverview Render tests for Rebuttal Playlists: the signed-out view, the
 * rank and progress chart, starting a drill from a playlist, and turning in a
 * rebuttal (which records Debater Level XP).
 */

import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { RebuttalPlaylistsPanel, drillVideoHref } from "../../src/rebuttal-playlists/ui/RebuttalPlaylistsPanel";
import type { RebuttalBoardResponse, RebuttalDrill } from "../../src/rebuttal-playlists/types";
import { button } from "../helpers/dom";
import { click, flush, mount, type Mounted } from "../helpers/mount";

const viewer = { id: "alice", name: "Alice", imageUrl: null };

function drill(extra: Partial<RebuttalDrill> = {}): RebuttalDrill {
  const seat = (side: "aff" | "neg") => ({ side, person: null, submitted: false, recorded: false, text: null, coachLeft: 3 });
  return {
    id: "d1",
    playlistId: "policy-finals",
    videoId: "HXGNNhOxrBw",
    format: "policy",
    topic: "2018 Barkley Forum Finals — Greenhill EG vs MBA BJ",
    speech: "2AR",
    status: "writing",
    vsAi: true,
    viewerSide: "aff",
    aff: { ...seat("aff"), person: viewer },
    neg: { ...seat("neg"), person: { id: "ai", name: "AI partner", imageUrl: null } },
    winnerSide: null,
    decision: "",
    moves: ["submit", "coach"],
    createdAt: 1,
    updatedAt: 1,
    completedAt: null,
    ...extra,
  };
}

const board = (drills: RebuttalDrill[]): RebuttalBoardResponse => ({ viewer, drills, openSeats: [] });

let mounted: Mounted | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

describe("RebuttalPlaylistsPanel", () => {
  it("shows the playlists and asks a signed-out reader to sign in", async () => {
    mounted = await mount(createElement(RebuttalPlaylistsPanel, { loadBoard: async () => null }));
    const text = mounted.container.textContent ?? "";
    expect(text).toContain("Sign in");
    expect(text).toContain("GOAT High School Policy Finals");
    expect(text).toContain("NDT Finals");
  });

  it("shows the rank and per-playlist progress", async () => {
    const done = drill({ aff: { side: "aff", person: viewer, submitted: true, recorded: false, text: "x", coachLeft: 3 } });
    mounted = await mount(createElement(RebuttalPlaylistsPanel, { loadBoard: async () => board([done]), recordActivity: vi.fn() }));
    expect(mounted.container.querySelector('[data-testid="rebuttal-rank"]')?.textContent).toBe("Novice");
    expect(mounted.container.querySelector('[aria-label^="GOAT High School Policy Finals: 1 of 10"]')).not.toBeNull();
  });

  it("starts a drill against the AI from a playlist", async () => {
    const startDrill = vi.fn(async () => ({ drill: drill(), joined: false }));
    mounted = await mount(
      createElement(RebuttalPlaylistsPanel, { loadBoard: async () => board([]), startDrill, recordActivity: vi.fn() }),
    );
    const card = Array.from(mounted.container.querySelectorAll("button")).find((el) => el.textContent?.includes("Prelim Fundamentals"));
    await click(card!);
    await click(mounted.container.querySelectorAll("ol button")[0] as HTMLButtonElement);
    await click(button(mounted.container, "Vs AI"));
    await flush(async () => {});
    expect(startDrill).toHaveBeenCalledWith({ playlistId: "prelim-fundamentals", videoId: "3dQJsOlRqXE", side: "aff", partner: "ai" });
    expect(mounted.container.textContent).toContain("Drill started against the AI");
  });

  it("sends a drill's redo to the round's video page instead of writing it in the card", async () => {
    mounted = await mount(createElement(RebuttalPlaylistsPanel, { loadBoard: async () => board([drill()]), recordActivity: vi.fn() }));
    const card = mounted.container.querySelector('[data-testid="rebuttal-drill"]')!;
    expect(card.querySelector("textarea")).toBeNull();
    const cta = card.querySelector('[data-testid="drill-redo-cta"]')!;
    expect(cta.textContent).toContain("Your Aff 2AR");
    expect(cta.querySelector("a")?.getAttribute("href")).toBe("/videos/watch/HXGNNhOxrBw?redo=d1");
    const watch = Array.from(card.querySelectorAll("a")).find((el) => el.textContent?.includes("Watch round"));
    expect(watch?.getAttribute("href")).toBe("/videos/watch/HXGNNhOxrBw?redo=d1");
    expect(card.querySelector('[data-testid="drill-redone"]')).toBeNull();
  });

  it("shows a redone drill as done, with a plain Watch round link", async () => {
    const redone = drill({ aff: { side: "aff", person: viewer, submitted: true, recorded: true, text: "Spoken words.", coachLeft: 3 } });
    mounted = await mount(createElement(RebuttalPlaylistsPanel, { loadBoard: async () => board([redone]), recordActivity: vi.fn() }));
    const card = mounted.container.querySelector('[data-testid="rebuttal-drill"]')!;
    expect(card.querySelector('[data-testid="drill-redo-cta"]')).toBeNull();
    expect(card.querySelector('[data-testid="drill-redone"]')?.textContent).toContain("Your Aff 2AR — redone (recorded)");
    const watch = Array.from(card.querySelectorAll("a")).find((el) => el.textContent?.includes("Watch round"));
    expect(watch?.getAttribute("href")).toBe("/videos/watch/HXGNNhOxrBw");
  });

  it("records Debater Level XP once for a redo recorded on the video page", async () => {
    window.localStorage.removeItem("rebuttalDrillPaidRedos");
    const recordActivity = vi.fn();
    const redone = drill({ aff: { side: "aff", person: viewer, submitted: true, recorded: true, text: null, coachLeft: 3 } });
    mounted = await mount(createElement(RebuttalPlaylistsPanel, { loadBoard: async () => board([redone]), recordActivity }));
    expect(recordActivity).toHaveBeenCalledWith("rebuttal_redo", 1);
    await mounted.unmount();
    mounted = await mount(createElement(RebuttalPlaylistsPanel, { loadBoard: async () => board([redone]), recordActivity }));
    expect(recordActivity.mock.calls.filter(([kind]) => kind === "rebuttal_redo")).toHaveLength(1);
  });

  it("builds the video page link", () => {
    expect(drillVideoHref({ id: "a b", videoId: "v1" }, true)).toBe("/videos/watch/v1?redo=a%20b");
    expect(drillVideoHref({ id: "a", videoId: "v1" }, false)).toBe("/videos/watch/v1");
  });
});
