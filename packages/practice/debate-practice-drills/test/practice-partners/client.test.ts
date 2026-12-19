/**
 * @fileoverview The Practice Partners browser client: URLs, bodies, the
 * signed-out (401) contract and the error messages a reader would see.
 */

import { describe, expect, it, vi } from "vite-plus/test";

import {
  actOnChallenge,
  createChallenge,
  fetchPracticeBoard,
  findPracticeMatch,
  savePracticeProfile,
} from "../../src/practice-partners/client";
import { DEFAULT_PRACTICE_PROFILE, type PracticeBoardResponse } from "../../src/practice-partners/types";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function stub(response: Response | (() => Response)) {
  return vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) =>
    typeof response === "function" ? response() : response,
  );
}

const BOARD: PracticeBoardResponse = {
  viewer: { id: "me", name: "Me", imageUrl: null },
  profile: null,
  challenges: [],
  openToJudge: [],
  coaching: { coaches: [], teams: [] },
};

describe("fetchPracticeBoard", () => {
  it("reads the board from the default path with no body headers", async () => {
    const fetchImpl = stub(json(BOARD));
    await expect(fetchPracticeBoard({ fetchImpl })).resolves.toEqual(BOARD);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("/api/practice-partners");
    expect(init?.headers).toEqual({});
  });

  it("honours a custom base path", async () => {
    const fetchImpl = stub(json(BOARD));
    await fetchPracticeBoard({ basePath: "/x/pp", fetchImpl });
    expect(fetchImpl.mock.calls[0]![0]).toBe("/x/pp");
  });

  it("falls back to the global fetch when none is injected", async () => {
    const original = globalThis.fetch;
    const spy = stub(json(BOARD));
    globalThis.fetch = spy as unknown as typeof fetch;
    try {
      await expect(fetchPracticeBoard()).resolves.toEqual(BOARD);
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.fetch = original;
    }
  });

  it("resolves to null when signed out instead of throwing", async () => {
    await expect(fetchPracticeBoard({ fetchImpl: stub(json({ error: "no" }, 401)) })).resolves.toBeNull();
  });

  it("throws the server's message on failure", async () => {
    await expect(fetchPracticeBoard({ fetchImpl: stub(json({ error: "Database down." }, 500)) })).rejects.toThrow(
      "Database down.",
    );
  });

  it("uses the fallback message for a non-JSON, empty or non-string error", async () => {
    const message = "Could not load the practice board.";
    await expect(
      fetchPracticeBoard({ fetchImpl: stub(new Response("<html>oops</html>", { status: 502 })) }),
    ).rejects.toThrow(message);
    await expect(fetchPracticeBoard({ fetchImpl: stub(json({ error: "" }, 500)) })).rejects.toThrow(message);
    await expect(fetchPracticeBoard({ fetchImpl: stub(json({ error: 42 }, 500)) })).rejects.toThrow(message);
    await expect(fetchPracticeBoard({ fetchImpl: stub(json(null, 500)) })).rejects.toThrow(message);
  });
});

describe("savePracticeProfile", () => {
  const profile = { ...DEFAULT_PRACTICE_PROFILE, asCompetitor: true, formats: ["pf" as const] };

  it("PUTs the profile as JSON and returns what was stored", async () => {
    const fetchImpl = stub(json(profile));
    await expect(savePracticeProfile(profile, { fetchImpl })).resolves.toEqual(profile);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("/api/practice-partners/profile");
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(init?.body as string)).toEqual(profile);
    expect(init?.headers).toEqual({ "Content-Type": "application/json" });
  });

  it("tells a signed-out reader to sign in", async () => {
    await expect(savePracticeProfile(profile, { fetchImpl: stub(json({}, 401)) })).rejects.toThrow(
      "Sign in to volunteer for practice rounds.",
    );
  });

  it("surfaces validation errors and the fallback", async () => {
    await expect(
      savePracticeProfile(profile, { fetchImpl: stub(json({ error: "Pick your experience level." }, 400)) }),
    ).rejects.toThrow("Pick your experience level.");
    await expect(savePracticeProfile(profile, { fetchImpl: stub(new Response("", { status: 500 })) })).rejects.toThrow(
      "Could not save your practice profile.",
    );
  });
});

describe("findPracticeMatch", () => {
  const match = {
    token: "tok",
    score: 80,
    label: "Great match",
    formats: ["pf"],
    styles: [],
    sharedFormats: ["pf"],
    sharedStyles: [],
    speed: "fast",
    level: "varsity",
    alsoJudges: false,
  };

  it("posts the request and unwraps the match", async () => {
    const fetchImpl = stub(json({ match }));
    await expect(findPracticeMatch({ format: "pf", exclude: ["a"] }, { fetchImpl })).resolves.toEqual(match);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("/api/practice-partners/match");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body as string)).toEqual({ format: "pf", exclude: ["a"] });
  });

  it("defaults to an empty request and resolves null when nobody is open", async () => {
    const fetchImpl = stub(json({ match: null }));
    await expect(findPracticeMatch(undefined, { fetchImpl })).resolves.toBeNull();
    expect(JSON.parse(fetchImpl.mock.calls[0]![1]?.body as string)).toEqual({});
  });

  it("throws on 401 and on server errors", async () => {
    await expect(findPracticeMatch({}, { fetchImpl: stub(json({}, 401)) })).rejects.toThrow(
      "Sign in to find a practice partner.",
    );
    await expect(findPracticeMatch({}, { fetchImpl: stub(new Response("x", { status: 500 })) })).rejects.toThrow(
      "Could not find a match right now.",
    );
  });
});

describe("createChallenge", () => {
  const created = { id: "c1" };

  it("trims the topic and message before sending", async () => {
    const fetchImpl = stub(json(created, 201));
    await expect(
      createChallenge(
        { matchToken: "tok", format: "ld", topic: "  Resolved: X  ", message: "  hi  ", proposedAt: 123 },
        { fetchImpl },
      ),
    ).resolves.toEqual(created);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("/api/practice-partners/challenges");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body as string)).toEqual({
      matchToken: "tok",
      format: "ld",
      topic: "Resolved: X",
      message: "hi",
      proposedAt: 123,
    });
  });

  it("omits an absent message", async () => {
    const fetchImpl = stub(json(created));
    await createChallenge({ opponentId: "o", format: "pf", topic: "open" }, { fetchImpl });
    expect(JSON.parse(fetchImpl.mock.calls[0]![1]?.body as string)).toEqual({
      opponentId: "o",
      format: "pf",
      topic: "open",
    });
  });

  it("throws on 401 and on rejection", async () => {
    const challenge = { opponentId: "o", format: "pf" as const, topic: "open" };
    await expect(createChallenge(challenge, { fetchImpl: stub(json({}, 401)) })).rejects.toThrow(
      "Sign in to challenge someone.",
    );
    await expect(
      createChallenge(challenge, { fetchImpl: stub(json({ error: "Too many pending challenges." }, 429)) }),
    ).rejects.toThrow("Too many pending challenges.");
    await expect(createChallenge(challenge, { fetchImpl: stub(new Response("", { status: 500 })) })).rejects.toThrow(
      "Could not send your challenge.",
    );
  });
});

describe("actOnChallenge", () => {
  it("PATCHes the action to the url-encoded challenge id", async () => {
    const fetchImpl = stub(json({ id: "a/b c" }));
    await expect(actOnChallenge("a/b c", "accept", { fetchImpl })).resolves.toEqual({ id: "a/b c" });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("/api/practice-partners/challenges/a%2Fb%20c");
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(init?.body as string)).toEqual({ action: "accept" });
  });

  it("throws on 401, conflicts and the fallback", async () => {
    await expect(actOnChallenge("c", "decline", { fetchImpl: stub(json({}, 401)) })).rejects.toThrow(
      "Sign in to answer challenges.",
    );
    await expect(
      actOnChallenge("c", "cancel", { fetchImpl: stub(json({ error: "This challenge is already closed." }, 409)) }),
    ).rejects.toThrow("This challenge is already closed.");
    await expect(actOnChallenge("c", "cancel", { fetchImpl: stub(new Response("", { status: 500 })) })).rejects.toThrow(
      "Could not update that challenge.",
    );
  });
});
