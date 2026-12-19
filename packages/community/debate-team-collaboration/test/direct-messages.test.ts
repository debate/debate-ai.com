import { describe, expect, it } from "vite-plus/test";
import {
  MAX_DIRECT_MESSAGE_LENGTH,
  normalizeDirectMessageBody,
} from "../src/lib/direct-messages";

describe("normalizeDirectMessageBody", () => {
  it("trims and accepts a normal message", () => {
    expect(normalizeDirectMessageBody("  hello  ")).toBe("hello");
  });

  it("rejects empty, non-string, and overlong bodies", () => {
    expect(normalizeDirectMessageBody("")).toBeNull();
    expect(normalizeDirectMessageBody("   ")).toBeNull();
    expect(normalizeDirectMessageBody(null)).toBeNull();
    expect(normalizeDirectMessageBody("x".repeat(MAX_DIRECT_MESSAGE_LENGTH + 1))).toBeNull();
  });

  it("accepts a body at the max length", () => {
    const body = "x".repeat(MAX_DIRECT_MESSAGE_LENGTH);
    expect(normalizeDirectMessageBody(body)).toBe(body);
  });
});
