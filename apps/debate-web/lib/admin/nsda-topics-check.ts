/**
 * @fileoverview Admin "Check NSDA topics": fetch the official NSDA topics
 * page, ask an LLM for structured LD / PF / Policy candidates missing from
 * D1, and deterministically surface upcoming potential LD/PF voting pairs
 * with their Topic Release Schedule announce dates. Report/diff first —
 * approve reuses the existing Topics catalog panel path.
 *
 * @module lib/admin/nsda-topics-check
 */

import { parseHTML } from "linkedom";
import type { DebateTopicYear } from "@debate-ai/rankings/src/topics/debate-topics";
import type { ProviderKey } from "@/lib/ai/provider-key";
import { OPENROUTER_FREE_MODEL } from "@/lib/ai/provider-key";
import { logAIFailure, writeLanguageChat } from "@/lib/ai/write-language-chat";
import {
  filterNewCandidates,
  normalizeTopicText,
  parseTopicCandidatesReply,
  type TopicCandidate,
  type TopicFormat,
} from "@/lib/admin/topic-discovery";

const ANTHROPIC_MODEL = "claude-sonnet-4-6";
const MAX_TOKENS = 4096;
const MODEL_TIMEOUT_MS = 90_000;
const FETCH_TIMEOUT_MS = 30_000;
/** Cap page text sent to the model so HTML noise can't blow the context. */
const MAX_PAGE_TEXT_CHARS = 22_000;

/** Official NSDA competition topics page. */
export const NSDA_TOPICS_URL = "https://www.speechanddebate.org/topics/";

/**
 * Generic client name: the site asks nothing of scrapers, and a personal
 * contact must not be sent to an outside service.
 */
export const NSDA_TOPICS_USER_AGENT = "Mozilla/5.0 (compatible; debate-ai-topics-check/1.0)";

/** LD / PF potential-ballot cycle labels as shown on the NSDA page. */
export type NsdaTopicCycle =
  | "sep-oct"
  | "nov-dec"
  | "jan-feb"
  | "jan"
  | "feb"
  | "mar-apr"
  | "mar"
  | "apr"
  | "nationals";

export interface NsdaPotentialTopic {
  id: string;
  format: "ld" | "pf";
  /** Season end year (2026-27 → 2027). */
  year: number;
  cycle: NsdaTopicCycle;
  /** Human cycle label from the page (e.g. "September/October"). */
  cycleLabel: string;
  /** 1 or 2 within the voting pair. */
  option: 1 | 2;
  topic: string;
  /** When NSDA announces the winning topic for this cycle (America/Chicago). */
  announceDisplay: string;
  /** ISO timestamp for the announce moment (09:00 CT). */
  announceAtIso: string;
}

export interface NsdaTopicsCheckResult {
  /** Candidates not already in the modern topics catalog. */
  candidates: TopicCandidate[];
  /** Upcoming LD/PF voting-pair options from Potential Topics. */
  potentialTopics: NsdaPotentialTopic[];
  /** How many structured topics the model returned before the DB filter. */
  extractedCount: number;
  /** How many extracted topics already matched the catalog. */
  matchedCount: number;
  existingYears: number[];
  warnings: string[];
  sourceUrl: string;
  /** Characters of scraped page text passed to the model / parsers. */
  pageTextChars: number;
}

export const NSDA_TOPICS_SYSTEM = `You extract official competitive debate resolutions from the National Speech & Debate Association (NSDA) topics page text.

Formats (use these exact "format" values):
- "ld": high school Lincoln-Douglas (bi-monthly / period topics; include start_month when known)
- "pf": high school Public Forum (monthly or period topics; include start_month when known)
- "policy": high school Policy / CX (one resolution per competition year)
- "college": college Policy / NDT-CEDA (only if the page clearly states a college/NDT topic)

Rules:
- Prefer winning / announced current topics over ballot "Option 1/2" or "potential topics" alternatives. Skip discarded ballot options unless the text clearly marks them as the winning topic for that period.
- Skip Congress, Extemp, World Schools, and other non-LD/PF/Policy events.
- year is the season end year (2026-27 → 2027; "2027 January/February" → 2027).
- topic is the full resolution text. Prefer official "Resolved: …" wording.
- topic_name is a short label (a few words). emoji and category are optional.
- For ld/pf, start_month is the calendar month the topic starts (e.g. "November" for November/December).
- Set sourceUrl to "${NSDA_TOPICS_URL}" and sourceTitle to a short section label when possible.
- Do not invent resolutions. If the page text has none you can extract, return {"candidates":[]}.
- Answer with ONLY a JSON object: {"candidates":[{...}]}. No markdown fences.
(Potential voting-pair topics are parsed separately by the server — do not list them unless they are also the announced winning topic.)`;

/**
 * Topic Release Schedule announce moments (09:00 a.m. CT) relative to the
 * season end year Y (competition year (Y-1)–Y). Source: NSDA topics page.
 */
const ANNOUNCE_BY_CYCLE: Record<
  NsdaTopicCycle,
  { month: number; day: number; yearOffset: -1 | 0; displayMonth: string }
> = {
  "sep-oct": { month: 8, day: 1, yearOffset: -1, displayMonth: "August" },
  "nov-dec": { month: 10, day: 1, yearOffset: -1, displayMonth: "October" },
  "jan-feb": { month: 12, day: 1, yearOffset: -1, displayMonth: "December" },
  jan: { month: 12, day: 1, yearOffset: -1, displayMonth: "December" },
  feb: { month: 1, day: 1, yearOffset: 0, displayMonth: "January" },
  "mar-apr": { month: 2, day: 1, yearOffset: 0, displayMonth: "February" },
  mar: { month: 2, day: 1, yearOffset: 0, displayMonth: "February" },
  apr: { month: 3, day: 1, yearOffset: 0, displayMonth: "March" },
  nationals: { month: 5, day: 1, yearOffset: 0, displayMonth: "May" },
};

const CYCLE_ALIASES: Array<{ pattern: RegExp; cycle: NsdaTopicCycle; label: string }> = [
  { pattern: /september\s*\/\s*october|sep(?:tember)?\s*\/\s*oct(?:ober)?/i, cycle: "sep-oct", label: "September/October" },
  { pattern: /november\s*\/\s*december|nov(?:ember)?\s*\/\s*dec(?:ember)?/i, cycle: "nov-dec", label: "November/December" },
  { pattern: /january\s*\/\s*february|jan(?:uary)?\s*\/\s*feb(?:ruary)?/i, cycle: "jan-feb", label: "January/February" },
  { pattern: /march\s*\/\s*april|mar(?:ch)?\s*\/\s*apr(?:il)?/i, cycle: "mar-apr", label: "March/April" },
  { pattern: /national\s+tournament|nationals/i, cycle: "nationals", label: "Nationals" },
  { pattern: /^january$|^jan$/i, cycle: "jan", label: "January" },
  { pattern: /^february$|^feb$/i, cycle: "feb", label: "February" },
  { pattern: /^march$|^mar$/i, cycle: "mar", label: "March" },
  { pattern: /^april$|^apr$/i, cycle: "apr", label: "April" },
];

function modelFor(key: ProviderKey): string {
  return key.provider === "openrouter" ? OPENROUTER_FREE_MODEL : ANTHROPIC_MODEL;
}

function asDebateTopicYear(row: Record<string, unknown> | DebateTopicYear): DebateTopicYear {
  return row as DebateTopicYear;
}

function collapseWhitespace(text: string): string {
  return text.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function decodeBasicEntities(text: string): string {
  return text
    .replace(/&#8211;/g, "–")
    .replace(/&#8212;/g, "—")
    .replace(/&#8217;/g, "’")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/** Stable id for a potential ballot option (UI thumbs + list keys). */
export function nsdaPotentialTopicId(input: {
  year: number;
  format: "ld" | "pf";
  cycle: NsdaTopicCycle;
  option: 1 | 2;
  topic: string;
}): string {
  const key = [
    input.year,
    input.format,
    input.cycle,
    input.option,
    normalizeTopicText(input.topic),
  ].join("|");
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) | 0;
  return `np_${(hash >>> 0).toString(16)}`;
}

/**
 * Map an NSDA cycle to its Topic Release Schedule announce time.
 * `seasonEndYear` is the year the competition season ends (2026-27 → 2027).
 */
export function nsdaAnnounceForCycle(input: {
  format: "ld" | "pf";
  cycle: NsdaTopicCycle;
  seasonEndYear: number;
}): { announceDisplay: string; announceAtIso: string } | null {
  let cycle = input.cycle;
  // LD uses bi-monthly labels; PF January is "jan" not "jan-feb".
  if (input.format === "ld" && cycle === "jan") cycle = "jan-feb";
  if (input.format === "ld" && cycle === "mar") cycle = "mar-apr";
  if (input.format === "pf" && cycle === "jan-feb") cycle = "jan";
  if (input.format === "pf" && cycle === "mar-apr") cycle = "mar";

  const rule = ANNOUNCE_BY_CYCLE[cycle];
  if (!rule || !Number.isFinite(input.seasonEndYear)) return null;
  const year = input.seasonEndYear + rule.yearOffset;
  // 09:00 America/Chicago ≈ 15:00 UTC in standard time / 14:00 UTC in CDT.
  // Store noon UTC on the calendar day so the date stays correct either way;
  // display always says 9:00 a.m. CT per the NSDA schedule table.
  const announceAtIso = `${year}-${String(rule.month).padStart(2, "0")}-${String(rule.day).padStart(2, "0")}T15:00:00.000Z`;
  const announceDisplay = `${rule.displayMonth} ${rule.day}, ${year} · 9:00 a.m. CT`;
  return { announceDisplay, announceAtIso };
}

export function normalizeNsdaCycleLabel(raw: string, format: "ld" | "pf"): {
  cycle: NsdaTopicCycle;
  label: string;
} | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  for (const entry of CYCLE_ALIASES) {
    if (entry.pattern.test(trimmed)) {
      let cycle = entry.cycle;
      if (format === "ld" && cycle === "jan") cycle = "jan-feb";
      if (format === "ld" && cycle === "mar") cycle = "mar-apr";
      if (format === "pf" && cycle === "jan-feb") cycle = "jan";
      if (format === "pf" && cycle === "mar-apr") cycle = "mar";
      return { cycle, label: entry.label };
    }
  }
  return null;
}

function seasonEndYearFromPeriod(calendarYear: number, cycle: NsdaTopicCycle): number {
  // Sep–Dec periods belong to the season that ends the following calendar year.
  if (cycle === "sep-oct" || cycle === "nov-dec") return calendarYear + 1;
  return calendarYear;
}

function ensureResolved(topic: string): string {
  const trimmed = topic.trim().replace(/\s+/g, " ");
  if (!trimmed) return trimmed;
  if (/^resolved\s*[:,]?\s*/i.test(trimmed)) {
    return trimmed.replace(/^resolved\s*[:,]?\s*/i, "Resolved: ");
  }
  return `Resolved: ${trimmed}`;
}

/**
 * Pull LD/PF Potential Topics voting pairs from scraped page text.
 * Looks for period headers followed by two (or more) `Resolved:` lines.
 */
export function parseNsdaPotentialTopics(pageText: string): NsdaPotentialTopic[] {
  const text = collapseWhitespace(decodeBasicEntities(pageText));
  if (!text) return [];

  const out: NsdaPotentialTopic[] = [];
  const seen = new Set<string>();

  // Attribute each "Potential Topics" block by the nearest preceding LD/PF
  // heading so the top nav ("Lincoln-Douglas Public Forum Policy…") cannot
  // truncate the real sections.
  const sections = collectPotentialTopicSections(text);
  if (sections.length === 0) {
    sections.push({ format: "ld", body: text }, { format: "pf", body: text });
  }

  const periodRe =
    /\b(20\d{2})\s+(September\s*\/\s*October|November\s*\/\s*December|January\s*\/\s*February|March\s*\/\s*April|January|February|March|April|National Tournament|Nationals)\b/gi;

  for (const { format, body } of sections) {
    const focus = body;

    const periods = [...focus.matchAll(periodRe)];
    for (let i = 0; i < periods.length; i++) {
      const match = periods[i]!;
      const calendarYear = Number(match[1]);
      const cycleRaw = match[2] ?? "";
      const normalized = normalizeNsdaCycleLabel(cycleRaw, format);
      if (!normalized || !Number.isFinite(calendarYear)) continue;

      const start = (match.index ?? 0) + match[0].length;
      const end = i + 1 < periods.length ? (periods[i + 1]!.index ?? focus.length) : focus.length;
      const chunk = focus.slice(start, end);
      const resolutions = [...chunk.matchAll(/Resolved:\s*([^]+?)(?=\s*Resolved:|\s*$)/gi)]
        .map((m) => ensureResolved(m[1] ?? ""))
        .filter((t) => normalizeTopicText(t).length > 8)
        .slice(0, 2);

      if (resolutions.length === 0) continue;

      const year = seasonEndYearFromPeriod(calendarYear, normalized.cycle);
      const announce = nsdaAnnounceForCycle({
        format,
        cycle: normalized.cycle,
        seasonEndYear: year,
      });
      if (!announce) continue;

      resolutions.forEach((topic, index) => {
        const option = (index === 0 ? 1 : 2) as 1 | 2;
        const id = nsdaPotentialTopicId({
          year,
          format,
          cycle: normalized.cycle,
          option,
          topic,
        });
        if (seen.has(id)) return;
        seen.add(id);
        out.push({
          id,
          format,
          year,
          cycle: normalized.cycle,
          cycleLabel: normalized.label,
          option,
          topic,
          announceDisplay: announce.announceDisplay,
          announceAtIso: announce.announceAtIso,
        });
      });
    }
  }

  return out.sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    if (a.format !== b.format) return a.format.localeCompare(b.format);
    if (a.cycle !== b.cycle) return a.cycle.localeCompare(b.cycle);
    return a.option - b.option;
  });
}

/** Split scraped prose into LD/PF Potential Topics bodies. */
function collectPotentialTopicSections(
  text: string,
): Array<{ format: "ld" | "pf"; body: string }> {
  const sections: Array<{ format: "ld" | "pf"; body: string }> = [];
  const re = /Potential Topics/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    const start = match.index;
    const before = text.slice(Math.max(0, start - 500), start);
    const format: "ld" | "pf" | null = /Lincoln-Douglas/i.test(before)
      ? "ld"
      : /Public Forum/i.test(before)
        ? "pf"
        : null;
    if (!format) continue;
    const nextPotential = text.slice(start + match[0].length).search(/Potential Topics/i);
    const nextPast = text.slice(start + match[0].length).search(/Past Topics/i);
    let end = text.length;
    if (nextPotential >= 0) end = Math.min(end, start + match[0].length + nextPotential);
    if (nextPast >= 0) end = Math.min(end, start + match[0].length + nextPast);
    // Also stop at the other format's heading after this block.
    const after = text.slice(start, end);
    const stopAtOther =
      format === "ld"
        ? after.search(/\bPublic Forum Debate\b/i)
        : after.search(/\bLincoln-Douglas Debate\b/i);
    const bodyEnd = stopAtOther > 0 ? start + stopAtOther : end;
    sections.push({ format, body: text.slice(start, bodyEnd) });
  }
  return sections;
}

/**
 * Pull readable topic prose out of the NSDA topics HTML. Prefers
 * `.entry-content` / article / main; falls back to the body. Trims to the
 * "Current Topics"…"Past Topics" window when present so nav/footer chrome
 * does not drown the model.
 */
export function extractNsdaTopicsPageText(html: string): { text: string; warnings: string[] } {
  const warnings: string[] = [];
  if (!html.trim()) {
    warnings.push("NSDA topics page returned empty HTML.");
    return { text: "", warnings };
  }

  let document: Document;
  try {
    document = parseHTML(html).document;
  } catch (error) {
    warnings.push(
      `Could not parse NSDA HTML (${error instanceof Error ? error.message : String(error)}); using tag-stripped fallback.`,
    );
    const fallback = collapseWhitespace(
      decodeBasicEntities(
        html
          .replace(/<script[\s\S]*?<\/script>/gi, " ")
          .replace(/<style[\s\S]*?<\/style>/gi, " ")
          .replace(/<[^>]+>/g, " "),
      ),
    );
    return { text: sliceTopicWindow(fallback, warnings), warnings };
  }

  for (const node of Array.from(document.querySelectorAll("script, style, noscript, svg"))) {
    node.remove();
  }

  // Divi's #ld / #pf / #cx anchors wrap only the headings; the resolutions live
  // in sibling modules. Prefer a content root when it already contains
  // "Resolved", otherwise fall back to the full body and window-slice later.
  const entry = document.querySelector(".entry-content, .et_pb_post_content, article, main");
  const entryText = collapseWhitespace(entry?.textContent ?? "");
  const bodyText = collapseWhitespace(
    document.body?.textContent ?? document.documentElement?.textContent ?? "",
  );

  let source = "";
  if (/resolved/i.test(entryText)) {
    source = entryText;
  } else if (entryText) {
    warnings.push("NSDA .entry-content lacked resolution text; using full page body.");
    source = bodyText || entryText;
  } else {
    warnings.push("NSDA page missing .entry-content; reading body text.");
    source = bodyText;
  }

  const merged = collapseWhitespace(decodeBasicEntities(source));
  if (!merged) {
    warnings.push("NSDA topics page had no readable text after HTML cleanup.");
    return { text: "", warnings };
  }

  return { text: sliceTopicWindow(merged, warnings), warnings };
}

/** Prefer the current-topics window; otherwise truncate the full page text. */
function sliceTopicWindow(text: string, warnings: string[]): string {
  const lower = text.toLowerCase();
  const currentIdx = lower.indexOf("current topics");
  const pastIdx = lower.indexOf("past topics");
  let window = text;
  if (currentIdx >= 0) {
    const end = pastIdx > currentIdx ? pastIdx : text.length;
    window = text.slice(currentIdx, end).trim();
  } else {
    warnings.push('Could not find a "Current Topics" heading; using a truncated page excerpt.');
  }
  if (window.length > MAX_PAGE_TEXT_CHARS) {
    warnings.push(`Truncated NSDA page text to ${MAX_PAGE_TEXT_CHARS} characters for the model.`);
    return window.slice(0, MAX_PAGE_TEXT_CHARS).trim();
  }
  return window;
}

/** Server-side fetch of the NSDA topics page. Injectable for tests. */
export async function fetchNsdaTopicsHtml(options?: {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<string> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  const timeoutMs = options?.timeoutMs ?? FETCH_TIMEOUT_MS;
  const response = await fetchImpl(NSDA_TOPICS_URL, {
    method: "GET",
    redirect: "follow",
    headers: {
      Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
      "User-Agent": NSDA_TOPICS_USER_AGENT,
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    throw new Error(`NSDA topics page returned HTTP ${response.status}`);
  }
  return await response.text();
}

function buildNsdaUserPrompt(existing: DebateTopicYear[], pageText: string): string {
  const newest = [...existing]
    .sort((a, b) => Number(b.year) - Number(a.year))
    .slice(0, 3)
    .map((entry) => {
      const bits: string[] = [`Year ${entry.year}`];
      if (entry.policy_topic) bits.push(`policy: ${entry.policy_topic}`);
      if (entry.ndt_topic) bits.push(`college: ${entry.ndt_topic}`);
      for (const t of entry.ld_topics ?? []) bits.push(`ld ${t.start_month ?? "?"}: ${t.topic}`);
      for (const t of entry.pf_topics ?? []) bits.push(`pf ${t.start_month ?? "?"}: ${t.topic}`);
      return bits.join("\n- ");
    })
    .join("\n\n");

  return `Existing topics catalog (newest seasons; skip duplicates):\n${newest || "(none)"}\n\nNSDA topics page text (source ${NSDA_TOPICS_URL}):\n${pageText}\n\nReturn JSON {"candidates":[...]} of announced / winning topics found on the page. Prefer newly announced / current topics; the server will filter ones already in the catalog.`;
}

/**
 * Scrape NSDA → parse potential LD/PF pairs + announce dates → optional LLM
 * catalog candidates → filter against the modern catalog.
 * Does not write D1; callers may approve via the existing approve route.
 */
export async function checkNsdaTopicsAgainstCatalog(options: {
  existing: DebateTopicYear[] | Record<string, unknown>[];
  keys: ProviderKey[];
  chat?: typeof writeLanguageChat;
  fetchImpl?: typeof fetch;
  html?: string;
}): Promise<NsdaTopicsCheckResult> {
  const existing = options.existing.map((row) => asDebateTopicYear(row));
  const warnings: string[] = [];

  const html = options.html ?? (await fetchNsdaTopicsHtml({ fetchImpl: options.fetchImpl }));
  const { text: pageText, warnings: extractWarnings } = extractNsdaTopicsPageText(html);
  warnings.push(...extractWarnings);

  if (!pageText) {
    throw new Error("Could not read topic text from the NSDA topics page.");
  }

  const potentialTopics = parseNsdaPotentialTopics(pageText);
  if (potentialTopics.length === 0) {
    warnings.push("No LD/PF Potential Topics voting pairs were parsed from the page text.");
  }

  let stamped: TopicCandidate[] = [];

  if (options.keys.length === 0) {
    warnings.push(
      "AI features are not configured — skipped catalog candidate extraction. Potential topics still listed.",
    );
  } else {
    const chat = options.chat ?? writeLanguageChat;
    const prompt = buildNsdaUserPrompt(existing, pageText);
    const errors: string[] = [];
    let parsed: TopicCandidate[] | null = null;

    for (const key of options.keys) {
      const label = `${key.own ? "Your " : ""}${key.provider === "openrouter" ? "OpenRouter" : "Anthropic"}${key.own ? " key" : ""}`;
      try {
        const reply = await chat({
          key,
          model: modelFor(key),
          system: NSDA_TOPICS_SYSTEM,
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
        const message = /abort|timeout/i.test(raw)
          ? `no answer within ${Math.round(MODEL_TIMEOUT_MS / 1000)}s.`
          : raw;
        logAIFailure(`nsda-topics-check: ${label}`, error, message);
        errors.push(`${label}: ${message}`);
      }
    }

    if (!parsed) {
      warnings.push(errors.join(" ") || "Could not extract NSDA catalog candidates.");
    } else {
      stamped = parsed.map((candidate) => ({
        ...candidate,
        sourceUrl: candidate.sourceUrl || NSDA_TOPICS_URL,
        sourceTitle: candidate.sourceTitle || "NSDA Topics",
      }));
    }
  }

  const candidates = filterNewCandidates(stamped, existing);
  return {
    candidates,
    potentialTopics,
    extractedCount: stamped.length,
    matchedCount: Math.max(0, stamped.length - candidates.length),
    existingYears: existing.map((y) => Number(y.year)).filter(Number.isFinite),
    warnings,
    sourceUrl: NSDA_TOPICS_URL,
    pageTextChars: pageText.length,
  };
}

/** Re-export for callers that type potential format against TopicFormat. */
export type { TopicFormat };
