/**
 * @fileoverview School / team name search for signup onboarding.
 *
 * Combines `@debate-ai/school-rank`'s Fuse index (US News / Niche academic
 * schools) with the debate ranking school-name lists used by `/api/schools`.
 *
 * @module lib/onboarding/school-search
 */
import { searchSchools } from "@debate-ai/school-rank";
import {
  teamsNDT,
  teamsVLD,
  teamsNFA,
  teamsVPF,
  teamsVCX,
} from "@debate-ai/rankings/data/debate-school-names";

function parseSchools(raw: string): string[] {
  return raw
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

const DEBATE_SCHOOL_NAMES: readonly string[] = [
  ...new Set(
    [teamsNDT, teamsVLD, teamsNFA, teamsVPF, teamsVCX].flatMap((raw) => parseSchools(raw)),
  ),
].sort((a, b) => a.localeCompare(b));

export interface OnboardingSchoolHit {
  name: string;
  /** `academic` from school-rank, `debate` from ranking name lists. */
  source: "academic" | "debate";
  level?: "college" | "high-school" | null;
  state?: string | null;
}

function normalizeQuery(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Searches academic schools (school-rank) and debate ranking school names.
 * Exact / prefix debate-name matches are interleaved so common debate schools
 * stay visible beside US News hits.
 */
export function searchOnboardingSchools(query: string, limit = 12): OnboardingSchoolHit[] {
  const q = normalizeQuery(query);
  if (!q) return [];
  const cap = Math.min(30, Math.max(1, Math.floor(limit)));

  const academic = searchSchools(query, { limit: cap }).map((hit) => ({
    name: hit.school.name,
    source: "academic" as const,
    level: hit.school.level,
    state: hit.school.state ?? null,
  }));

  const debateHits: OnboardingSchoolHit[] = [];
  for (const name of DEBATE_SCHOOL_NAMES) {
    const folded = name.toLowerCase();
    if (folded === q || folded.startsWith(q) || folded.includes(q)) {
      debateHits.push({ name, source: "debate", level: null, state: null });
      if (debateHits.length >= cap) break;
    }
  }

  const seen = new Set<string>();
  const out: OnboardingSchoolHit[] = [];
  // Prefer exact debate-name matches, then academic Fuse hits, then other debate hits.
  const exactDebate = debateHits.filter((h) => h.name.toLowerCase() === q);
  const restDebate = debateHits.filter((h) => h.name.toLowerCase() !== q);
  for (const hit of [...exactDebate, ...academic, ...restDebate]) {
    const key = hit.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(hit);
    if (out.length >= cap) break;
  }
  return out;
}
