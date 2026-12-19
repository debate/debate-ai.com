import { describe, expect, it } from "vite-plus/test";
import {
  describeFeedbackWait,
  MAX_FEEDBACK_LENGTH,
  parseFeedback,
} from "../../src/lib/feedback/feedback";

describe("parseFeedback", () => {
  it("trims and lowercases the email and keeps a same-site page", () => {
    expect(parseFeedback({ email: " A@B.co ", message: " hi ", page: "/settings" })).toEqual({
      ok: true,
      value: { email: "a@b.co", message: "hi", type: "feedback", page: "/settings" },
    });
  });

  it("allows a missing email so the route can fill a signed-in account address", () => {
    expect(parseFeedback({ message: "hi" })).toEqual({
      ok: true,
      value: { email: null, message: "hi", type: "feedback", page: null },
    });
  });

  it("keeps a valid type and defaults a missing one to feedback", () => {
    expect(parseFeedback({ email: "a@b.co", message: "hi", type: "tech_error" })).toEqual({
      ok: true,
      value: { email: "a@b.co", message: "hi", type: "tech_error", page: null },
    });
    const missing = parseFeedback({ email: "a@b.co", message: "hi" });
    expect(missing.ok && missing.value.type).toBe("feedback");
  });

  it("rejects an unknown type", () => {
    expect(parseFeedback({ email: "a@b.co", message: "hi", type: "other" }).ok).toBe(false);
  });

  it("drops an off-site page", () => {
    const parsed = parseFeedback({ email: "a@b.co", message: "hi", page: "//evil.example" });
    expect(parsed.ok && parsed.value.page).toBeNull();
  });

  it("rejects a bad email, an empty message and an oversized one", () => {
    expect(parseFeedback({ email: "nope", message: "hi" }).ok).toBe(false);
    expect(parseFeedback({ email: "a@b.co", message: "" }).ok).toBe(false);
    expect(parseFeedback({ email: "a@b.co", message: "x".repeat(MAX_FEEDBACK_LENGTH + 1) }).ok).toBe(false);
    expect(parseFeedback({ email: "a@b.co", message: "x".repeat(MAX_FEEDBACK_LENGTH) }).ok).toBe(true);
  });
});

describe("describeFeedbackWait", () => {
  it("rounds up to minutes", () => {
    expect(describeFeedbackWait(3600)).toBe("in 1 hour");
    expect(describeFeedbackWait(30)).toBe("in a minute");
    expect(describeFeedbackWait(601)).toBe("in 11 minutes");
  });
});
