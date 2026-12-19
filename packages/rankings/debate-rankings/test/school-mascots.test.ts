/**
 * @fileoverview Pins that every mascot icon export is mapped, and that a
 * school's long names and nicknames find the same mascot as its short name.
 */

import { describe, it, expect } from "vite-plus/test";
import * as mascotIcons from "@debate-ai/icons/mascots";
import { getSchoolMascot, SCHOOL_MASCOT_MAP } from "../src/leaderboard/lib/schoolMascots";

/** Icon export name → school logo key used in SCHOOL_MASCOT_MAP. */
const ICON_TO_KEY: Record<string, string> = {
  IconMascotDartmouth: "dartmouth",
  IconMascotEmory: "emory",
  IconMascotGeorgetown: "georgetown",
  IconMascotHarvard: "harvard",
  IconMascotIowa: "iowa",
  IconMascotKansas: "kansas",
  IconMascotMichigan: "michigan",
  IconMascotMichiganState: "michigan-state",
  IconMascotNorthwestern: "northwestern",
  IconMascotOklahoma: "oklahoma",
  IconMascotTexas: "texas",
  IconMascotUcBerkeley: "uc-berkeley",
  IconMascotWakeForest: "wake-forest",
};

describe("getSchoolMascot", () => {
  it("maps and exports every IconMascot* URL", () => {
    const iconNames = Object.keys(mascotIcons).sort();
    expect(iconNames).toEqual(Object.keys(ICON_TO_KEY).sort());
    for (const [iconName, key] of Object.entries(ICON_TO_KEY)) {
      expect(SCHOOL_MASCOT_MAP[key]).toBe(mascotIcons[iconName as keyof typeof mascotIcons]);
      expect(SCHOOL_MASCOT_MAP[key]).toMatch(/^https:\/\/i\.imgur\.com\//);
    }
  });

  it.each([
    ["University of Kansas", "kansas"],
    ["Kansas", "kansas"],
    ["Wake", "wake-forest"],
    ["Wake Forest University", "wake-forest"],
    ["Cal", "uc-berkeley"],
    ["University of California - Berkeley", "uc-berkeley"],
    ["University of Texas - Austin", "texas"],
    ["University of Texas at Austin", "texas"],
    ["The University of Texas at Austin", "texas"],
    ["Texas-Austin", "texas"],
    ["UT Austin", "texas"],
    ["Michigan St", "michigan-state"],
    ["OU", "oklahoma"],
    ["Michigan State University", "michigan-state"],
    ["University of Michigan", "michigan"],
    ["Dartmouth College", "dartmouth"],
    ["Harvard University", "harvard"],
    ["Harvard", "harvard"],
    ["St. Mark's School of Texas", "st-marks"],
  ])("finds %s", (school, key) => {
    expect(getSchoolMascot(school)).toBe(SCHOOL_MASCOT_MAP[key]);
  });

  it("uses the Imgur URLs for every listed school", () => {
    expect(SCHOOL_MASCOT_MAP.dartmouth).toBe("https://i.imgur.com/7el70jD.jpeg");
    expect(SCHOOL_MASCOT_MAP.emory).toBe("https://i.imgur.com/WskrHf4.jpeg");
    expect(SCHOOL_MASCOT_MAP.georgetown).toBe("https://i.imgur.com/FJlfxZV.jpeg");
    expect(SCHOOL_MASCOT_MAP.harvard).toBe("https://i.imgur.com/AKChnxG.png");
    expect(SCHOOL_MASCOT_MAP.iowa).toBe("https://i.imgur.com/HmwBaqb.jpeg");
    expect(SCHOOL_MASCOT_MAP.kansas).toBe("https://i.imgur.com/R6qUOfV.jpeg");
    expect(SCHOOL_MASCOT_MAP.michigan).toBe("https://i.imgur.com/EJMLeMC.jpeg");
    expect(SCHOOL_MASCOT_MAP["michigan-state"]).toBe("https://i.imgur.com/lWIPDud.jpeg");
    expect(SCHOOL_MASCOT_MAP.northwestern).toBe("https://i.imgur.com/yqT5UKO.jpeg");
    expect(SCHOOL_MASCOT_MAP.oklahoma).toBe("https://i.imgur.com/ACAMXAk.jpeg");
    expect(SCHOOL_MASCOT_MAP.texas).toBe("https://i.imgur.com/U1wc1xz.jpeg");
    expect(SCHOOL_MASCOT_MAP["uc-berkeley"]).toBe("https://i.imgur.com/4rUaNm6.jpeg");
    expect(SCHOOL_MASCOT_MAP["wake-forest"]).toBe("https://i.imgur.com/qbgnA5J.jpeg");
  });

  it("leaves schools without a mascot, and other campuses, without one", () => {
    expect(getSchoolMascot("Harvard-Westlake")).toBeNull();
    expect(getSchoolMascot("Harvard-Westlake School")).toBeNull();
    expect(getSchoolMascot("University of Texas - Dallas")).toBeNull();
    expect(getSchoolMascot("University of Texas at Dallas")).toBeNull();
    expect(getSchoolMascot("Kansas State University")).toBeNull();
    expect(getSchoolMascot("")).toBeNull();
    expect(getSchoolMascot(null)).toBeNull();
  });
});
