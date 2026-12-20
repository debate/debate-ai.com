/**
 * Verbatim-style ribbon glyphs from `@debate-ai/icons/editor`. The toolbar
 * markup inlines these as `<img>` so Home can match the classic debate
 * ribbon without inventing new artwork.
 */

import {
  IconDebateCite,
  IconDebateFclear,
  IconDebateFhat,
  IconDebateFheading,
  IconDebateFhighlite,
  IconDebateFnormal,
  IconDebateFsimilar,
  IconDebateFsmallall,
  IconDebateFsmallallmore,
  IconDebateFilesearch,
  IconDebateFtoggle,
  IconDebateReturns,
  IconDebateSbs,
  IconDebateSblock,
  IconDebateSpsave,
  IconDebateSsend,
  IconDebateStar,
  IconDebateTub,
  IconDebateWarrant,
  IconLaptopRead,
} from "@debate-ai/icons/editor";

function iconUrl(mod: string | { src: string }): string {
  return typeof mod === "string" ? mod : mod.src;
}

/** Named Verbatim icons used on the Home ribbon and its flyout menus. */
export const VERBATIM_ICON = {
  cite: iconUrl(IconDebateCite),
  clear: iconUrl(IconDebateFclear),
  hat: iconUrl(IconDebateFhat),
  heading: iconUrl(IconDebateFheading),
  highlight: iconUrl(IconDebateFhighlite),
  normal: iconUrl(IconDebateFnormal),
  similar: iconUrl(IconDebateFsimilar),
  smallAll: iconUrl(IconDebateFsmallall),
  smallAllMore: iconUrl(IconDebateFsmallallmore),
  underlineToggle: iconUrl(IconDebateFtoggle),
  returns: iconUrl(IconDebateReturns),
  sideBySide: iconUrl(IconDebateSbs),
  block: iconUrl(IconDebateSblock),
  send: iconUrl(IconDebateSsend),
  save: iconUrl(IconDebateSpsave),
  fileSearch: iconUrl(IconDebateFilesearch),
  readSpeech: iconUrl(IconLaptopRead),
  tub: iconUrl(IconDebateTub),
  warrant: iconUrl(IconDebateWarrant),
  star: iconUrl(IconDebateStar),
} as const;

export type VerbatimIconName = keyof typeof VERBATIM_ICON;

/** Decorative `<img>` for a ribbon button or flyout row. */
export function verbatimIconImg(name: VerbatimIconName, extraClass = ""): string {
  const cls = extraClass ? `ribbon-verbatim-icon ${extraClass}` : "ribbon-verbatim-icon";
  return `<img class="${cls}" src="${VERBATIM_ICON[name]}" alt="" width="32" height="32" />`;
}
