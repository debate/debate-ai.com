// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { TournamentJudgeSignupDialog, tournamentWeekendKey } from "../src/ui/TournamentJudgeSignupDialog";
import { click, render, settle, text, unmountAll } from "./helpers/dom";

afterEach(() => {
  unmountAll();
  vi.unstubAllGlobals();
});

describe("tournamentWeekendKey", () => {
  it("uses the Saturday of the weekend the tournament starts", () => {
    expect(tournamentWeekendKey("2026-12-19T13:00:00Z")).toBe("2026-12-19");
    expect(tournamentWeekendKey("2026-12-18T13:00:00Z")).toBe("2026-12-19");
    expect(tournamentWeekendKey("2026-12-20T13:00:00Z")).toBe("2026-12-19");
  });
});

describe("TournamentJudgeSignupDialog", () => {
  it("renders nothing while closed", async () => {
    const el = await render(
      <TournamentJudgeSignupDialog open={false} tournId={7} tournName="WASDL" onClose={() => undefined} />,
    );
    expect(el.querySelector("[role=dialog]")).toBeNull();
  });

  it("shows volunteer, paid jobs and school needs from the tournament board", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/api/judge-pool") && !String(url).includes("hires")) {
          return Response.json({
            pool: [{ judge: { id: "j1", name: "Pat Judge" }, weekends: ["2026-12-19"], formats: ["ld"], states: ["VA"], canTravel: false }],
          });
        }
        return Response.json({
          signedIn: true,
          signups: [
            { name: "Ada", school: "Fairfax", volunteer: true, paid: false, formats: ["ld"], note: "Varsity LD" },
            { name: "Bo", school: "Yorktown", volunteer: false, paid: true, formats: ["policy"], note: "" },
          ],
          needs: [{ school: "Madison", event: "Novice LD", judgesNeeded: 2, kind: "paid", offer: "$200", note: "Two entries" }],
          mine: null,
          myNeed: null,
        });
      }),
    );
    let closed = false;
    const el = await render(
      <TournamentJudgeSignupDialog
        open
        tournId={42420}
        tournName="WASDL"
        start="2026-12-19T13:00:00Z"
        state="VA"
        events={[{ id: 1, abbr: "VLD", name: "LD Debate - Varsity", type: "debate", fee: 40 }]}
        onClose={() => {
          closed = true;
        }}
      />,
    );
    await settle();
    const dialog = el.querySelector("[role=dialog]")!;
    expect(text(dialog)).toContain("Sign up to judge");
    expect(text(dialog)).toContain("Ada");
    expect(text(dialog)).toContain("Bo");
    expect(text(dialog)).toContain("Pat Judge");
    expect(text(dialog)).toContain("Madison");
    expect(text(dialog)).toContain("needs 2 judges for Novice LD");
    await click(el.querySelector("[aria-label='Close judge signup']"));
    expect(closed).toBe(true);
  });
});
