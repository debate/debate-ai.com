// @vitest-environment jsdom
/**
 * @fileoverview Render tests for the redo's microphone recorder: unsupported
 * browsers, denied microphones, a take recorded against the speech time
 * (including going over), re-recording, and releasing the microphone.
 */

import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { RedoRecorder, formatClock } from "../../src/rebuttal-redos/ui/RedoRecorder";
import { button } from "../helpers/dom";
import { FakeMediaRecorder, installMicrophone, type MicrophoneFake } from "../helpers/media-recorder";
import { click, mount, type Mounted } from "../helpers/mount";

let mounted: Mounted | null = null;
let mic: MicrophoneFake | null = null;
const created: string[] = [];
const revoked: string[] = [];

beforeEach(() => {
  created.length = 0;
  revoked.length = 0;
  URL.createObjectURL = () => {
    const url = `blob:take-${created.length + 1}`;
    created.push(url);
    return url;
  };
  URL.revokeObjectURL = (url: string) => {
    revoked.push(url);
  };
});

afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  mic?.restore();
  mic = null;
  vi.useRealTimers();
});

const text = () => mounted?.container.textContent ?? "";

describe("formatClock", () => {
  it("formats whole minutes and seconds, flooring fractions and clamping negatives", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(59.9)).toBe("0:59");
    expect(formatClock(65)).toBe("1:05");
    expect(formatClock(600)).toBe("10:00");
    expect(formatClock(-12)).toBe("0:00");
  });
});

describe("RedoRecorder", () => {
  it("tells the debater to write an outline when the browser can't record", async () => {
    mounted = await mount(createElement(RedoRecorder, { timeLimitSeconds: 120, onRecorded: vi.fn() }));
    expect(text()).toContain("This browser can't record audio");
    expect(mounted.container.querySelector("button")).toBeNull();
  });

  it("explains a blocked microphone and leaves the recorder usable", async () => {
    mic = installMicrophone(vi, { denied: true });
    const onRecorded = vi.fn();
    mounted = await mount(createElement(RedoRecorder, { timeLimitSeconds: 120, onRecorded }));
    await click(button(mounted.container, "Record redo"));
    expect(mounted.container.querySelector('[role="alert"]')?.textContent).toContain("Allow microphone access");
    expect(onRecorded).not.toHaveBeenCalled();
    expect(button(mounted.container, "Record redo").disabled).toBe(false);
    expect(FakeMediaRecorder.instances).toHaveLength(0);
  });

  it("records a take, hands the blob up, and previews it", async () => {
    mic = installMicrophone(vi);
    const onRecorded = vi.fn();
    mounted = await mount(createElement(RedoRecorder, { timeLimitSeconds: 125, onRecorded }));
    expect(text()).toContain("0:00 / 2:05");

    await click(button(mounted.container, "Record redo"));
    const recorder = FakeMediaRecorder.instances[0]!;
    expect(recorder.state).toBe("recording");
    expect(recorder.timeslice).toBe(1000);
    expect(recorder.options).toEqual({ mimeType: "audio/webm" });
    expect(onRecorded).toHaveBeenLastCalledWith(null);
    expect(mounted.container.querySelector("audio")).toBeNull();

    await click(button(mounted.container, "Stop"));
    expect(mic.tracks.every((track) => track.stopped)).toBe(true);
    const blob = onRecorded.mock.calls.at(-1)?.[0] as Blob;
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.size).toBe(4);
    expect(blob.type).toBe("audio/webm");
    const audio = mounted.container.querySelector("audio");
    expect(audio?.getAttribute("src")).toBe("blob:take-1");
    expect(audio?.getAttribute("aria-label")).toBe("Your recorded redo");
    expect(text()).toContain("Record again");
  });

  it("re-records: clears the earlier take, discards its preview URL and starts a fresh clock", async () => {
    mic = installMicrophone(vi);
    const onRecorded = vi.fn();
    mounted = await mount(createElement(RedoRecorder, { timeLimitSeconds: 60, onRecorded }));
    await click(button(mounted.container, "Record redo"));
    await click(button(mounted.container, "Stop"));
    onRecorded.mockClear();

    await click(button(mounted.container, "Record again"));
    expect(onRecorded).toHaveBeenCalledTimes(1);
    expect(onRecorded).toHaveBeenCalledWith(null);
    expect(revoked).toContain("blob:take-1");
    expect(mounted.container.querySelector("audio")).toBeNull();
    expect(FakeMediaRecorder.instances).toHaveLength(2);
    expect(text()).toContain("0:00 / 1:00");

    await click(button(mounted.container, "Stop"));
    expect(created).toEqual(["blob:take-1", "blob:take-2"]);
  });

  it("counts up against the speech time and flags going over without cutting the debater off", async () => {
    mic = installMicrophone(vi);
    vi.useFakeTimers();
    mounted = await mount(createElement(RedoRecorder, { timeLimitSeconds: 2, onRecorded: vi.fn() }));
    await click(button(mounted.container, "Record redo"));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(text()).toContain("0:01 / 0:02");
    expect(text()).not.toContain("over time");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(text()).toContain("0:03 / 0:02 — over time");
    expect(FakeMediaRecorder.instances[0]?.state).toBe("recording");
    expect(button(mounted.container, "Stop")).toBeTruthy();
  });

  it("stops the clock when the take ends", async () => {
    mic = installMicrophone(vi);
    vi.useFakeTimers();
    mounted = await mount(createElement(RedoRecorder, { timeLimitSeconds: 60, onRecorded: vi.fn() }));
    await click(button(mounted.container, "Record redo"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    await click(button(mounted.container, "Stop"));
    const frozen = text();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(text()).toBe(frozen);
    expect(frozen).toContain("0:03");
  });

  it("falls back to the recorder's own type, then webm, when no type is advertised", async () => {
    mic = installMicrophone(vi);
    FakeMediaRecorder.supported = [];
    const onRecorded = vi.fn();
    mounted = await mount(createElement(RedoRecorder, { timeLimitSeconds: 60, onRecorded }));
    await click(button(mounted.container, "Record redo"));
    expect(FakeMediaRecorder.instances[0]?.options).toBeUndefined();
    await click(button(mounted.container, "Stop"));
    expect((onRecorded.mock.calls.at(-1)?.[0] as Blob).type).toBe("audio/webm");
  });

  it("prefers the first supported container and ignores empty chunks", async () => {
    mic = installMicrophone(vi);
    FakeMediaRecorder.supported = ["audio/mp4", "audio/ogg"];
    FakeMediaRecorder.chunkSize = 0;
    const onRecorded = vi.fn();
    mounted = await mount(createElement(RedoRecorder, { timeLimitSeconds: 60, onRecorded }));
    await click(button(mounted.container, "Record redo"));
    expect(FakeMediaRecorder.instances[0]?.options).toEqual({ mimeType: "audio/mp4" });
    await click(button(mounted.container, "Stop"));
    const blob = onRecorded.mock.calls.at(-1)?.[0] as Blob;
    expect(blob.size).toBe(0);
    expect(blob.type).toBe("audio/mp4");
  });

  it("copes with a MediaRecorder that can't report support", async () => {
    mic = installMicrophone(vi);
    (FakeMediaRecorder as unknown as { isTypeSupported?: unknown }).isTypeSupported = undefined;
    try {
      mounted = await mount(createElement(RedoRecorder, { timeLimitSeconds: 60, onRecorded: vi.fn() }));
      await click(button(mounted.container, "Record redo"));
      expect(FakeMediaRecorder.instances[0]?.options).toBeUndefined();
    } finally {
      (FakeMediaRecorder as unknown as { isTypeSupported: unknown }).isTypeSupported = (type: string) =>
        FakeMediaRecorder.supported.includes(type);
    }
  });

  it("ignores a second Stop press that lands before the screen updates", async () => {
    mic = installMicrophone(vi);
    const onRecorded = vi.fn();
    mounted = await mount(createElement(RedoRecorder, { timeLimitSeconds: 60, onRecorded }));
    await click(button(mounted.container, "Record redo"));
    const stop = button(mounted.container, "Stop");
    await act(async () => {
      stop.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      stop.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(onRecorded.mock.calls.filter(([audio]) => audio instanceof Blob)).toHaveLength(1);
    expect(created).toEqual(["blob:take-1"]);
  });

  it("disables recording while the redo is being turned in", async () => {
    mic = installMicrophone(vi);
    mounted = await mount(createElement(RedoRecorder, { timeLimitSeconds: 60, onRecorded: vi.fn(), disabled: true }));
    expect(button(mounted.container, "Record redo").disabled).toBe(true);
  });

  it("releases the microphone and the preview when it unmounts mid-take", async () => {
    mic = installMicrophone(vi);
    vi.useFakeTimers();
    mounted = await mount(createElement(RedoRecorder, { timeLimitSeconds: 60, onRecorded: vi.fn() }));
    await click(button(mounted.container, "Record redo"));
    expect(mic.tracks[0]?.stopped).toBe(false);
    await mounted.unmount();
    mounted = null;
    expect(mic.tracks[0]?.stopped).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("revokes the last preview URL on unmount", async () => {
    mic = installMicrophone(vi);
    mounted = await mount(createElement(RedoRecorder, { timeLimitSeconds: 60, onRecorded: vi.fn() }));
    await click(button(mounted.container, "Record redo"));
    await click(button(mounted.container, "Stop"));
    await mounted.unmount();
    mounted = null;
    expect(revoked).toContain("blob:take-1");
  });
});
