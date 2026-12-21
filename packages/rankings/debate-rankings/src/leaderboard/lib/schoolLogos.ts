/**
 * @fileoverview School logo mappings from debate-icons — the one lookup every
 * school name in the app goes through: team pills, rankings, school pages,
 * and (as a fallback) tournament logos in the video library and judge pool.
 * A test pins that every png in `school-rank/colleges` and
 * `school-rank/high-schools` is mapped here.
 */

import type { FC, SVGProps } from "react";
import type { StaticImageData } from "next/image";
import { readCachedSchoolLogo, writeCachedSchoolLogo } from "../../team-metadata-cache";

import {
  IconSchoolBellarmine,
  IconSchoolBerkeleyPrepSchool,
  IconSchoolBerkeley,
  IconSchoolBlake,
  IconSchoolBronx,
  IconSchoolCaddoMagnet,
  IconSchoolCarrolltonSchoolOfTheSacredHeart,
  IconSchoolCeda,
  IconSchoolCollegePrep,
  IconSchoolColleyvilleHeritage,
  IconSchoolCoppell,
  IconSchoolBaylor,
  IconSchoolCsuFullterton,
  IconSchoolCsuLongBeach,
  IconSchoolDamien,
  IconSchoolFairmont,
  IconSchoolDartmouth,
  IconSchoolEmory,
  IconSchoolGeorgeMason,
  IconSchoolGeorgia,
  IconSchoolGeorgetown,
  IconSchoolGlenbrookNorth,
  IconSchoolGlenbrookSouth,
  IconSchoolGreenhill,
  IconSchoolHarker,
  IconSchoolHarrison,
  IconSchoolHarvard,
  IconSchoolHarvardWestlake,
  IconSchoolHouston,
  IconSchoolImmaculateHeart,
  IconSchoolIowa,
  IconSchoolKansas,
  IconSchoolKentucky,
  IconSchoolKinkaid,
  IconSchoolLexington,
  IconSchoolLiberty,
  IconSchoolLouisville,
  IconSchoolLoyola,
  IconSchoolLoyolaChicago,
  IconSchoolLiberalArtsAndScience,
  IconSchoolLynbrook,
  IconSchoolMacalester,
  IconSchoolMarlborough,
  IconSchoolMichigan,
  IconSchoolMichiganState,
  IconSchoolMontgomeryBell,
  IconSchoolNdt,
  IconSchoolNewTrier,
  IconSchoolNorthTexas,
  IconSchoolNorthwestern,
  IconSchoolNorthBroward,
  IconSchoolNueva,
  IconSchoolOklahoma,
  IconSchoolPace,
  IconSchoolPeninsula,
  IconSchoolPlanoWest,
  IconSchoolQuarryLane,
  IconSchoolRedlands,
  IconSchoolRice,
  IconSchoolSouthernCalifornia,
  IconSchoolStMarksSchoolOfTexas,
  IconSchoolStrakeJesuit,
  IconSchoolStuyvesant,
  IconSchoolTaipeiAmerican,
  IconSchoolTexas,
  IconSchoolTowson,
  IconSchoolUtDallas,
  IconSchoolYale,
  IconSchoolUcBerkeley,
  IconSchoolWakeForest,
  IconSchoolValleyHigh,
  IconSchoolWalterPayton,
  IconSchoolWestGeorgia,
  IconSchoolWesternKentucky,
  IconSchoolWestminster,
  IconSchoolWestwood,
  IconSchoolWhitneyYoung,
  IconSchoolWoodward,
} from "@debate-ai/icons/schools";

const slugify = (s: string): string =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036F]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

type SchoolLogo = string | FC<SVGProps<SVGSVGElement>> | StaticImageData;

/** A bundled png's URL: Next hands back `{ src }`, Vite a plain string. */
const logoSrc = (img: unknown): SchoolLogo =>
  ((img as { src?: string } | null)?.src ?? img) as SchoolLogo;

/**
 * Every png in `school-rank/colleges` and `high-schools`, keyed by
 * its file name, plus the CEDA and NDT logos from `debate-icons/organizations`.
 */
export const SCHOOL_LOGO_MAP: Record<string, SchoolLogo> = {
  "bellarmine": logoSrc(IconSchoolBellarmine),
  // Berkeley Preparatory School (FL); NOT_THE_SHORT_NAME keeps it off UC Berkeley.
  "berkeley-prep-school": logoSrc(IconSchoolBerkeleyPrepSchool),
  // Berkeley High School (CA); plain "berkeley" stays UC Berkeley (see the aliases).
  "berkeley-high": logoSrc(IconSchoolBerkeley),
  "blake": logoSrc(IconSchoolBlake),
  "bronx": logoSrc(IconSchoolBronx),
  "caddo-magnet": logoSrc(IconSchoolCaddoMagnet),
  "carrollton-school-of-the-sacred-heart": logoSrc(IconSchoolCarrolltonSchoolOfTheSacredHeart),
  "ceda": logoSrc(IconSchoolCeda),
  "college-prep": logoSrc(IconSchoolCollegePrep),
  "colleyville-heritage": logoSrc(IconSchoolColleyvilleHeritage),
  "coppell": logoSrc(IconSchoolCoppell),
  "baylor": logoSrc(IconSchoolBaylor),
  "csu-fullterton": logoSrc(IconSchoolCsuFullterton),
  "csu-long-beach": logoSrc(IconSchoolCsuLongBeach),
  "damien": logoSrc(IconSchoolDamien),
  "fairmont": logoSrc(IconSchoolFairmont),
  "dartmouth": logoSrc(IconSchoolDartmouth),
  "emory": logoSrc(IconSchoolEmory),
  "george-mason": logoSrc(IconSchoolGeorgeMason),
  "georgetown": logoSrc(IconSchoolGeorgetown),
  "georgia": logoSrc(IconSchoolGeorgia),
  "glenbrook-north": logoSrc(IconSchoolGlenbrookNorth),
  "glenbrook-south": logoSrc(IconSchoolGlenbrookSouth),
  "greenhill": logoSrc(IconSchoolGreenhill),
  "harker": logoSrc(IconSchoolHarker),
  "harrison": logoSrc(IconSchoolHarrison),
  "harvard": logoSrc(IconSchoolHarvard),
  "harvard-westlake": logoSrc(IconSchoolHarvardWestlake),
  "houston": logoSrc(IconSchoolHouston),
  "immaculate-heart": logoSrc(IconSchoolImmaculateHeart),
  "iowa": logoSrc(IconSchoolIowa),
  "kansas": logoSrc(IconSchoolKansas),
  "kentucky": logoSrc(IconSchoolKentucky),
  "kinkaid": logoSrc(IconSchoolKinkaid),
  "lexington": logoSrc(IconSchoolLexington),
  "liberal-arts-and-science": logoSrc(IconSchoolLiberalArtsAndScience),
  "liberty": logoSrc(IconSchoolLiberty),
  "louisville": logoSrc(IconSchoolLouisville),
  // Plain "loyola" is Loyola High School (CA) in the rankings, not Loyola Chicago.
  "loyola": logoSrc(IconSchoolLoyola),
  "loyola-chicago": logoSrc(IconSchoolLoyolaChicago),
  "lynbrook": logoSrc(IconSchoolLynbrook),
  "macalester": logoSrc(IconSchoolMacalester),
  "marlborough": logoSrc(IconSchoolMarlborough),
  "michigan": logoSrc(IconSchoolMichigan),
  "michigan-state": logoSrc(IconSchoolMichiganState),
  "montgomery-bell": logoSrc(IconSchoolMontgomeryBell),
  "ndt": logoSrc(IconSchoolNdt),
  "new-trier": logoSrc(IconSchoolNewTrier),
  "north-broward": logoSrc(IconSchoolNorthBroward),
  "north-texas": logoSrc(IconSchoolNorthTexas),
  "northwestern": logoSrc(IconSchoolNorthwestern),
  "nueva": logoSrc(IconSchoolNueva),
  "oklahoma": logoSrc(IconSchoolOklahoma),
  "pace": logoSrc(IconSchoolPace),
  "peninsula": logoSrc(IconSchoolPeninsula),
  "plano-west": logoSrc(IconSchoolPlanoWest),
  "quarry-lane": logoSrc(IconSchoolQuarryLane),
  "redlands": logoSrc(IconSchoolRedlands),
  "rice": logoSrc(IconSchoolRice),
  "southern-california": logoSrc(IconSchoolSouthernCalifornia),
  "st-marks": logoSrc(IconSchoolStMarksSchoolOfTexas),
  "strake-jesuit": logoSrc(IconSchoolStrakeJesuit),
  "stuyvesant": logoSrc(IconSchoolStuyvesant),
  "taipei-american": logoSrc(IconSchoolTaipeiAmerican),
  "texas": logoSrc(IconSchoolTexas),
  "towson": logoSrc(IconSchoolTowson),
  "ut-dallas": logoSrc(IconSchoolUtDallas),
  "uc-berkeley": logoSrc(IconSchoolUcBerkeley),
  "wake-forest": logoSrc(IconSchoolWakeForest),
  "valley-high": logoSrc(IconSchoolValleyHigh),
  "walter-payton": logoSrc(IconSchoolWalterPayton),
  "west-georgia": logoSrc(IconSchoolWestGeorgia),
  "western-kentucky": logoSrc(IconSchoolWesternKentucky),
  "westminster": logoSrc(IconSchoolWestminster),
  "westwood": logoSrc(IconSchoolWestwood),
  "whitney-young": logoSrc(IconSchoolWhitneyYoung),
  "woodward": logoSrc(IconSchoolWoodward),
  "yale": logoSrc(IconSchoolYale),
};

/**
 * Other spellings of a school, slugged, mapped to its key in
 * {@link SCHOOL_LOGO_MAP}: nicknames ("Cal", "Wake"), abbreviations
 * ("CSULB", "WKU", "GBN"), long official names and typos seen in video titles
 * ("Kentcuky"). Full names like "University of Kansas" or "Glenbrook North
 * High School" mostly resolve by {@link schoolLogoKeys} trimming "University
 * of", "High School" and the like; this list covers the rest.
 */
const SCHOOL_LOGO_ALIASES: Record<string, string> = {
  // West Des Moines Valley High School (IA)
  "west-des-moines-valley": "valley-high",
  "wdm-valley": "valley-high",
  // Bellarmine College Preparatory (San Jose, CA)
  "bellarmine-college-prep": "bellarmine",
  "bellarmine-college-preparatory": "bellarmine",
  "bellarmine-prep": "bellarmine",
  bcp: "bellarmine",
  // Berkeley Preparatory School (FL)
  "berkeley-prep": "berkeley-prep-school",
  "berkeley-preparatory": "berkeley-prep-school",
  "berkeley-preparatory-school": "berkeley-prep-school",
  // Berkeley High School (CA)
  "berkeley-high-school": "berkeley-high",
  "berkeley-hs": "berkeley-high",
  // Blake
  "blake-school": "blake",
  // Bronx Science
  "bronx-science": "bronx",
  "bronx-sci": "bronx",
  bxsci: "bronx",
  "bronx-high-school-of-science": "bronx",
  "bronx-hs-of-science": "bronx",
  "bronx-h-s-of-science": "bronx",
  "bronx-school-of-science": "bronx",
  // Carrollton School of the Sacred Heart (Miami, FL)
  carrollton: "carrollton-school-of-the-sacred-heart",
  "carrollton-sacred-heart": "carrollton-school-of-the-sacred-heart",
  // Caddo Parish Magnet (Shreveport, LA)
  caddo: "caddo-magnet",
  "caddo-parish-magnet": "caddo-magnet",
  "caddo-parish-magnet-high-school": "caddo-magnet",
  // College Prep
  "college-preparatory": "college-prep",
  "college-preparatory-school": "college-prep",
  // CSU Fullerton (the logo's file name is csu-fullterton)
  "csu-fullerton": "csu-fullterton",
  "cal-state-fullerton": "csu-fullterton",
  "california-state-fullerton": "csu-fullterton",
  "california-state-university-fullerton": "csu-fullterton",
  csuf: "csu-fullterton",
  // Fairmont Preparatory Academy (Anaheim, CA)
  "fairmont-prep": "fairmont",
  "fairmont-preparatory": "fairmont",
  "fairmont-preparatory-academy": "fairmont",
  // CSU Long Beach
  "cal-state-long-beach": "csu-long-beach",
  "california-state-long-beach": "csu-long-beach",
  "csu-lb": "csu-long-beach",
  csulb: "csu-long-beach",
  "long-beach": "csu-long-beach",
  "long-beach-state": "csu-long-beach",
  // Glenbrooks
  gbn: "glenbrook-north",
  "glenbrook-n": "glenbrook-north",
  gbs: "glenbrook-south",
  "glenbrook-s": "glenbrook-south",
  // George Mason
  gmu: "george-mason",
  // Georgia
  "university-of-georgia": "georgia",
  uga: "georgia",
  // Georgetown
  gtown: "georgetown",
  // Harvard-Westlake
  hw: "harvard-westlake",
  "harvard-west-lake": "harvard-westlake",
  "harvard-westlake-school": "harvard-westlake",
  // Kansas
  ku: "kansas",
  // Kentucky
  kentcuky: "kentucky",
  ky: "kentucky",
  uk: "kentucky",
  "kentucky-wildcats": "kentucky",
  // Kinkaid (Houston, TX)
  "the-kinkaid-school": "kinkaid",
  "kinkaid-school": "kinkaid",
  // Liberty
  "liberty-flames": "liberty",
  // Louisville
  uofl: "louisville",
  "louisville-cardinals": "louisville",
  // Loyola Chicago
  "loyola-university-chicago": "loyola-chicago",
  "loyola-university-chicago-il": "loyola-chicago",
  // Loyola High School of Los Angeles
  "loyola-high-school-of-los-angeles": "loyola",
  // Lynbrook
  "lasa": "liberal-arts-and-science",
  "liberal-arts-and-science-academy": "liberal-arts-and-science",
  "liberal-arts-science-academy": "liberal-arts-and-science",
  "lynbrook-sj": "lynbrook",
  "lynbrook-san-jose": "lynbrook",
  // Michigan
  umich: "michigan",
  "michigan-ann-arbor": "michigan",
  // Michigan State
  msu: "michigan-state",
  "michigan-st": "michigan-state",
  // Montgomery Bell
  mba: "montgomery-bell",
  "montgomery-bell-academy": "montgomery-bell",
  // New Trier
  "new-trier-township": "new-trier",
  // North Broward Preparatory School (FL)
  "north-broward-prep": "north-broward",
  "north-broward-preparatory": "north-broward",
  "north-broward-preparatory-school": "north-broward",
  nbps: "north-broward",
  // Nueva
  "nueva-school": "nueva",
  // Oklahoma
  ou: "oklahoma",
  // Peninsula = Palos Verdes Peninsula (CA)
  "palos-verdes-peninsula": "peninsula",
  "palos-verdes-peninsula-high": "peninsula",
  pvp: "peninsula",
  // Quarry Lane
  "quarry-lane-school": "quarry-lane",
  // North Texas
  unt: "north-texas",
  // Plano West
  "plano-west-senior": "plano-west",
  "plano-west-senior-high": "plano-west",
  pwsh: "plano-west",
  // Southern California
  usc: "southern-california",
  "southern-cal": "southern-california",
  "u-southern-california": "southern-california",
  "univ-of-southern-california": "southern-california",
  // St. Mark's
  "st-marks-tx": "st-marks",
  "st-marks-texas": "st-marks",
  "saint-marks": "st-marks",
  "saint-marks-school-of-texas": "st-marks",
  "st-marks-school-of-texas": "st-marks",
  "st-marks-school-of-texas-tx": "st-marks",
  smtx: "st-marks",
  // Strake Jesuit
  strake: "strake-jesuit",
  // Stuyvesant (New York, NY)
  stuy: "stuyvesant",
  "stuyvesant-high-school": "stuyvesant",
  // Texas
  "texas-austin": "texas",
  "ut-austin": "texas",
  "texas-at-austin": "texas",
  "ut-at-austin": "texas",
  // UT Dallas
  "texas-dallas": "ut-dallas",
  utd: "ut-dallas",
  "texas-at-dallas": "ut-dallas",
  // UC Berkeley
  berkeley: "uc-berkeley",
  cal: "uc-berkeley",
  "cal-berkeley": "uc-berkeley",
  "california-berkeley": "uc-berkeley",
  ucb: "uc-berkeley",
  // West Georgia
  uwg: "west-georgia",
  // Wake Forest
  wake: "wake-forest",
  wfu: "wake-forest",
  // Walter Payton
  payton: "walter-payton",
  wpcp: "walter-payton",
  "payton-college-prep": "walter-payton",
  "walter-payton-college-prep": "walter-payton",
  "walter-payton-college-preparatory": "walter-payton",
  // Western Kentucky
  wku: "western-kentucky",
  // Westminster
  "westminster-schools": "westminster",
  // Westwood High IB World School (Austin, TX)
  "westwood-high-ib-world-school": "westwood",
  // Woodward Academy (College Park, GA)
  "woodward-academy-college-park": "woodward",
  // Whitney Young
  "whitney-young-magnet": "whitney-young",
  "whitney-m-young": "whitney-young",
  "whitney-m-young-magnet": "whitney-young",
  // Immaculate Heart (CA) — handleOf drops "&" to a hyphen; slugify uses "and".
  "immaculate-heart-middle-and-high-school": "immaculate-heart",
  "immaculate-heart-middle-high-school": "immaculate-heart",
  "immaculate-heart-high-school": "immaculate-heart",
  // Taipei American School (TW)
  "taipei-american-school": "taipei-american",
  tas: "taipei-american",
};

/**
 * Schools whose name must not resolve at all via short-name trimming:
 * Louisville High School (Woodland Hills, CA) is not the University of Louisville.
 * Berkeley Preparatory School has its own map entry; see
 * {@link BERKELEY_PREP_SLUG} so it never falls through to Cal's `berkeley` alias.
 */
const NOT_THE_SHORT_NAME = /^(?:the-)?louisville-(?:high-school|hs)$/;

/** Slug forms of Berkeley Preparatory School (FL), which owns `berkeley-prep-school.png`. */
const BERKELEY_PREP_SLUG = /^(?:the-)?berkeley-prep(?:aratory)?(?:-school)?$/;

/** Trailing words a school name can carry that never change the school. */
const SCHOOL_SUFFIXES =
  /-(?:senior-high-school|high-school|senior-high|h-s|hs|secondary-school|preparatory-school|prep-school|college-preparatory|college-prep|school|schools|academy|university|college|univ)$/;

/**
 * Trailing US state / DC codes TOC and Tabroom put on high school names
 * ("Montgomery Bell Academy (TN)", "The Westminster Schools (GA)").
 */
const TRAILING_STATE = /\s*\([A-Za-z]{2}\)\s*$/u;

/** A lone "s" segment left where a slug turned an apostrophe into a dash: `mark-s-school`. */
const ORPHAN_POSSESSIVE_S = /([a-z0-9])-s(?=-|$)/g;

/**
 * The keys a school name could be filed under, most literal first: its slug,
 * then with a leading "the", "university of" and trailing words like
 * "university", "college", "high school" or "HS" trimmed. "University of
 * Texas - Dallas" becomes "texas-dallas", never "texas" — a campus stays its
 * own school. Trailing `(ST)` state codes are dropped so TOC-style names
 * still hit the logo map.
 */
function schoolLogoKeys(school: string): string[] {
  const withoutState = school.replace(TRAILING_STATE, "").trim() || school;
  const slug = slugify(withoutState);
  const keys = [slug];
  // Keep the unstripped slug too when the name carried a state code, so
  // aliases like `loyola-university-chicago-il` still resolve.
  const withState = slugify(school);
  if (withState !== slug) keys.unshift(withState);
  let trimmed = slug
    .replace(/^the-/, "")
    .replace(/^(?:university|univ)-of-/, "")
    .replace(/-state-university-/, "-state-");
  // Strip suffixes one at a time ("Strake Jesuit College Preparatory School").
  for (let i = 0; i < 3; i++) {
    if (!keys.includes(trimmed)) keys.push(trimmed);
    const next = trimmed.replace(SCHOOL_SUFFIXES, "");
    if (next === trimmed || !next) break;
    trimmed = next;
  }
  if (!keys.includes(trimmed)) keys.push(trimmed);
  // `@handle`s are slugged without dropping apostrophes ("St. Mark's" is
  // `st-mark-s-school-of-texas`); rejoin the split possessive so they land on
  // the same keys as the plain name.
  for (const key of [...keys]) {
    const rejoined = key.replace(ORPHAN_POSSESSIVE_S, "$1s");
    if (!keys.includes(rejoined)) keys.push(rejoined);
  }
  return keys;
}

/**
 * A school's logo from `debate-icons`, or `null`. Accepts the short names
 * debaters use ("Kansas", "Cal"), full official names ("University of
 * Kansas", "Bronx High School of Science", "Walter Payton College Prep") and
 * the aliases above.
 */
export const getSchoolLogo = (school: string | undefined | null): SchoolLogo | null =>
  findSchoolAsset(SCHOOL_LOGO_MAP, school);

/**
 * The value `map` files `school` under, trying the same keys and aliases as
 * {@link getSchoolLogo}, or `null`. `map` is keyed by school slug, the logo
 * file names (`"wake-forest"`); other per-school images (mascots) reuse it.
 */
export function findSchoolAsset<T>(map: Readonly<Record<string, T>>, school: string | undefined | null): T | null {
  if (!school) return null;
  // Only the primary logo map is cached: other callers (mascots, high-school
  // wordmarks) pass different maps and must not share hits.
  const cacheLogos = map === (SCHOOL_LOGO_MAP as Readonly<Record<string, T>>);
  if (cacheLogos) {
    const hit = readCachedSchoolLogo<T>(school);
    if (hit !== undefined) return hit;
  }
  const slug = slugify(school);
  if (NOT_THE_SHORT_NAME.test(slug)) {
    if (cacheLogos) writeCachedSchoolLogo(school, null);
    return null;
  }
  for (const key of schoolLogoKeys(school)) {
    // Berkeley Prep must use its own png, never Cal's `berkeley` → uc-berkeley alias.
    if (key === "berkeley" && BERKELEY_PREP_SLUG.test(slug)) continue;
    const found = map[key] ?? map[SCHOOL_LOGO_ALIASES[key] ?? ""];
    if (found) {
      if (cacheLogos) writeCachedSchoolLogo(school, found);
      return found;
    }
  }
  if (cacheLogos) writeCachedSchoolLogo(school, null);
  return null;
}

/**
 * The keys of {@link SCHOOL_LOGO_MAP} that are high school wordmarks (the
 * `school-rank/high-schools` pngs), as opposed to college and organization
 * logos. A test pins this against the wordmark rows.
 */
export const HIGH_SCHOOL_LOGO_KEYS: ReadonlySet<string> = new Set([
  "bellarmine",
  "berkeley-prep-school",
  "berkeley-high",
  "blake",
  "bronx",
  "caddo-magnet",
  "carrollton-school-of-the-sacred-heart",
  "college-prep",
  "colleyville-heritage",
  "coppell",
  "damien",
  "fairmont",
  "glenbrook-north",
  "glenbrook-south",
  "greenhill",
  "harker",
  "harrison",
  "harvard-westlake",
  "immaculate-heart",
  "kinkaid",
  "lexington",
  "liberal-arts-and-science",
  "loyola",
  "lynbrook",
  "marlborough",
  "montgomery-bell",
  "new-trier",
  "north-broward",
  "nueva",
  "pace",
  "peninsula",
  "plano-west",
  "quarry-lane",
  "st-marks",
  "strake-jesuit",
  "stuyvesant",
  "taipei-american",
  "valley-high",
  "walter-payton",
  "westminster",
  "westwood",
  "whitney-young",
  "woodward",
]);

const HIGH_SCHOOL_LOGO_MAP: Readonly<Record<string, SchoolLogo>> = Object.fromEntries(
  Object.entries(SCHOOL_LOGO_MAP).filter(([key]) => HIGH_SCHOOL_LOGO_KEYS.has(key)),
);

/** College wordmarks only: high school pngs and the CEDA/NDT org logos stay out. */
const COLLEGE_LOGO_MAP: Readonly<Record<string, SchoolLogo>> = Object.fromEntries(
  Object.entries(SCHOOL_LOGO_MAP).filter(([key]) => !HIGH_SCHOOL_LOGO_KEYS.has(key) && key !== "ceda" && key !== "ndt"),
);

/**
 * A high school's wordmark, or `null`. For leagues that only have high
 * schools (the NPDL), where a bare name is the high school: "Berkeley" is
 * Berkeley High School and "Redlands" is Redlands High School, never the
 * college logos {@link getSchoolLogo} files those short names under.
 */
export const getHighSchoolWordmark = (school: string | undefined | null): SchoolLogo | null =>
  school
    ? (findSchoolAsset(HIGH_SCHOOL_LOGO_MAP, school) ?? findSchoolAsset(HIGH_SCHOOL_LOGO_MAP, `${school} High School`))
    : null;

/**
 * A college's wordmark, or `null`. College Parli must not pick up a high
 * school png for a shared short name ("Loyola" is Loyola High School here).
 */
export const getCollegeWordmark = (school: string | undefined | null): SchoolLogo | null =>
  findSchoolAsset(COLLEGE_LOGO_MAP, school);

export const hasSchoolLogo = (school: string | undefined | null): boolean => {
  return getSchoolLogo(school) !== null;
};
