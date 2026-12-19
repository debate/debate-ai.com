/**
 * @fileoverview Pure topic-discovery helpers: normalize/dedupe, parse LLM
 * JSON, merge approve into a year payload. Network/LLM calls are stubbed.
 */
import { describe, expect, it, vi } from "vite-plus/test";
import type { DebateTopicYear } from "@debate-ai/rankings/src/topics/debate-topics";
import type { QwkSearchClient } from "@/lib/qwksearch/api-client";
import {
  applyApprovedTopicCandidates,
  discoverNewTopics,
  filterNewCandidates,
  mergeTopicCandidatesIntoYear,
  normalizeTopicText,
  parseTopicCandidatesReply,
  sanitizeApproveCandidate,
  topicCandidateId,
  type TopicCandidate,
} from "../topic-discovery";

const year2027: DebateTopicYear = {
  year: 2027,
  policy_topic_name: "Health",
  policy_topic: "The United States federal government should establish national health insurance in the United States.",
  ndt_topic_name: "Arms",
  ndt_topic: "The United States federal government should substantially reduce arms transfers.",
  ld_topics: [
    {
      start_month: "September",
      topic_name: "Space",
      topic: "Resolved: Outer space colonization is a moral imperative.",
    },
  ],
  pf_topics: [
    {
      start_month: "September",
      topic_name: "Data Centers",
      topic: "Resolved: The United States federal government should enact a moratorium on hyperscale data center construction.",
    },
  ],
};

describe("normalizeTopicText", () => {
  it("strips Resolved: and punctuation so near-duplicates match", () => {
    expect(normalizeTopicText("Resolved: Outer space colonization is a moral imperative.")).toBe(
      normalizeTopicText("outer space colonization is a moral imperative"),
    );
  });
});

describe("topicCandidateId", () => {
  it("is stable for the same year/format/month/topic", () => {
    const a = topicCandidateId({ year: 2027, format: "ld", topic: "Resolved: X.", start_month: "January" });
    const b = topicCandidateId({ year: 2027, format: "ld", topic: "x", start_month: "January" });
    expect(a).toBe(b);
    expect(a).toMatch(/^tc_/);
  });
});

describe("parseTopicCandidatesReply", () => {
  it("reads a bare JSON object and fenced JSON", () => {
    const bare = parseTopicCandidatesReply(
      JSON.stringify({
        candidates: [
          {
            year: 2027,
            format: "ld",
            topic: "Resolved: De-extinction is unethical.",
            topic_name: "De-Extinction",
            start_month: "November",
          },
        ],
      }),
    );
    expect(bare).toHaveLength(1);
    expect(bare[0]).toMatchObject({ format: "ld", year: 2027, start_month: "November" });

    const fenced = parseTopicCandidatesReply(
      '```json\n{"candidates":[{"year":2028,"format":"policy","topic":"Resolved: Foo."}]}\n```',
    );
    expect(fenced[0]?.format).toBe("policy");
  });

  it("drops malformed rows", () => {
    expect(parseTopicCandidatesReply('{"candidates":[{"format":"ld","topic":"x"}]}')).toEqual([]);
    expect(parseTopicCandidatesReply("not json")).toEqual([]);
  });
});

describe("filterNewCandidates", () => {
  it("removes topics the catalog already has", () => {
    const candidates: TopicCandidate[] = [
      {
        id: "1",
        year: 2027,
        format: "ld",
        topic: "Resolved: Outer space colonization is a moral imperative.",
      },
      {
        id: "2",
        year: 2027,
        format: "ld",
        topic: "Resolved: De-extinction is unethical.",
        start_month: "November",
      },
    ];
    const kept = filterNewCandidates(candidates, [year2027]);
    expect(kept).toHaveLength(1);
    expect(kept[0]?.topic).toMatch(/De-extinction/i);
  });
});

describe("mergeTopicCandidatesIntoYear / applyApprovedTopicCandidates", () => {
  it("appends seasonal LD/PF and sets yearly policy/college slots", () => {
    const merged = mergeTopicCandidatesIntoYear(year2027, 2027, [
      {
        id: "a",
        year: 2027,
        format: "ld",
        topic: "Resolved: De-extinction is unethical.",
        topic_name: "De-Extinction",
        start_month: "November",
      },
      {
        id: "b",
        year: 2027,
        format: "policy",
        topic: "Resolved: New policy topic.",
        topic_name: "New Policy",
      },
      {
        id: "c",
        year: 2027,
        format: "college",
        topic: "Resolved: New NDT topic.",
        topic_name: "New NDT",
      },
    ]);
    expect(merged.ld_topics?.map((t) => t.start_month)).toEqual(["September", "November"]);
    expect(merged.policy_topic).toBe("Resolved: New policy topic.");
    expect(merged.ndt_topic_name).toBe("New NDT");
    expect(merged.ld_topic).toBeUndefined();
  });

  it("creates a missing year and sorts seasons newest-first", () => {
    const updated = applyApprovedTopicCandidates([year2027], [
      {
        id: "x",
        year: 2028,
        format: "pf",
        topic: "Resolved: A new PF topic.",
        start_month: "September",
      },
    ]);
    expect(updated.map((y) => y.year)).toEqual([2028, 2027]);
    expect(updated[0]?.pf_topics?.[0]?.topic).toMatch(/new PF/i);
  });
});

describe("sanitizeApproveCandidate", () => {
  it("recomputes id and trims fields", () => {
    const c = sanitizeApproveCandidate({
      year: "2027",
      format: "pf",
      topic: "  Resolved: Housing.  ",
      topic_name: " Housing ",
      start_month: " March ",
    });
    expect(c).toMatchObject({ year: 2027, format: "pf", topic_name: "Housing", start_month: "March" });
    expect(c?.id).toBe(topicCandidateId({ year: 2027, format: "pf", topic: "Resolved: Housing.", start_month: "March" }));
    expect(sanitizeApproveCandidate({ format: "ld" })).toBeNull();
  });
});

describe("discoverNewTopics", () => {
  it("searches, asks the model, and filters against existing topics", async () => {
    const qwk: QwkSearchClient = {
      search: vi.fn(async () => [
        { title: "NSDA Topics", url: "https://example.com/ld", content: "November LD: De-extinction is unethical." },
      ]),
      article: vi.fn(async () => null),
    };
    const chat = vi.fn(async () => ({
      text: JSON.stringify({
        candidates: [
          {
            year: 2027,
            format: "ld",
            topic: "Resolved: Outer space colonization is a moral imperative.",
          },
          {
            year: 2027,
            format: "ld",
            topic: "Resolved: De-extinction is unethical.",
            start_month: "November",
            topic_name: "De-Extinction",
          },
        ],
      }),
    }));

    const result = await discoverNewTopics({
      existing: [year2027],
      qwk,
      keys: [{ provider: "openrouter", key: "sk-or-test", own: false }],
      chat: chat as never,
    });

    expect(qwk.search).toHaveBeenCalled();
    expect(chat).toHaveBeenCalled();
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]?.topic_name).toBe("De-Extinction");
  });

  it("throws when no AI keys are configured", async () => {
    const qwk: QwkSearchClient = { search: vi.fn(async () => []), article: vi.fn(async () => null) };
    await expect(discoverNewTopics({ existing: [], qwk, keys: [] })).rejects.toThrow(/not configured/i);
  });
});
