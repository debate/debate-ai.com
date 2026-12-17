/**
 * @fileoverview High schools that sources spell more than one way, folded into
 * one program. Upstream ratings name a school differently from season to
 * season (`Bellarmine`, `Bellarmine College Prep`, `Strake Jesuit College Prep`),
 * the Tournament of Champions names it in full (`Bellarmine College Preparatory
 * (CA)`, `Strake Jesuit College Preparatory (TX)`), and each spelling made its
 * own `@handle`, its own rows in the stored seasons and its own entry on the
 * all-time Schools lists, splitting one program's points.
 *
 * Every variant handle maps here to the one handle the school lives at; the
 * profile helpers (`schoolHandle`, `canonicalSchoolHandle`) and the program
 * strength table (`schoolStrengthTable`) both read this map, so the old
 * handles redirect and the points add up once.
 *
 * Keys and values are {@link profileSlug}-style handles. Only add a school
 * here when the variants are known to be one school: a name shared with a
 * college (`Bellarmine University` in Louisville, KY) is kept apart by
 * `rawSchoolHandle`, which never aliases a name that says "University".
 * @module @debate-ai/rankings/schools/hs-school-aliases
 */

/** Bellarmine College Preparatory, San Jose, CA. */
const BELLARMINE_COLLEGE_PREP = "bellarmine-college-preparatory-ca";

/** Strake Jesuit College Preparatory, Houston, TX. */
const STRAKE_JESUIT = "strake-jesuit-college-preparatory-tx";

/** A high school's variant handle → the one handle its page lives at. */
export const HS_SCHOOL_HANDLE_ALIASES: Readonly<Record<string, string>> = {
  bellarmine: BELLARMINE_COLLEGE_PREP,
  "bellarmine-ca": BELLARMINE_COLLEGE_PREP,
  "bellarmine-college-prep": BELLARMINE_COLLEGE_PREP,
  "bellarmine-college-prep-ca": BELLARMINE_COLLEGE_PREP,
  "bellarmine-college-preparatory": BELLARMINE_COLLEGE_PREP,
  "strake-jesuit": STRAKE_JESUIT,
  "strake-jesuit-tx": STRAKE_JESUIT,
  "strake-jesuit-college-prep": STRAKE_JESUIT,
  "strake-jesuit-college-prep-tx": STRAKE_JESUIT,
  "strake-jesuit-college-preparatory": STRAKE_JESUIT,
};

/** The school's one handle: `handle` itself unless it is a listed variant. */
export function canonicalHsSchoolKey(handle: string): string {
  return HS_SCHOOL_HANDLE_ALIASES[handle] ?? handle;
}

/**
 * Every handle one program is stored under: its canonical handle and each
 * variant that maps to it. A school with no variants is just itself.
 */
export function hsSchoolStoredKeys(handle: string): string[] {
  const canonical = canonicalHsSchoolKey(handle);
  const variants = Object.keys(HS_SCHOOL_HANDLE_ALIASES).filter((key) => HS_SCHOOL_HANDLE_ALIASES[key] === canonical);
  return [canonical, ...variants.filter((key) => key !== canonical)];
}

/** Every handle that is a variant of another, for queries that must treat them as one program. */
export function hsSchoolVariantKeys(): string[] {
  return Object.keys(HS_SCHOOL_HANDLE_ALIASES);
}
