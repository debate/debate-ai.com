import { describe, expect, it } from "vite-plus/test";
import {
  SITE_FEEDBACK_RECORDING_PREFIX,
  feedbackRecordingKey,
  isFeedbackRecordingKey,
} from "@/lib/feedback/recording-storage";

describe("feedback recording storage", () => {
  it("builds keys under site-feedback/ with a video extension", () => {
    const key = feedbackRecordingKey("video/webm;codecs=vp9");
    expect(key.startsWith(SITE_FEEDBACK_RECORDING_PREFIX)).toBe(true);
    expect(key.endsWith(".webm")).toBe(true);
    expect(isFeedbackRecordingKey(key)).toBe(true);
  });

  it("rejects keys outside the feedback prefix", () => {
    expect(isFeedbackRecordingKey("round-recordings/u1/r1/clip.webm")).toBe(false);
    expect(isFeedbackRecordingKey("site-feedback/../evil.webm")).toBe(false);
    expect(isFeedbackRecordingKey("site-feedback/ok.mp4")).toBe(true);
  });
});
