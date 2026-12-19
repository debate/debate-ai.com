/**
 * @fileoverview NSDA topics page scrape → potential pairs + announce dates →
 * LLM extract → catalog diff.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vite-plus/test";
import type { DebateTopicYear } from "@debate-ai/rankings/src/topics/debate-topics";
import {
  NSDA_TOPICS_URL,
  checkNsdaTopicsAgainstCatalog,
  extractNsdaTopicsPageText,
  fetchNsdaTopicsHtml,
  nsdaAnnounceForCycle,
  parseNsdaPotentialTopics,
} from "../nsda-topics-check";

const fixtureHtml = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "fixtures/nsda-topics.html"),
  "utf8",
);

const year2027: DebateTopicYear = {
  year: 2027,
  policy_topic_name: "Health",
  policy_topic:
    "The United States federal government should establish national health insurance in the United States.",
  ld_topics: [
    {
      start_month: "November",
      topic_name: "De-Extinction",
      topic: "Resolved: De-extinction is unethical.",
    },
  ],
  pf_topics: [
    {
      start_month: "November",
      topic_name: "TPNW",
      topic:
        "Resolved: European members of the North Atlantic Treaty Organization should ratify the Treaty on the Prohibition of Nuclear Weapons.",
    },
  ],
};

describe("extractNsdaTopicsPageText", () => {
  it("reads Current Topics prose from the fixture HTML", () => {
    const { text, warnings } = extractNsdaTopicsPageText(fixtureHtml);
    expect(text.toLowerCase()).toContain("current topics");
    expect(text).toMatch(/De-extinction is unethical/i);
    expect(text).toMatch(/Lincoln-Douglas/i);
    expect(text).toMatch(/Public Forum/i);
    expect(text).toMatch(/national health insurance/i);
    expect(text).toMatch(/Potential Topics/i);
    expect(text.length).toBeGreaterThan(200);
    expect(warnings.every((w) => !/empty HTML/i.test(w))).toBe(true);
  });

  it("falls back when the page has no entry-content wrapper", () => {
    const html = `<html><body><h2>Current Topics</h2><p>Resolved: A lonely topic.</p><h2>Past Topics</h2></body></html>`;
    const { text, warnings } = extractNsdaTopicsPageText(html);
    expect(text).toMatch(/lonely topic/i);
    expect(warnings.some((w) => /entry-content/i.test(w))).toBe(true);
  });

  it("warns on empty HTML", () => {
    const { text, warnings } = extractNsdaTopicsPageText("   ");
    expect(text).toBe("");
    expect(warnings[0]).toMatch(/empty HTML/i);
  });
});

describe("nsdaAnnounceForCycle", () => {
  it("maps LD/PF cycles to the Topic Release Schedule", () => {
    expect(nsdaAnnounceForCycle({ format: "ld", cycle: "nov-dec", seasonEndYear: 2027 })).toEqual({
      announceDisplay: "October 1, 2026 · 9:00 a.m. CT",
      announceAtIso: "2026-10-01T15:00:00.000Z",
    });
    expect(nsdaAnnounceForCycle({ format: "pf", cycle: "feb", seasonEndYear: 2027 })?.announceDisplay).toBe(
      "January 1, 2027 · 9:00 a.m. CT",
    );
    expect(nsdaAnnounceForCycle({ format: "ld", cycle: "jan-feb", seasonEndYear: 2027 })?.announceDisplay).toBe(
      "December 1, 2026 · 9:00 a.m. CT",
    );
    expect(nsdaAnnounceForCycle({ format: "pf", cycle: "nationals", seasonEndYear: 2027 })?.announceDisplay).toBe(
      "May 1, 2027 · 9:00 a.m. CT",
    );
  });
});

describe("parseNsdaPotentialTopics", () => {
  it("extracts LD and PF voting pairs with announce dates from the fixture", () => {
    const { text } = extractNsdaTopicsPageText(fixtureHtml);
    const potentials = parseNsdaPotentialTopics(text);
    expect(potentials.length).toBeGreaterThanOrEqual(20);

    const ldSep = potentials.filter((p) => p.format === "ld" && p.cycle === "sep-oct");
    expect(ldSep).toHaveLength(2);
    expect(ldSep[0]?.topic).toMatch(/Outer space colonization/i);
    expect(ldSep[0]?.announceDisplay).toBe("August 1, 2026 · 9:00 a.m. CT");
    expect(ldSep[1]?.topic).toMatch(/wild animals in zoos/i);

    const pfJan = potentials.filter((p) => p.format === "pf" && p.cycle === "jan");
    expect(pfJan).toHaveLength(2);
    expect(pfJan[0]?.announceDisplay).toBe("December 1, 2026 · 9:00 a.m. CT");

    const pfFeb = potentials.filter((p) => p.format === "pf" && p.cycle === "feb");
    expect(pfFeb[0]?.announceDisplay).toBe("January 1, 2027 · 9:00 a.m. CT");
  });
});

describe("fetchNsdaTopicsHtml", () => {
  it("requests the official URL with a generic User-Agent", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe(NSDA_TOPICS_URL);
      expect(init?.headers).toMatchObject({
        "User-Agent": expect.stringContaining("debate-ai-topics-check"),
      });
      return new Response("<html><body>ok</body></html>", { status: 200 });
    });
    const html = await fetchNsdaTopicsHtml({ fetchImpl: fetchImpl as typeof fetch });
    expect(html).toContain("ok");
  });

  it("throws on non-OK responses", async () => {
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 503 }));
    await expect(fetchNsdaTopicsHtml({ fetchImpl: fetchImpl as typeof fetch })).rejects.toThrow(/HTTP 503/);
  });
});

describe("checkNsdaTopicsAgainstCatalog", () => {
  it("extracts via the model, keeps new catalog topics, and returns potential pairs", async () => {
    let lastPrompt = "";
    const chat = vi.fn(async (opts: { messages: Array<{ content: string }> }) => {
      lastPrompt = opts.messages[0]?.content ?? "";
      return {
        text: JSON.stringify({
          candidates: [
            {
              year: 2027,
              format: "ld",
              topic: "Resolved: De-extinction is unethical.",
              start_month: "November",
              topic_name: "De-Extinction",
            },
            {
              year: 2027,
              format: "ld",
              topic:
                "Resolved: The use of artificial intelligence for offensive military operations is immoral.",
              start_month: "January",
              topic_name: "AI Warfare",
            },
            {
              year: 2027,
              format: "policy",
              topic:
                "Resolved: The United States federal government should establish national health insurance in the United States.",
              topic_name: "Health",
            },
          ],
        }),
      };
    });

    const result = await checkNsdaTopicsAgainstCatalog({
      existing: [year2027],
      keys: [{ provider: "openrouter", key: "sk-or-test", own: false }],
      chat: chat as never,
      html: fixtureHtml,
    });

    expect(chat).toHaveBeenCalled();
    expect(lastPrompt).toMatch(/De-extinction is unethical/i);
    expect(result.extractedCount).toBe(3);
    expect(result.matchedCount).toBe(2);
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]?.topic_name).toBe("AI Warfare");
    expect(result.candidates[0]?.sourceUrl).toBe(NSDA_TOPICS_URL);
    expect(result.potentialTopics.length).toBeGreaterThanOrEqual(20);
    expect(result.potentialTopics.some((p) => /universal basic income/i.test(p.topic))).toBe(true);
    expect(result.sourceUrl).toBe(NSDA_TOPICS_URL);
    expect(result.pageTextChars).toBeGreaterThan(0);
  });

  it("still returns potential topics when no AI keys are configured", async () => {
    const result = await checkNsdaTopicsAgainstCatalog({
      existing: [],
      keys: [],
      html: fixtureHtml,
    });
    expect(result.candidates).toEqual([]);
    expect(result.potentialTopics.length).toBeGreaterThan(0);
    expect(result.warnings.some((w) => /not configured/i.test(w))).toBe(true);
  });

  it("throws when the page has no readable text", async () => {
    await expect(
      checkNsdaTopicsAgainstCatalog({
        existing: [],
        keys: [{ provider: "openrouter", key: "sk-or-test", own: false }],
        html: "<html><body></body></html>",
      }),
    ).rejects.toThrow(/Could not read topic text/i);
  });
});
