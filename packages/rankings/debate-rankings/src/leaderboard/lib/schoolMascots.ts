/**
 * @fileoverview School mascot images from `@debate-ai/icons/mascots`, looked
 * up by any spelling of a school name the way logos are (`getSchoolLogo`):
 * "Kansas", "University of Kansas" and nicknames like "Cal" or "Wake" all
 * resolve. Only colleges (plus St. Mark's) have mascots so far. A test pins
 * that every IconMascot* export is mapped here.
 */

import {
  IconMascotDartmouth,
  IconMascotEmory,
  IconMascotGeorgetown,
  IconMascotHarvard,
  IconMascotIowa,
  IconMascotKansas,
  IconMascotMichigan,
  IconMascotMichiganState,
  IconMascotNorthwestern,
  IconMascotOklahoma,
  IconMascotTexas,
  IconMascotUcBerkeley,
  IconMascotWakeForest,
} from "@debate-ai/icons/mascots";
import { findSchoolAsset } from "./schoolLogos";

/** Every mascot image URL, keyed by its school logo key. */
export const SCHOOL_MASCOT_MAP: Record<string, string> = {
  "dartmouth": IconMascotDartmouth,
  "emory": IconMascotEmory,
  "georgetown": IconMascotGeorgetown,
  "harvard": IconMascotHarvard,
  "iowa": IconMascotIowa,
  "kansas": IconMascotKansas,
  "michigan": IconMascotMichigan,
  "michigan-state": IconMascotMichiganState,
  "northwestern": IconMascotNorthwestern,
  "oklahoma": IconMascotOklahoma,
  "baylor": "https://i.imgur.com/xGIDC0A.png",
  "texas": IconMascotTexas,
  "uc-berkeley": IconMascotUcBerkeley,
  "wake-forest": IconMascotWakeForest,
  // High-school mascot used on school profile pages (not in debate-icons).
  "st-marks": "https://i.imgur.com/9g79tLn.png",
};

/** URL of a school's mascot image, or `null` when it has none. */
export function getSchoolMascot(school: string | undefined | null): string | null {
  return findSchoolAsset(SCHOOL_MASCOT_MAP, school);
}
