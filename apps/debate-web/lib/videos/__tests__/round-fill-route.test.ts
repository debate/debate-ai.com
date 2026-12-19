/**
 * @fileoverview `/api/videos/round-fill` request parsing and wiring.
 */
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const fillRoundTitleForRequest = vi.fn();

vi.mock("@/lib/videos/round-title-fill", () => ({
  fillRoundTitleForRequest: (...args: unknown[]) => fillRoundTitleForRequest(...args),
}));

vi.mock("@/lib/judge-paradigms/tabroom", () => ({
  tabroomFetch: () => vi.fn(),
}));

const { GET, POST } = await import("@/app/api/videos/round-fill/route");

beforeEach(() => {
  fillRoundTitleForRequest.mockReset();
  fillRoundTitleForRequest.mockResolvedValue({
    fields: { tournament: "TOC", affTeam: "Harker AB", negTeam: "Westminster CD", style: 1 },
    isRound: true,
    parsed: {},
    formatInference: { style: null, confidence: "none", schools: [], formats: [] },
    site: null,
    tabroom: null,
    college: null,
    sourcesUsed: ["parse"],
    errors: {},
  });
});

describe("GET /api/videos/round-fill", () => {
  it("rejects an empty query", async () => {
    const res = await GET(new NextRequest("https://debate-ai.com/api/videos/round-fill"));
    expect(res.status).toBe(400);
    expect(fillRoundTitleForRequest).not.toHaveBeenCalled();
  });

  it("passes query fields through to the filler", async () => {
    const res = await GET(
      new NextRequest(
        "https://debate-ai.com/api/videos/round-fill?title=TOC+Finals&affTeam=Harker+AB&negTeam=Westminster+CD&style=1&seasonYear=2025",
      ),
    );
    expect(res.status).toBe(200);
    expect(fillRoundTitleForRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "TOC Finals",
        affTeam: "Harker AB",
        negTeam: "Westminster CD",
        style: 1,
        seasonYear: 2025,
      }),
      expect.objectContaining({ tabroomFetch: expect.any(Function), fetch: expect.any(Function) }),
    );
    await expect(res.json()).resolves.toMatchObject({
      fields: { tournament: "TOC" },
      sourcesUsed: ["parse"],
    });
  });
});

describe("POST /api/videos/round-fill", () => {
  it("rejects non-JSON bodies", async () => {
    const res = await POST(
      new NextRequest("https://debate-ai.com/api/videos/round-fill", {
        method: "POST",
        body: "nope",
        headers: { "content-type": "application/json" },
      }),
    );
    expect(res.status).toBe(400);
  });

  it("accepts a JSON body", async () => {
    const res = await POST(
      new NextRequest("https://debate-ai.com/api/videos/round-fill", {
        method: "POST",
        body: JSON.stringify({
          tournament: "Shirley",
          affTeam: "Michigan BS",
          negTeam: "Emory GY",
          style: 4,
        }),
        headers: { "content-type": "application/json" },
      }),
    );
    expect(res.status).toBe(200);
    expect(fillRoundTitleForRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        tournament: "Shirley",
        affTeam: "Michigan BS",
        negTeam: "Emory GY",
        style: 4,
      }),
      expect.any(Object),
    );
  });
});
