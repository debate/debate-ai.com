/** @vitest-environment jsdom */
import { describe, expect, it, vi, afterEach } from "vite-plus/test";
import {
  FEEDBACK_RECORDING_MAX_SECONDS,
  canRecordFeedbackScreen,
  feedbackRecordingExtension,
  formatFeedbackRecordingClock,
  isFeedbackRecordingContentType,
  pickFeedbackRecordingMimeType,
} from "../../src/lib/feedback/screen-recording";

afterEach(() => {
  vi.unstubAllGlobals();
  delete (navigator as { mediaDevices?: unknown }).mediaDevices;
});

describe("screen-recording helpers", () => {
  it("formats a clock and keeps the two-minute cap constant", () => {
    expect(FEEDBACK_RECORDING_MAX_SECONDS).toBe(120);
    expect(formatFeedbackRecordingClock(0)).toBe("0:00");
    expect(formatFeedbackRecordingClock(65)).toBe("1:05");
    expect(formatFeedbackRecordingClock(120)).toBe("2:00");
  });

  it("maps MIME types to file extensions", () => {
    expect(feedbackRecordingExtension("video/webm;codecs=vp9")).toBe("webm");
    expect(feedbackRecordingExtension("video/mp4")).toBe("mp4");
  });

  it("accepts video WebM/MP4 content types", () => {
    expect(isFeedbackRecordingContentType("video/webm")).toBe(true);
    expect(isFeedbackRecordingContentType("video/mp4; codecs=avc1")).toBe(true);
    expect(isFeedbackRecordingContentType("audio/webm")).toBe(false);
    expect(isFeedbackRecordingContentType(null)).toBe(false);
  });

  it("detects support from MediaRecorder and getDisplayMedia", () => {
    expect(canRecordFeedbackScreen()).toBe(false);
    vi.stubGlobal("MediaRecorder", { isTypeSupported: () => true });
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getDisplayMedia: vi.fn() },
    });
    expect(canRecordFeedbackScreen()).toBe(true);
  });

  it("picks the first supported MIME type", () => {
    vi.stubGlobal("MediaRecorder", {
      isTypeSupported: (type: string) => type === "video/webm",
    });
    expect(pickFeedbackRecordingMimeType()).toBe("video/webm");
  });
});
