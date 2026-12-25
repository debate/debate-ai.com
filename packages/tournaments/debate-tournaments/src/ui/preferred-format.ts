/**
 * The debater's preferred debate style, stored as `debateStyle` in the
 * `settings` localStorage blob the round workspace already writes. Results
 * listings use it to put matching divisions first and highlight them.
 */

import { isCongressEvent } from "./tournament-grid";
import { topFormatOf } from "./top-formats";

/** Index-aligned with the app's Debate style picker. */
export const PREFERRED_FORMAT_KEYS = [
  "pf",
  "ld",
  "policy",
  "college-policy",
  "college-ld",
  "congress",
  "world-schools",
  "big-questions",
  "nof-spar",
  "parli",
] as const;

export type PreferredFormat = (typeof PREFERRED_FORMAT_KEYS)[number];

export function readPreferredDebateStyle(): PreferredFormat | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem("settings");
    if (!raw) return null;
    const idx = (JSON.parse(raw) as { debateStyle?: unknown }).debateStyle;
    if (typeof idx !== "number" || !Number.isInteger(idx)) return null;
    return PREFERRED_FORMAT_KEYS[idx] ?? null;
  } catch {
    return null;
  }
}

/** Whether a published event is the format the debater set as their preference. */
export function eventMatchesPreferred(
  event: { abbr?: string | null; name?: string | null; type?: string | null },
  preferred: PreferredFormat | null,
): boolean {
  if (!preferred) return false;
  const name = event.name ?? "";
  const abbr = event.abbr ?? "";
  const both = `${name} ${abbr}`;
  const top = topFormatOf(event);
  switch (preferred) {
    case "pf":
      return top === "pf";
    case "ld":
      return top === "ld";
    case "policy":
      return top === "policy";
    case "college-policy":
      return top === "college-policy";
    case "college-ld":
      return /college|collegiate/i.test(both) && (top === "ld" || /lincoln[\s-]*douglas|\bld\b/i.test(both));
    case "congress":
      return isCongressEvent(abbr, event.type) || /congress/i.test(name);
    case "world-schools":
      return /world\s*schools|\bwsdc?\b/i.test(both);
    case "big-questions":
      return /big\s*questions|\bbq\b/i.test(both);
    case "nof-spar":
      return /spar/i.test(both);
    case "parli":
      return /parl/i.test(both);
  }
}
