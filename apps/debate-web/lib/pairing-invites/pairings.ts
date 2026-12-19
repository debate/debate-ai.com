/**
 * @fileoverview Reads published tournament pairings: which sections include a
 * registered team, and who is in each section (debaters and judges).
 *
 * Public pairing payloads name entries (`code`, `name`, `schoolName`) and
 * sometimes students; they rarely carry emails. When a fixture or hosted
 * record does include an address, {@link pairingParticipants} keeps it so the
 * invite sender can mail that person.
 */

import { foldTeamName } from "./team-name";

export interface PairingParticipant {
  name: string;
  email: string | null;
  role: "debater" | "judge";
}

export interface PairingSection {
  id: number;
  bye?: number;
  Entries?: Record<string, PairingEntry>;
  Judges?: Record<string, PairingJudge>;
}

export interface PairingEntry {
  id?: number;
  code?: string | null;
  name?: string | null;
  schoolName?: string | null;
  email?: string | null;
  Students?: Array<{ first?: string | null; last?: string | null; email?: string | null }>;
  Speakers?: Record<string, { first?: string | null; last?: string | null; email?: string | null }>;
}

export interface PairingJudge {
  first?: string | null;
  last?: string | null;
  email?: string | null;
}

export interface RoundSchematicLike {
  id?: number;
  name?: number;
  label?: string | null;
  Event?: { abbr?: string | null; name?: string | null };
  Sections?: Record<string, PairingSection>;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(value: unknown): value is string {
  return typeof value === "string" && EMAIL_PATTERN.test(value.trim());
}

function emailOrNull(value: unknown): string | null {
  if (!isValidEmail(value)) return null;
  return value.trim().toLowerCase();
}

function personName(first?: string | null, last?: string | null): string {
  return [first, last].map((part) => (part ?? "").trim()).filter(Boolean).join(" ");
}

/** Labels a pairing entry can be matched against the registered team name. */
export function entryLabels(entry: PairingEntry): string[] {
  const code = (entry.code ?? "").trim();
  const name = (entry.name ?? "").trim();
  const school = (entry.schoolName ?? "").trim();
  const labels = [code, name, school];
  if (school && code && foldTeamName(code) !== foldTeamName(school)) labels.push(`${school} ${code}`);
  return labels.filter(Boolean);
}

/** True when any entry in the section is the registered team. */
export function sectionHasTeam(section: PairingSection, registeredTeamName: string): boolean {
  const wanted = foldTeamName(registeredTeamName);
  if (!wanted) return false;
  for (const entry of Object.values(section.Entries ?? {})) {
    if (entryLabels(entry).some((label) => foldTeamName(label) === wanted)) return true;
  }
  return false;
}

function pushParticipant(
  out: PairingParticipant[],
  seen: Set<string>,
  name: string,
  email: string | null,
  role: PairingParticipant["role"],
): void {
  const label = name.trim();
  if (!label && !email) return;
  const key = email ? `e:${email}` : `n:${foldTeamName(label)}:${role}`;
  if (seen.has(key)) return;
  seen.add(key);
  out.push({ name: label || email || "Participant", email, role });
}

/**
 * Every debater and judge in the pairing. Students and speakers win over the
 * entry's display name when the payload lists them.
 */
export function pairingParticipants(section: PairingSection): PairingParticipant[] {
  const out: PairingParticipant[] = [];
  const seen = new Set<string>();
  for (const entry of Object.values(section.Entries ?? {})) {
    const students = [
      ...(entry.Students ?? []),
      ...Object.values(entry.Speakers ?? {}),
    ];
    if (students.length > 0) {
      for (const student of students) {
        pushParticipant(out, seen, personName(student.first, student.last), emailOrNull(student.email), "debater");
      }
    } else {
      const name = (entry.name ?? "").trim() || (entry.code ?? "").trim();
      pushParticipant(out, seen, name, emailOrNull(entry.email), "debater");
    }
  }
  for (const judge of Object.values(section.Judges ?? {})) {
    pushParticipant(out, seen, personName(judge.first, judge.last), emailOrNull(judge.email), "judge");
  }
  return out;
}

export function roundLabelOf(schematic: RoundSchematicLike): string | null {
  const label = schematic.label?.trim();
  if (label) return label;
  if (typeof schematic.name === "number") return `Round ${schematic.name}`;
  return null;
}
