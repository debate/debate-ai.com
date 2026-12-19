/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { act } from "react";

import { useFeedbackScreenRecording } from "../../src/lib/feedback/useFeedbackScreenRecording";
import { FEEDBACK_RECORDING_MAX_SECONDS } from "../../src/lib/feedback/screen-recording";
import { renderHook } from "../helpers/render-hook";

class FakeRecorder {
  static instances: FakeRecorder[] = [];
  state: "inactive" | "recording" = "inactive";
  mimeType = "video/webm";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void | Promise<void>) | null = null;
  constructor(
    public stream: MediaStream,
    public options: unknown,
  ) {
    FakeRecorder.instances.push(this);
  }
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob([new Uint8Array(32)], { type: "video/webm" }) });
    void this.onstop?.();
  }
}

function makeStream() {
  const stop = vi.fn();
  const track = {
    stop,
    addEventListener: vi.fn(),
  };
  return {
    stream: {
      getTracks: () => [track],
      getVideoTracks: () => [track],
    } as unknown as MediaStream,
    stop,
  };
}

function stubDisplayMedia(impl: () => Promise<MediaStream>) {
  const getDisplayMedia = vi.fn(impl);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getDisplayMedia },
  });
  return getDisplayMedia;
}

beforeEach(() => {
  FakeRecorder.instances = [];
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  vi.useFakeTimers();
});

afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete (navigator as { mediaDevices?: unknown }).mediaDevices;
});

describe("useFeedbackScreenRecording", () => {
  it("starts, auto-stops at two minutes, and exposes a ready blob", async () => {
    const { stream } = makeStream();
    stubDisplayMedia(async () => stream);
    const hook = await renderHook(({ active }: { active: boolean }) => useFeedbackScreenRecording(active), {
      active: true,
    });
    expect(hook.result.current.supported).toBe(true);

    await act(async () => {
      await hook.result.current.start();
    });
    expect(hook.result.current.phase).toBe("recording");
    expect(FakeRecorder.instances).toHaveLength(1);

    await act(async () => {
      vi.advanceTimersByTime(FEEDBACK_RECORDING_MAX_SECONDS * 1000);
    });
    expect(hook.result.current.phase).toBe("ready");
    expect(hook.result.current.blob).toBeTruthy();
    expect(hook.result.current.blob!.size).toBeGreaterThan(0);
    await hook.unmount();
  });

  it("stops manually and discards the draft", async () => {
    const { stream, stop } = makeStream();
    stubDisplayMedia(async () => stream);
    const hook = await renderHook(({ active }: { active: boolean }) => useFeedbackScreenRecording(active), {
      active: true,
    });
    await act(async () => {
      await hook.result.current.start();
    });
    await act(async () => {
      hook.result.current.stop();
    });
    expect(hook.result.current.phase).toBe("ready");

    await act(async () => {
      hook.result.current.discard();
    });
    expect(hook.result.current.phase).toBe("idle");
    expect(hook.result.current.blob).toBeNull();
    expect(stop).toHaveBeenCalled();
    await hook.unmount();
  });

  it("clears capture when the dialog becomes inactive", async () => {
    const { stream, stop } = makeStream();
    stubDisplayMedia(async () => stream);
    const hook = await renderHook(({ active }: { active: boolean }) => useFeedbackScreenRecording(active), {
      active: true,
    });
    await act(async () => {
      await hook.result.current.start();
    });
    expect(hook.result.current.phase).toBe("recording");
    await hook.rerender({ active: false });
    expect(hook.result.current.phase).toBe("idle");
    expect(hook.result.current.blob).toBeNull();
    expect(stop).toHaveBeenCalled();
    await hook.unmount();
  });
});
