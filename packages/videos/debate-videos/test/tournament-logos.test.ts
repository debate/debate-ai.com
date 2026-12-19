/**
 * @fileoverview Pins that a tournament resolves to its host school's logo by
 * any spelling of the school, that every school png reaches the tournament
 * lookup, and that the Shirley shows Wake Forest's logo with a "Shirley" badge.
 */

import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vite-plus/test";
import {
  getTournamentBadge,
  getTournamentLogo,
} from "../src/components/videos/card/tournamentLogos";

/** Every college/HS wordmark (school-rank) and tournament-organization png (debate-icons). */
const SCHOOL_PNGS = [
  ...["colleges", "high-schools"].flatMap((folder) =>
    readdirSync(fileURLToPath(new URL(`../../../rankings/school-rank/${folder}`, import.meta.url))),
  ),
  ...readdirSync(fileURLToPath(new URL(`../../../rankings/debate-icons/organizations`, import.meta.url))),
]
  .filter((file) => file.endsWith(".png"))
  .map((file) => file.replace(/\.png$/, ""))
  .filter((name) => name !== "debate-ai");

describe("getTournamentLogo", () => {
  it.each(SCHOOL_PNGS)("resolves the %s logo", (name) => {
    expect(getTournamentLogo(name.replace(/-/g, " "))).toBeTruthy();
  });

  it.each(["Shirley", "2025 Shirley", "Shirley 2019 Rd 6", "Franklin R. Shirley Classic"])(
    "shows Wake Forest's logo for %s",
    (name) => {
      expect(getTournamentLogo(name)).toBe(getTournamentLogo("Wake Forest"));
      expect(getTournamentBadge(name)).toBe("Shirley");
    },
  );

  it.each([
    "Southern Bell Forum",
    "2025 Southern Bell Forum",
    "Southern Bell",
    "Southern Bell Forum Round Robin",
    "MBA Southern Bell",
    "MBA Round Robin",
    "Montgomery Bell Round Robin",
    "Montgomery Bell Academy Invitational",
  ])("shows Montgomery Bell's logo for %s", (name) => {
    expect(getTournamentLogo(name)).toBeTruthy();
    expect(getTournamentLogo(name)).toBe(getTournamentLogo("Montgomery Bell"));
    expect(getTournamentBadge(name)).toBeNull();
  });

  it.each(["Trevian", "Trevian Invitational", "2024 Trevian Invitational", "Trevian 2023 Round Robin"])(
    "shows New Trier's logo for %s",
    (name) => {
      expect(getTournamentLogo(name)).toBe(getTournamentLogo("New Trier"));
      expect(getTournamentLogo(name)).toBeTruthy();
    },
  );

  it("badges nothing but the Shirley", () => {
    expect(getTournamentBadge("Wake Forest")).toBeNull();
    expect(getTournamentBadge("Harvard 2024")).toBeNull();
  });

  it.each([
    ["University of KY", "Kentucky"],
    ["University of Kentucky 2018", "Kentucky"],
    ["Bronx", "Bronx Science"],
    ["Glenbrook South", "GBS"],
    ["Dartmouth RR 2024", "Dartmouth"],
    ["NSDA Nationals", "NSDA"],
    ["USC", "Southern California"],
  ])("resolves %s like %s", (long, short) => {
    expect(getTournamentLogo(long)).toBeTruthy();
    expect(getTournamentLogo(long)).toBe(getTournamentLogo(short));
  });

  it("keeps Glenbrook South off Glenbrook North's logo", () => {
    expect(getTournamentLogo("Glenbrook South")).not.toBe(getTournamentLogo("Glenbrook North"));
  });
});
