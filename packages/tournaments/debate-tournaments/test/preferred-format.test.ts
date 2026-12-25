// @vitest-environment jsdom
import { describe, expect, it } from "vite-plus/test";
import { eventMatchesPreferred, readPreferredDebateStyle } from "../src/ui/preferred-format";

describe("preferred debate format", () => {
  it("reads the Debate style index from the settings blob", () => {
    localStorage.setItem("settings", JSON.stringify({ debateStyle: 2 }));
    expect(readPreferredDebateStyle()).toBe("policy");
    localStorage.setItem("settings", JSON.stringify({ debateStyle: 5 }));
    expect(readPreferredDebateStyle()).toBe("congress");
    localStorage.removeItem("settings");
    expect(readPreferredDebateStyle()).toBeNull();
  });

  it("matches tournament divisions to the preferred style", () => {
    expect(eventMatchesPreferred({ name: "Varsity LD", abbr: "VLD", type: "debate" }, "ld")).toBe(true);
    expect(eventMatchesPreferred({ name: "Policy Debate - Varsity", abbr: "PD-V", type: "debate" }, "policy")).toBe(true);
    expect(eventMatchesPreferred({ name: "Student Congress", abbr: "CNGRS", type: "congress" }, "congress")).toBe(true);
    expect(eventMatchesPreferred({ name: "Varsity LD", abbr: "VLD", type: "debate" }, "policy")).toBe(false);
  });
});
