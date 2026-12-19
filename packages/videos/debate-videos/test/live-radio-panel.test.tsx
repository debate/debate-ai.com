// @vitest-environment jsdom
/**
 * @fileoverview The live-round radio panel and the library's live strip:
 * every status line the panel can show, which controls it offers in which
 * state, and how the strip lists, selects and refreshes streams.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createElement } from "react";
import type { LiveRadioState } from "../src/components/videos/live/useLiveRadio";

const radioState = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("../src/components/videos/live/useLiveRadio", () => ({ useLiveRadio: () => radioState.current }));

const fetchLiveRounds = vi.hoisted(() => vi.fn());
vi.mock("@debate-ai/timer/src/recorder/live-radio", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/timer/src/recorder/live-radio")>()),
  fetchLiveRounds,
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: unknown }) => createElement("a", { href, ...props }, children as never),
}));

const { LiveRadioPanel } = await import("../src/components/videos/live/LiveRadioPanel");
const { LiveRoundsStrip, LIVE_LIST_REFRESH_MS } = await import("../src/components/videos/live/LiveRoundsStrip");
const { mount, click, flush } = await import("./helpers/mount");

const stream = (over: Record<string, unknown> = {}) => ({
  id: "s1",
  title: "Semifinal",
  aff: "Harvard AB",
  neg: "Emory CD",
  status: "live",
  onAirSpeech: null,
  durationMs: 725_000,
  tournamentName: "NDT",
  roundLevel: "Semis",
  ...over,
});
const segment = (seq: number, speech: string) => ({ seq, speech, durationMs: 1000, createdAt: "" });

function radio(over: Partial<LiveRadioState> & Record<string, unknown> = {}): LiveRadioState {
  return {
    stream: stream() as never,
    segments: [],
    playback: { state: "idle", seq: null, speech: null },
    loading: false,
    error: null,
    play: vi.fn(),
    pause: vi.fn(),
    jumpTo: vi.fn(),
    goLive: vi.fn(),
    ...over,
  } as LiveRadioState;
}

const status = (container: HTMLElement) => container.querySelector("[aria-live]")!.textContent;
const buttonByLabel = (container: HTMLElement, label: string) =>
  container.querySelector(`button[aria-label="${label}"]`) as HTMLButtonElement | null;

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("LiveRadioPanel", () => {
  const render = async (state: LiveRadioState) => {
    radioState.current = state;
    return (await mount(createElement(LiveRadioPanel, { streamId: "s1" }))).container;
  };

  it("says it is tuning in while loading", async () => {
    expect((await render(radio({ loading: true, stream: null }))).textContent).toBe("Tuning in…");
  });

  it("shows the error, or a generic not-found when there is no stream", async () => {
    expect((await render(radio({ stream: null, error: "Offline" }))).textContent).toBe("Offline");
    expect((await render(radio({ stream: null }))).textContent).toBe("Stream not found.");
  });

  it("describes a live round with no speech yet", async () => {
    const c = await render(radio());
    expect(c.textContent).toContain("Live");
    expect(c.textContent).toContain("Harvard AB");
    expect(status(c)).toBe("No speech yet — this round goes on air when the first speech starts");
    expect(buttonByLabel(c, "Play")!.disabled).toBe(false);
  });

  it("describes the speech on air and the gap between speeches", async () => {
    expect(status(await render(radio({ stream: stream({ onAirSpeech: "2AC" }) as never })))).toBe("On air now: 2AC");
    expect(status(await render(radio({ segments: [segment(0, "1AC")] })))).toBe(
      "Between speeches — press play to hear the latest speech",
    );
  });

  it("shows playing and paused speeches and the waiting / finished states", async () => {
    const speech = { seq: 1, speech: "1NC" };
    expect(status(await render(radio({ playback: { state: "playing", ...speech } })))).toBe("Playing 1NC");
    expect(status(await render(radio({ playback: { state: "paused", ...speech } })))).toBe("Paused on 1NC");
    expect(status(await render(radio({ playback: { state: "waiting", ...speech } })))).toBe("Waiting for the next speech…");
    expect(
      status(await render(radio({ stream: stream({ status: "ended" }) as never, playback: { state: "waiting", ...speech } }))),
    ).toBe("End of broadcast");
    expect(status(await render(radio({ playback: { state: "finished", ...speech } })))).toBe("End of broadcast");
  });

  it("treats an ended stream as a replay with its length, disabled until it has segments", async () => {
    const ended = stream({ status: "ended" }) as never;
    const empty = await render(radio({ stream: ended }));
    expect(empty.textContent).toContain("Replay");
    expect(status(empty)).toBe("Replay · 12:05");
    expect(buttonByLabel(empty, "Play")!.disabled).toBe(true);

    const withSegments = await render(radio({ stream: ended, segments: [segment(0, "1AC")] }));
    expect(buttonByLabel(withSegments, "Play")!.disabled).toBe(false);
  });

  it("plays and pauses through the radio controls", async () => {
    const idle = radio();
    await click(buttonByLabel(await render(idle), "Play")!);
    expect(idle.play).toHaveBeenCalledTimes(1);

    const playing = radio({ playback: { state: "playing", seq: 0, speech: "1AC" } });
    await click(buttonByLabel(await render(playing), "Pause")!);
    expect(playing.pause).toHaveBeenCalledTimes(1);
  });

  it("offers Go live only to a listener behind the newest speech", async () => {
    const segments = [segment(0, "1AC"), segment(1, "1NC")];
    const behind = radio({ segments, playback: { state: "playing", seq: 0, speech: "1AC" } });
    const c = await render(behind);
    const goLive = Array.from(c.querySelectorAll("button")).find((b) => b.textContent?.includes("Go live"))!;
    await click(goLive);
    expect(behind.goLive).toHaveBeenCalledTimes(1);

    const caughtUp = await render(radio({ segments, playback: { state: "playing", seq: 1, speech: "1NC" } }));
    expect(caughtUp.textContent).not.toContain("Go live");
    const paused = await render(radio({ segments, playback: { state: "paused", seq: 0, speech: "1AC" } }));
    expect(paused.textContent).not.toContain("Go live");
  });

  it("lists each speech once as a chapter that jumps to its first segment", async () => {
    const state = radio({ segments: [segment(0, "1AC"), segment(1, "1AC"), segment(2, "1NC")] });
    const c = await render(state);
    const chapters = Array.from(c.querySelectorAll('[aria-label="Speeches"] button'));
    expect(chapters.map((b) => b.textContent)).toEqual(["1AC", "1NC"]);
    await click(chapters[1]);
    expect(state.jumpTo).toHaveBeenCalledWith(2);
  });
});

describe("LiveRoundsStrip", () => {
  beforeEach(() => {
    fetchLiveRounds.mockReset();
    radioState.current = radio();
  });

  it("renders nothing when there are no streams", async () => {
    fetchLiveRounds.mockResolvedValue([]);
    expect((await mount(createElement(LiveRoundsStrip))).container.innerHTML).toBe("");
  });

  it("counts live streams in the heading and links each to its page", async () => {
    fetchLiveRounds.mockResolvedValue([
      stream({ id: "a b", onAirSpeech: "1AC" }),
      stream({ id: "c", status: "ended", title: "Old round" }),
    ]);
    const c = (await mount(createElement(LiveRoundsStrip))).container;
    expect(c.querySelector("h2")!.textContent).toBe("Live rounds · 1 on now");
    expect(c.textContent).toContain("On air: 1AC");
    expect(c.textContent).toContain("12:05");
    expect(c.textContent).toContain("NDT · Semis");
    expect(c.querySelector('a[aria-label="Open Semifinal"]')!.getAttribute("href")).toBe("/videos/live/a%20b");
    expect(c.querySelector('a[aria-label="Open Old round"]')).not.toBeNull();
  });

  it("calls an all-replay strip 'Round radio replays' and a between-speeches stream 'Between speeches'", async () => {
    fetchLiveRounds.mockResolvedValue([stream({ id: "a" })]);
    expect((await mount(createElement(LiveRoundsStrip))).container.textContent).toContain("Between speeches");

    fetchLiveRounds.mockResolvedValue([stream({ id: "z", status: "ended" })]);
    const c = (await mount(createElement(LiveRoundsStrip))).container;
    expect(c.querySelector("h2")!.textContent).toBe("Round radio replays");
  });

  it("opens a stream's radio panel under the row and closes it when clicked again", async () => {
    fetchLiveRounds.mockResolvedValue([stream({ id: "a" })]);
    const c = (await mount(createElement(LiveRoundsStrip))).container;
    const card = c.querySelector("button[aria-pressed]") as HTMLButtonElement;
    expect(card.getAttribute("aria-pressed")).toBe("false");
    expect(c.textContent).not.toContain("No speech yet");

    await click(card);
    expect(card.getAttribute("aria-pressed")).toBe("true");
    expect(c.textContent).toContain("No speech yet");

    await click(card);
    expect(c.textContent).not.toContain("No speech yet");
  });

  it("refreshes the list on a timer and stops after unmount", async () => {
    vi.useFakeTimers();
    fetchLiveRounds.mockResolvedValueOnce([stream({ id: "a" })]).mockResolvedValue([stream({ id: "a" }), stream({ id: "b", title: "Second" })]);
    const mounted = await mount(createElement(LiveRoundsStrip));
    expect(mounted.container.querySelectorAll("button[aria-pressed]")).toHaveLength(1);

    await flush(() => vi.advanceTimersByTimeAsync(LIVE_LIST_REFRESH_MS));
    expect(mounted.container.querySelectorAll("button[aria-pressed]")).toHaveLength(2);

    await mounted.unmount();
    const calls = fetchLiveRounds.mock.calls.length;
    await vi.advanceTimersByTimeAsync(LIVE_LIST_REFRESH_MS * 3);
    expect(fetchLiveRounds).toHaveBeenCalledTimes(calls);
  });
});
