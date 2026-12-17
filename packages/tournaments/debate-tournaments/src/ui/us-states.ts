/**
 * US states for the tournament list's state picker: the codes and names, and
 * how a listed tournament is placed in one. Tabroom's `state` column is free
 * text in practice (a postal code, a full name, a Canadian province, blank),
 * so a row is placed by its `state`, then by the end of its `location`, and
 * rows that fit neither land in the `UNKNOWN_STATE` bucket.
 */

export const US_STATES = {
  AL: "Alabama",
  AK: "Alaska",
  AZ: "Arizona",
  AR: "Arkansas",
  CA: "California",
  CO: "Colorado",
  CT: "Connecticut",
  DE: "Delaware",
  DC: "District of Columbia",
  FL: "Florida",
  GA: "Georgia",
  HI: "Hawaii",
  ID: "Idaho",
  IL: "Illinois",
  IN: "Indiana",
  IA: "Iowa",
  KS: "Kansas",
  KY: "Kentucky",
  LA: "Louisiana",
  ME: "Maine",
  MD: "Maryland",
  MA: "Massachusetts",
  MI: "Michigan",
  MN: "Minnesota",
  MS: "Mississippi",
  MO: "Missouri",
  MT: "Montana",
  NE: "Nebraska",
  NV: "Nevada",
  NH: "New Hampshire",
  NJ: "New Jersey",
  NM: "New Mexico",
  NY: "New York",
  NC: "North Carolina",
  ND: "North Dakota",
  OH: "Ohio",
  OK: "Oklahoma",
  OR: "Oregon",
  PA: "Pennsylvania",
  RI: "Rhode Island",
  SC: "South Carolina",
  SD: "South Dakota",
  TN: "Tennessee",
  TX: "Texas",
  UT: "Utah",
  VT: "Vermont",
  VA: "Virginia",
  WA: "Washington",
  WV: "West Virginia",
  WI: "Wisconsin",
  WY: "Wyoming",
} as const satisfies Record<string, string>;

export type UsStateCode = keyof typeof US_STATES;

/** Stands for tournaments whose state could not be determined (or is outside the US). */
export const UNKNOWN_STATE = "UNKNOWN";
export const UNKNOWN_STATE_NAME = "Other / unknown";

const BY_NAME = new Map<string, UsStateCode>([
  ...(Object.entries(US_STATES) as Array<[UsStateCode, string]>).map(([code, name]) => [name.toLowerCase(), code] as [string, UsStateCode]),
  ["washington dc", "DC"],
  ["washington d.c.", "DC"],
  ["d.c.", "DC"],
]);

/** Cities Tabroom lists with no state that belong to exactly one: the New York City boroughs. */
const UNAMBIGUOUS_PLACES = new Map<string, UsStateCode>(
  ["brooklyn", "queens", "the bronx", "bronx", "manhattan", "staten island", "new york city"].map((p) => [p, "NY"]),
);

const US_COUNTRIES = new Set(["US", "USA", "UNITED STATES", "UNITED STATES OF AMERICA"]);

/** A US state's code from a postal code or full name, in any case; `null` for anything else. */
export function normalizeUsState(value: string | null | undefined): UsStateCode | null {
  const v = value?.trim();
  if (!v) return null;
  const upper = v.toUpperCase();
  if (upper in US_STATES) return upper as UsStateCode;
  return BY_NAME.get(v.toLowerCase().replace(/\s+/g, " ")) ?? null;
}

/** The label a picker button shows for a code: the state's name, or the unknown bucket's. */
export function stateName(code: string): string {
  return code === UNKNOWN_STATE ? UNKNOWN_STATE_NAME : (US_STATES as Record<string, string>)[code] ?? code;
}

interface Placeable {
  state?: string | null;
  location?: string | null;
  country?: string | null;
}

/**
 * The US state a tournament is in: its `state`, else the last comma-separated
 * part of its `location` ("Austin, TX"), else a location that is one of the
 * few unambiguous place names above ("Queens"). A row whose country names somewhere
 * other than the US is never placed. `null` when it cannot be placed.
 */
export function usStateOf(t: Placeable): UsStateCode | null {
  const country = t.country?.trim().toUpperCase();
  if (country && !US_COUNTRIES.has(country)) return null;
  const direct = normalizeUsState(t.state);
  if (direct) return direct;
  const parts = t.location?.split(",") ?? [];
  if (parts.length > 1) return normalizeUsState(parts[parts.length - 1]);
  return UNAMBIGUOUS_PLACES.get(t.location?.trim().toLowerCase() ?? "") ?? null;
}

/** The picker bucket a tournament belongs to: its state's code, or `UNKNOWN_STATE`. */
export function stateKeyOf(t: Placeable): string {
  return usStateOf(t) ?? UNKNOWN_STATE;
}

export interface StateCount {
  code: string;
  name: string;
  count: number;
}

/**
 * How many of `rows` fall in each state, states in alphabetical order by name
 * with the unknown bucket last. Only buckets that have a row appear, except
 * those in `keep` (a selection whose last row has since been filtered away,
 * which must stay on screen so it can be unselected).
 */
export function stateCounts(rows: Placeable[], keep: readonly string[] = []): StateCount[] {
  const counts = new Map<string, number>();
  for (const t of rows) {
    const key = stateKeyOf(t);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const code of keep) if (!counts.has(code)) counts.set(code, 0);
  return [...counts]
    .map(([code, count]) => ({ code, name: stateName(code), count }))
    .sort((a, b) => (a.code === UNKNOWN_STATE ? 1 : b.code === UNKNOWN_STATE ? -1 : a.name.localeCompare(b.name)));
}

/** Rows that cannot be placed in a US state, for reporting data gaps. */
export function unplacedRows<T extends Placeable>(rows: T[]): T[] {
  return rows.filter((t) => usStateOf(t) === null);
}
