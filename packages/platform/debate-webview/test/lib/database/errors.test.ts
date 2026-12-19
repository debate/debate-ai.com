import { describe, expect, it, vi } from "vite-plus/test";
import { describeError, isD1Overloaded, isD1Transient, retryD1Transient } from "../../../src/lib/database/errors";

/**
 * A stand-in for Drizzle's `DrizzleQueryError`: its own message names only the
 * SQL, and the driver's real complaint hangs off `cause`. This is the shape
 * that made a production 500 unreadable — the Workers log showed the wrapper's
 * message and a stack, and nothing about the missing table underneath.
 */
function drizzleQueryError(query: string, cause: unknown): Error {
  return new Error(`Failed query: ${query}\nparams: `, { cause });
}

describe("describeError", () => {
  it("keeps the driver's message that Drizzle's wrapper hides", () => {
    const error = drizzleQueryError(
      'select "video_id" from "youtube_video_exclusions"',
      new Error("D1_ERROR: no such table: youtube_video_exclusions: SQLITE_ERROR"),
    );

    const described = describeError(error);

    expect(described).toContain("youtube_video_exclusions");
    expect(described).toContain("no such table");
    expect(described).toContain("Failed query");
  });

  it("folds newlines so a log line and an admin toast stay on one line", () => {
    expect(describeError(new Error("first\n  second"))).toBe("first second");
  });

  it("walks a nested cause chain", () => {
    const error = new Error("outer", { cause: new Error("middle", { cause: new Error("inner") }) });

    expect(describeError(error)).toBe("outer | middle | inner");
  });

  it("does not repeat a cause that restates its wrapper", () => {
    const error = new Error("same", { cause: new Error("same") });

    expect(describeError(error)).toBe("same");
  });

  it("stops rather than looping on a circular cause chain", () => {
    const error = new Error("looping") as Error & { cause?: unknown };
    error.cause = error;

    expect(describeError(error)).toBe("looping");
  });

  it("handles values that were thrown but are not Errors", () => {
    expect(describeError("plain string")).toBe("plain string");
    expect(describeError({ message: "object with a message" })).toBe("object with a message");
    expect(describeError(null)).toBe("Unknown error");
    expect(describeError(undefined)).toBe("Unknown error");
  });
});

describe("isD1Overloaded", () => {
  it("finds D1's overload message under Drizzle's wrapper", () => {
    const error = drizzleQueryError(
      "SELECT count(*) FROM sqlite_master WHERE name = 'debate_cards_fts_state'",
      new Error("D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window"),
    );
    expect(isD1Overloaded(error)).toBe(true);
  });

  it("is false for other failures", () => {
    expect(isD1Overloaded(new Error("D1_ERROR: no such table: debate_cards"))).toBe(false);
    expect(isD1Overloaded(undefined)).toBe(false);
  });
});

describe("isD1Transient", () => {
  it("recognises D1's reset and connection faults through Drizzle's wrapper", () => {
    for (const message of [
      "D1_ERROR: Network connection lost.",
      "D1_ERROR: internal error; reference = 1b2c3d",
      "D1 DB storage operation exceeded timeout which caused object to be reset.",
      "D1 DB's isolate was reset because its code was updated.",
    ]) {
      expect(isD1Transient(drizzleQueryError('select * from "session"', new Error(message)))).toBe(true);
    }
  });

  it("leaves overload and query errors to their own handling", () => {
    expect(isD1Transient(new Error("D1 DB is overloaded. Too many resources consumed within a 10 second window"))).toBe(false);
    expect(isD1Transient(new Error("D1_ERROR: no such column: impersonated_by"))).toBe(false);
    expect(isD1Transient(new Error("D1_ERROR: UNIQUE constraint failed: session.token"))).toBe(false);
  });
});

describe("retryD1Transient", () => {
  const lost = () =>
    drizzleQueryError(
      'update "youtube_channels" set "last_checked_at" = ? where "youtube_channels"."id" = ?',
      new Error("D1_ERROR: Network connection lost"),
    );

  it("retries a dropped connection until the statement succeeds", async () => {
    const operation = vi.fn().mockRejectedValueOnce(lost()).mockResolvedValueOnce("ok");
    await expect(retryD1Transient(operation, { delayMs: 0 })).resolves.toBe("ok");
    expect(operation).toHaveBeenCalledTimes(2);
  });

  it("gives up after the last attempt", async () => {
    const operation = vi.fn().mockRejectedValue(lost());
    await expect(retryD1Transient(operation, { attempts: 3, delayMs: 0 })).rejects.toThrow(/Failed query/);
    expect(operation).toHaveBeenCalledTimes(3);
  });

  it("does not retry overload or query errors", async () => {
    const overloaded = vi.fn().mockRejectedValue(new Error("D1 DB is overloaded. Too many resources consumed"));
    await expect(retryD1Transient(overloaded, { delayMs: 0 })).rejects.toThrow(/overloaded/);
    expect(overloaded).toHaveBeenCalledTimes(1);

    const bad = vi.fn().mockRejectedValue(new Error("D1_ERROR: no such column: x"));
    await expect(retryD1Transient(bad, { delayMs: 0 })).rejects.toThrow(/no such column/);
    expect(bad).toHaveBeenCalledTimes(1);
  });
});
