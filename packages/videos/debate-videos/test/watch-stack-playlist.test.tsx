// @vitest-environment jsdom
/**
 * @fileoverview The watch page's stack playlist: what each member is labelled
 * (Round, Analysis, Part 2, the speech an upload names), which entry is the
 * current one, and when the playlist is not shown at all.
 */

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createElement } from "react";
import type { VideoType } from "../src/types/videos";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: unknown }) => createElement("a", { href, ...props }, children as never),
}));

const { WatchStackPlaylist, stackMemberLabel } = await import("../src/components/videos/watch/WatchStackPlaylist");
const { mount } = await import("./helpers/mount");

function video(id: string, title: string, over: Partial<Record<number, unknown>> = {}): VideoType {
  const tuple: unknown[] = [id, title, "2025-03-01", "Debate Archive", 1000, "", 4, "Shirley", "Finals", "Emory GS", "Kansas LS", null, null, null, null, null, null, 2025];
  for (const [index, value] of Object.entries(over)) tuple[Number(index)] = value;
  return tuple as VideoType;
}

const round = video("round000001", "2025 Shirley - Finals - Emory GS vs Kansas LS");
const analysis = video(
  "analysis001",
  "2025 Shirley Finals Emory GS vs Kansas LS Round Analysis Infographic",
  { 6: "Round Analysis", 7: null, 8: null, 9: null, 10: null },
);
const part2 = video("partpart002", "2025 Shirley - Finals - Emory GS vs Kansas LS - Part 2");
const lecture = video("lecture0001", "How to debate", { 6: "Lecture", 7: null, 8: null, 9: null, 10: null });

afterEach(() => {
  document.body.innerHTML = "";
});

describe("stackMemberLabel", () => {
  it("is 'Round' for the round itself", () => {
    expect(stackMemberLabel(round)).toBe("Round");
  });

  it("spells the variant segment in words", () => {
    expect(stackMemberLabel(analysis)).toBe("Analysis");
    expect(stackMemberLabel(part2)).toBe("Part 2");
  });

  it("names the speech an upload of the round's title mentions", () => {
    const upload = video("speech00001", "2025 Shirley - Finals - Emory GS vs Kansas LS - 2NR");
    expect(stackMemberLabel(upload)).toBe("2NR");
  });

  it("has no label for a video that is not filed as a round", () => {
    expect(stackMemberLabel(lecture)).toBeNull();
  });
});

describe("WatchStackPlaylist", () => {
  it("renders nothing for a stack of one or none", async () => {
    expect((await mount(createElement(WatchStackPlaylist, { current: round, stack: [round] }))).container.innerHTML).toBe("");
    expect((await mount(createElement(WatchStackPlaylist, { current: round, stack: [] }))).container.innerHTML).toBe("");
  });

  it("lists every member in order with its position, link, thumbnail and label", async () => {
    const { container } = await mount(createElement(WatchStackPlaylist, { current: analysis, stack: [round, analysis, part2] }));
    expect(container.querySelector("h2")!.textContent).toBe("Playlist");
    expect(container.textContent).toContain("2 / 3");

    const links = Array.from(container.querySelectorAll("a"));
    expect(links).toHaveLength(3);
    expect(links[0].getAttribute("href")).toBe("/cpd25/shirley/finals/emory-gs-kansas-ls");
    expect(links[1].getAttribute("href")).toMatch(/\/analysis$/);
    expect(links[2].getAttribute("href")).toBe("/cpd25/shirley/finals/emory-gs-kansas-ls/part-2");
    expect(links[0].querySelector("img")!.getAttribute("src")).toBe("https://i.ytimg.com/vi/round000001/mqdefault.jpg");

    expect(links.map((a) => a.getAttribute("aria-current"))).toEqual([null, "page", null]);
    expect(links[1].textContent!.startsWith("▶")).toBe(true);
    expect(links[0].textContent!.startsWith("1")).toBe(true);
    expect(links[2].textContent!.startsWith("3")).toBe(true);
    expect(links[0].textContent).toContain("Round · Debate Archive");
    expect(links[1].textContent).toContain("Analysis · Debate Archive");
    expect(links[2].textContent).toContain("Part 2 · Debate Archive");
  });

  it("shows only the channel for a member with no round label", async () => {
    const { container } = await mount(createElement(WatchStackPlaylist, { current: round, stack: [round, lecture] }));
    const last = container.querySelectorAll("a")[1];
    expect(last.textContent).toContain("Debate Archive");
    expect(last.textContent).not.toContain("·");
  });

  it("shows the stack size when the current video is not in it", async () => {
    const outsider = video("outsider001", "Elsewhere");
    const { container } = await mount(createElement(WatchStackPlaylist, { current: outsider, stack: [round, analysis] }));
    expect(container.querySelector("h2 + span")!.textContent).toBe("2");
    expect(container.querySelector("[aria-current]")).toBeNull();
  });
});
