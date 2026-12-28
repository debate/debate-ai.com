import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  sendRoundInvites,
  computeAddedInviteEmails,
  describeInviteFailure,
  type RoundInviteRequest,
} from "../src/round/round-invite-client";

const REQUEST: RoundInviteRequest = {
  emails: ["a@example.com", "b@example.com"],
  tournamentName: "Blake",
  roundLevel: "Prelim 1",
  slug: "blake-prelim-1",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("sendRoundInvites", () => {
  it("POSTs the request and returns the parsed result", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ notified: ["a@example.com"], emailed: ["b@example.com"], skipped: [] }),
    })) as unknown as typeof fetch;
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendRoundInvites(REQUEST);

    // A list the server left out reads as empty.
    expect(result).toEqual({ ok: true, notified: ["a@example.com"], emailed: ["b@example.com"], skipped: [], failed: [] });
    expect(fetchMock).toHaveBeenCalledWith("/api/rounds/invite", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(REQUEST),
    });
  });

  it.each([
    [401, "signed-out"],
    [503, "busy"],
    [500, "failed"],
  ])("says why on a %i rather than throwing", async (status, reason) => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status })));

    expect(await sendRoundInvites(REQUEST)).toEqual({ ok: false, reason });
  });

  it("reports no answer when fetch itself throws", async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "error").mockImplementation(() => {});

    expect(await sendRoundInvites(REQUEST)).toEqual({ ok: false, reason: "no-answer" });
  });
});

describe("describeInviteFailure", () => {
  it("asks for sign-in only when signed out, and doesn't claim nothing was sent when no answer came", () => {
    expect(describeInviteFailure("signed-out")).toContain("Sign in");
    expect(describeInviteFailure("busy")).toContain("busy");
    expect(describeInviteFailure("failed")).toContain("weren't sent");
    expect(describeInviteFailure("no-answer")).toContain("may not have been sent");
  });
});

describe("computeAddedInviteEmails", () => {
  it("returns only emails present in nextEmails but not previousEmails", () => {
    const added = computeAddedInviteEmails(
      ["a@example.com", "b@example.com"],
      ["a@example.com", "b@example.com", "c@example.com"],
    );
    expect(added).toEqual(["c@example.com"]);
  });

  it("returns an empty array when nothing new was added", () => {
    const added = computeAddedInviteEmails(
      ["a@example.com", "b@example.com"],
      ["b@example.com", "a@example.com"],
    );
    expect(added).toEqual([]);
  });

  it("is case-insensitive when comparing against previousEmails", () => {
    const added = computeAddedInviteEmails(
      ["A@Example.com"],
      ["a@example.com", "new@example.com"],
    );
    expect(added).toEqual(["new@example.com"]);
  });

  it("ignores blank/whitespace-only entries in both lists", () => {
    const added = computeAddedInviteEmails(
      ["a@example.com", "", "   "],
      ["a@example.com", "", "  ", "b@example.com"],
    );
    expect(added).toEqual(["b@example.com"]);
  });

  it("dedupes nextEmails, keeping the first-seen casing", () => {
    const added = computeAddedInviteEmails(
      [],
      ["New@Example.com", "new@example.com", " new@example.com "],
    );
    expect(added).toEqual(["New@Example.com"]);
  });

  it("trims surrounding whitespace from a returned added email", () => {
    const added = computeAddedInviteEmails([], ["  new@example.com  "]);
    expect(added).toEqual(["new@example.com"]);
  });

  it("returns an empty array when both lists are empty", () => {
    expect(computeAddedInviteEmails([], [])).toEqual([]);
  });
});
