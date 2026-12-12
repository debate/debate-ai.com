/**
 * @fileoverview Admin "Find new topics" research: QwkSearch pulls recent
 * LD / PF / Policy (HS + college) topic announcements, an LLM turns the
 * hits into structured candidates, and approve merges them into the same
 * `debate_topic_years` rows `/api/rankings/topics` already serves.
 *
 * Pure over a `QwkSearchClient` and a chat function so tests drive it with
 * stubs. See `/docs/features/videos#video-topic-statistics`.
 *
 * @module lib/admin/topic-discovery
 */

import type { DebateTopicYear, SeasonalTopic } from "@debate-ai/rankings/src/topics/debate-topics";
import type { ProviderKey } from "@/lib/ai/provider-key";
import { OPENROUTER_FREE_MODEL } from "@/lib/ai/provider-key";
import { logAIFailure, writeLanguageChat } from "@/lib/ai/write-language-chat";
import type { QwkSearchClient } from "@/lib/qwksearch/api-client";

const ANTHROPIC_MODEL = "claude-sonnet-4-6";
const MAX_TOKENS = 4096;
const MODEL_TIMEOUT_MS = 90_000;
const SEARCH_HIT_LIMIT = 6;
const ARTICLE_LIMIT = 3;

/** Formats the product distinguishes on the Topics page and in `debate-topics.json`. */
export type TopicFormat = "ld" | "pf" | "policy" | "college";

/** One candidate resolution for admin review before it joins the topics list. */
export interface TopicCandidate {
  /** Stable id for the UI checkbox / approve body (hash of year+format+topic). */
  id: string;
  /** Season end year (`debate-topics.json` keys a season by the year it ends). */
  year: number;
  format: TopicFormat;
  /** Full resolution text. */
  topic: string;
  topic_name?: string;
  emoji?: string;
  category?: string;
  /** Month the topic takes effect (LD/PF). */
  start_month?: string;
  sourceUrl?: string;
  sourceTitle?: string;
  rationale?: string;
}

export interface TopicSearchHit {
  query: string;
  title?: string;
  url?: string;
  content?: string;
}

export interface DiscoverTopicsResult {
  candidates: TopicCandidate[];
  searches: TopicSearchHit[];
  existingYears: number[];
  warnings: string[];
}

const FORMAT_LABEL: Record<TopicFormat, string> = {
  ld: "high school Lincoln-Douglas (NSDA / NFL monthly topics)",
  pf: "high school Public Forum (NSDA monthly topics)",
  policy: "high school Policy / CX (NFHS / NSDA yearly resolution)",
  college: "college Policy / NDT-CEDA yearly resolution",
};

const RESEARCH_QUERIES: Array<{ format: TopicFormat; query: string }> = [
  { format: "ld", query: "NSDA Lincoln Douglas debate topic 2026 2027 Resolved" },
  { format: "ld", query: "NFL LD debate topic November January March 2027" },
  { format: "pf", query: "NSDA Public Forum debate topic 2026 2027 Resolved" },
  { format: "pf", query: "Public Forum PF topic January February March April 2027" },
  { format: "policy", query: "high school policy debate topic 2026-27 NFHS NSDA Resolved" },
  { format: "college", query: "NDT CEDA college policy debate topic 2026-27 2027 Resolved" },
];

export const TOPIC_DISCOVERY_SYSTEM = `You find newly released competitive debate resolutions that are missing from a site's topics catalog.

Formats (use these exact "format" values):
- "ld": high school Lincoln-Douglas (monthly / period topics; include start_month when known)
- "pf": high school Public Forum (monthly topics; include start_month when known)
- "policy": high school Policy / CX (one resolution per competition year)
- "college": college Policy / NDT-CEDA (one resolution per competition year)

Rules:
- Only propose topics supported by the research snippets (or clearly announced official wording).
- Skip anything already listed under Existing topics (same resolution text, ignoring "Resolved:" and punctuation).
- year is the season end year (2026-27 → 2027). Prefer the current or next season.
- topic is the full resolution text. Prefer official "Resolved: …" wording when the source has it.
- topic_name is a short label (a few words). emoji and category are optional.
- For ld/pf, start_month is the calendar month the topic starts (e.g. "January").
- Do not invent resolutions. If nothing new is in the research, return {"candidates":[]}.
- Answer with ONLY a JSON object: {"candidates":[{...}]}. No markdown fences.`;

function modelFor(key: ProviderKey): string {
  return key.provider === "openrouter" ? OPENROUTER_FREE_MODEL : ANTHROPIC_MODEL;
}

/** Collapse resolution text for duplicate checks. */
export function normalizeTopicText(text: string): string {
  return text
    .toLowerCase()
    .replace(/^\s*resolved\s*[:,]?\s*/i, "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Stable id so the approve body can re-identify a candidate without storing a pending table. */
export function topicCandidateId(input: {
  year: number;
  format: TopicFormat;
  topic: string;
  start_month?: string;
}): string {
  const key = [
    input.year,
    input.format,
    input.start_month?.trim().toLowerCase() ?? "",
    normalizeTopicText(input.topic),
  ].join("|");
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) | 0;
  return `tc_${(hash >>> 0).toString(16)}`;
}

function seasonalList(entry: DebateTopicYear | undefined, format: "ld" | "pf"): SeasonalTopic[] {
  if (!entry) return [];
  const raw = format === "ld" ? entry.ld_topics ?? entry.ld_topic : entry.pf_topics ?? entry.pf_topic;
  if (!raw) return [];
  if (typeof raw === "string") return [{ topic: raw }];
  return raw;
}

/** Every known resolution string for one modern year row, for dedupe. */
export function existingTopicTexts(years: DebateTopicYear[]): Set<string> {
  const out = new Set<string>();
  for (const entry of years) {
    for (const t of seasonalList(entry, "ld")) {
      if (t.topic) out.add(normalizeTopicText(t.topic));
    }
    for (const t of seasonalList(entry, "pf")) {
      if (t.topic) out.add(normalizeTopicText(t.topic));
    }
    if (entry.policy_topic) out.add(normalizeTopicText(entry.policy_topic));
    if (entry.ndt_topic) out.add(normalizeTopicText(entry.ndt_topic));
  }
  return out;
}

function trimOptional(value: unknown, max = 240): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.length > max ? trimmed.slice(0, max).trim() : trimmed;
}

function parseYear(value: unknown): number | null {
  const year = Math.trunc(Number(value));
  if (!Number.isFinite(year) || year < 1990 || year > 2100) return null;
  return year;
}

function parseFormat(value: unknown): TopicFormat | null {
  if (value === "ld" || value === "pf" || value === "policy" || value === "college") return value;
  return null;
}

/** Pull a `{ candidates: [...] }` object out of a model reply (fences allowed). */
export function parseTopicCandidatesReply(text: string): TopicCandidate[] {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fenced?.[1] ?? trimmed).trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    const start = body.indexOf("{");
    const end = body.lastIndexOf("}");
    if (start < 0 || end <= start) return [];
    try {
      parsed = JSON.parse(body.slice(start, end + 1));
    } catch {
      return [];
    }
  }
  const root = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  const list = Array.isArray(root?.candidates)
    ? root.candidates
    : Array.isArray(parsed)
      ? parsed
      : [];
  const out: TopicCandidate[] = [];
  const seen = new Set<string>();
  for (const row of list) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    const year = parseYear(r.year);
    const format = parseFormat(r.format);
    const topic = trimOptional(r.topic, 2000);
    if (!year || !format || !topic) continue;
    const start_month = trimOptional(r.start_month, 40);
    const id = topicCandidateId({ year, format, topic, start_month });
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      year,
      format,
      topic,
      topic_name: trimOptional(r.topic_name, 80),
      emoji: trimOptional(r.emoji, 16),
      category: trimOptional(r.category, 80),
      start_month,
      sourceUrl: trimOptional(r.sourceUrl ?? r.source_url, 500),
      sourceTitle: trimOptional(r.sourceTitle ?? r.source_title, 200),
      rationale: trimOptional(r.rationale, 400),
    });
  }
  return out;
}

/** Drop candidates the catalog already has (or that collide with each other). */
export function filterNewCandidates(
  candidates: TopicCandidate[],
  existing: DebateTopicYear[],
): TopicCandidate[] {
  const known = existingTopicTexts(existing);
  const out: TopicCandidate[] = [];
  for (const candidate of candidates) {
    const key = normalizeTopicText(candidate.topic);
    if (!key || known.has(key)) continue;
    known.add(key);
    out.push(candidate);
  }
  return out;
}

const MONTH_ORDER = [
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
] as const;

function seasonMonthRank(label: string | undefined): number {
  if (!label) return 99;
  const token = label.trim().toLowerCase().split(/[/\-–,]/)[0]?.trim() ?? "";
  if (!token) return 99;
  const index = MONTH_ORDER.findIndex(
    (month) => month.startsWith(token) || token.startsWith(month.slice(0, 3)),
  );
  return index < 0 ? 99 : index;
}

function sortSeasonal(topics: SeasonalTopic[]): SeasonalTopic[] {
  return [...topics].sort((a, b) => seasonMonthRank(a.start_month) - seasonMonthRank(b.start_month));
}

function asDebateTopicYear(row: Record<string, unknown> | DebateTopicYear): DebateTopicYear {
  return row as DebateTopicYear;
}

/**
 * Merge approved candidates into one year's modern payload. Yearly formats
 * (policy / college) replace that year's slot; LD/PF append when the text is new.
 */
export function mergeTopicCandidatesIntoYear(
  existing: DebateTopicYear | undefined,
  year: number,
  candidates: TopicCandidate[],
): DebateTopicYear {
  const next: DebateTopicYear = {
    ...(existing ?? { year }),
    year,
  };
  let ld = seasonalList(next, "ld");
  let pf = seasonalList(next, "pf");
  const knownLd = new Set(ld.map((t) => normalizeTopicText(t.topic)));
  const knownPf = new Set(pf.map((t) => normalizeTopicText(t.topic)));

  for (const candidate of candidates) {
    if (candidate.year !== year) continue;
    if (candidate.format === "ld") {
      const key = normalizeTopicText(candidate.topic);
      if (knownLd.has(key)) continue;
      knownLd.add(key);
      ld = [
        ...ld,
        {
          topic: candidate.topic,
          topic_name: candidate.topic_name,
          emoji: candidate.emoji,
          category: candidate.category,
          start_month: candidate.start_month,
        },
      ];
    } else if (candidate.format === "pf") {
      const key = normalizeTopicText(candidate.topic);
      if (knownPf.has(key)) continue;
      knownPf.add(key);
      pf = [
        ...pf,
        {
          topic: candidate.topic,
          topic_name: candidate.topic_name,
          emoji: candidate.emoji,
          category: candidate.category,
          start_month: candidate.start_month,
        },
      ];
    } else if (candidate.format === "policy") {
      next.policy_topic = candidate.topic;
      next.policy_topic_name = candidate.topic_name;
      next.policy_topic_emoji = candidate.emoji;
      next.policy_topic_category = candidate.category;
    } else if (candidate.format === "college") {
      next.ndt_topic = candidate.topic;
      next.ndt_topic_name = candidate.topic_name;
      next.ndt_topic_emoji = candidate.emoji;
      next.ndt_topic_category = candidate.category;
    }
  }

  next.ld_topics = sortSeasonal(ld);
  next.pf_topics = sortSeasonal(pf);
  delete next.ld_topic;
  delete next.pf_topic;
  return next;
}

/** Apply a batch of approved candidates across years; returns the updated year rows. */
export function applyApprovedTopicCandidates(
  existingYears: DebateTopicYear[],
  approved: TopicCandidate[],
): DebateTopicYear[] {
  const byYear = new Map<number, DebateTopicYear>();
  for (const entry of existingYears) {
    const year = Number(entry.year);
    if (Number.isFinite(year)) byYear.set(year, { ...entry, year });
  }
  const years = [...new Set(approved.map((c) => c.year))].sort((a, b) => a - b);
  for (const year of years) {
    const forYear = approved.filter((c) => c.year === year);
    byYear.set(year, mergeTopicCandidatesIntoYear(byYear.get(year), year, forYear));
  }
  return [...byYear.values()].sort((a, b) => Number(b.year) - Number(a.year));
}

function summarizeExisting(years: DebateTopicYear[]): string {
  const newest = [...years].sort((a, b) => Number(b.year) - Number(a.year)).slice(0, 3);
  if (newest.length === 0) return "(none seeded yet)";
  return newest
    .map((entry) => {
      const lines = [`Year ${entry.year}:`];
      if (entry.policy_topic) lines.push(`- policy: ${entry.policy_topic_name ?? ""} — ${entry.policy_topic}`);
      if (entry.ndt_topic) lines.push(`- college: ${entry.ndt_topic_name ?? ""} — ${entry.ndt_topic}`);
      for (const t of seasonalList(entry, "ld")) {
        lines.push(`- ld ${t.start_month ?? "?"}: ${t.topic_name ?? ""} — ${t.topic}`);
      }
      for (const t of seasonalList(entry, "pf")) {
        lines.push(`- pf ${t.start_month ?? "?"}: ${t.topic_name ?? ""} — ${t.topic}`);
      }
      return lines.join("\n");
    })
    .join("\n\n");
}

async function gatherResearch(
  qwk: QwkSearchClient,
  warnings: string[],
): Promise<TopicSearchHit[]> {
  const searches: TopicSearchHit[] = [];
  for (const { format, query } of RESEARCH_QUERIES) {
    try {
      const hits = await qwk.search(query, { timeoutMs: 20_000 });
      for (const hit of hits.slice(0, SEARCH_HIT_LIMIT)) {
        searches.push({
          query: `${FORMAT_LABEL[format]} :: ${query}`,
          title: hit.title,
          url: hit.url,
          content: hit.content?.slice(0, 800),
        });
      }
    } catch (error) {
      warnings.push(`Search failed (${query}): ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const articleUrls = [
    ...new Set(searches.map((hit) => hit.url).filter((url): url is string => !!url && /^https?:\/\//i.test(url))),
  ].slice(0, ARTICLE_LIMIT);

  for (const url of articleUrls) {
    try {
      const article = await qwk.article(url, { timeoutMs: 20_000 });
      if (!article?.html) continue;
      const text = article.html
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 2500);
      if (!text) continue;
      searches.push({
        query: "extracted article",
        title: article.title,
        url: article.url,
        content: text,
      });
    } catch (error) {
      warnings.push(`Article extract failed (${url}): ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return searches;
}

function buildUserPrompt(existing: DebateTopicYear[], searches: TopicSearchHit[]): string {
  const research =
    searches.length === 0
      ? "(no search hits — propose only if you are certain of a newly announced official topic, otherwise return an empty list)"
      : searches
          .map((hit, index) => {
            const head = [`[${index + 1}] ${hit.query}`, hit.title ? `title: ${hit.title}` : null, hit.url ? `url: ${hit.url}` : null]
              .filter(Boolean)
              .join("\n");
            return `${head}\n${hit.content ?? ""}`.trim();
          })
          .join("\n\n---\n\n");

  return `Existing topics (newest seasons):\n${summarizeExisting(existing)}\n\nResearch snippets:\n${research}\n\nReturn JSON {"candidates":[...]} of NEW topics only.`;
}

/**
 * Research + LLM pass. `keys` are tried in order (own, then shared). Throws a
 * user-facing Error when no key can answer.
 */
export async function discoverNewTopics(options: {
  existing: DebateTopicYear[] | Record<string, unknown>[];
  qwk: QwkSearchClient;
  keys: ProviderKey[];
  chat?: typeof writeLanguageChat;
}): Promise<DiscoverTopicsResult> {
  const existing = options.existing.map((row) => asDebateTopicYear(row));
  const warnings: string[] = [];
  const searches = await gatherResearch(options.qwk, warnings);

  if (options.keys.length === 0) {
    throw new Error(
      "AI features are not configured — set OPENROUTER_API_KEY or add your own key in Settings → General.",
    );
  }

  const chat = options.chat ?? writeLanguageChat;
  const prompt = buildUserPrompt(existing, searches);
  const errors: string[] = [];
  let parsed: TopicCandidate[] | null = null;

  for (const key of options.keys) {
    const label = `${key.own ? "Your " : ""}${key.provider === "openrouter" ? "OpenRouter" : "Anthropic"}${key.own ? " key" : ""}`;
    try {
      const reply = await chat({
        key,
        model: modelFor(key),
        system: TOPIC_DISCOVERY_SYSTEM,
        messages: [{ role: "user", content: prompt }],
        maxTokens: MAX_TOKENS,
        temperature: 0,
        abortSignal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
      });
      parsed = parseTopicCandidatesReply(reply.text);
      if (parsed) break;
      errors.push(`${label}: the model returned an unreadable answer.`);
    } catch (error) {
      const raw = error instanceof Error ? error.message : String(error);
      const message = /abort|timeout/i.test(raw) ? `no answer within ${Math.round(MODEL_TIMEOUT_MS / 1000)}s.` : raw;
      logAIFailure(`topic-discovery: ${label}`, error, message);
      errors.push(`${label}: ${message}`);
    }
  }

  if (!parsed) {
    throw new Error(errors.join(" ") || "Could not discover topics.");
  }

  const candidates = filterNewCandidates(parsed, existing);
  return {
    candidates,
    searches: searches.slice(0, 24),
    existingYears: existing.map((y) => Number(y.year)).filter(Number.isFinite),
    warnings,
  };
}

/** Validate an approve-body candidate (recomputes id). */
export function sanitizeApproveCandidate(raw: unknown): TopicCandidate | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const year = parseYear(r.year);
  const format = parseFormat(r.format);
  const topic = trimOptional(r.topic, 2000);
  if (!year || !format || !topic) return null;
  const start_month = trimOptional(r.start_month, 40);
  return {
    id: topicCandidateId({ year, format, topic, start_month }),
    year,
    format,
    topic,
    topic_name: trimOptional(r.topic_name, 80),
    emoji: trimOptional(r.emoji, 16),
    category: trimOptional(r.category, 80),
    start_month,
    sourceUrl: trimOptional(r.sourceUrl ?? r.source_url, 500),
    sourceTitle: trimOptional(r.sourceTitle ?? r.source_title, 200),
    rationale: trimOptional(r.rationale, 400),
  };
}
