// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { TournamentJudgeSignupDialog, tournamentWeekendKey } from "../src/ui/TournamentJudgeSignupDialog";
import { byText, click, render, settle, submit, text, type as typeInto, unmountAll } from "./helpers/dom";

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

  describe("with a signup and a school post already saved", () => {
    const mine = { id: "s1", name: "Ada", school: "Fairfax", volunteer: false, paid: true, formats: [] as string[], note: "Saturday only" };
    const myNeed = { id: "n1", school: "Madison", event: "Novice LD", judgesNeeded: 3, kind: "paid", offer: "$200", note: "Two entries" };
    const saved = () => Response.json({ signedIn: true, signups: [mine], needs: [myNeed], mine, myNeed });
    const busy = () => Response.json({ error: "The server is busy. Try again in a few seconds.", busy: true }, { status: 503 });
    const unreadable = () => new Response("<html>");
    const events = [{ id: 1, abbr: "VLD", name: "LD", type: "debate", fee: 40 }];

    interface Answers {
      board: () => Response | Promise<Response>;
      write?: (body: Record<string, unknown> | null) => Response;
      pool?: () => Response;
    }

    /** Mounts the dialog open. `answers` can be changed between steps. */
    async function open(answers: Answers) {
      const writes: (Record<string, unknown> | null)[] = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string, init?: RequestInit) => {
          if (String(url).includes("/api/judge-pool")) return answers.pool?.() ?? Response.json({ pool: [] });
          if (!init?.method) return answers.board();
          const body = init.body ? JSON.parse(String(init.body)) : null;
          writes.push(body);
          return answers.write?.(body) ?? Response.json({ ok: true });
        }),
      );
      const el = await render(<TournamentJudgeSignupDialog open tournId={7} tournName="WASDL" events={events} onClose={() => undefined} />);
      await settle(10);
      const field = (id: string) => el.querySelector<HTMLInputElement>(`#${id}`)!;
      return { el, writes, field, signupForm: () => field("judge-signup-note").closest("form") };
    }

    it.each([
      ["the server is busy", busy, "The server is busy"],
      ["the answer can't be read", unreadable, "Could not load judge signups."],
    ])("offers Try again instead of blank forms when %s", async (_name, failure, message) => {
      const answers: Answers = { board: failure };
      const { el, writes, field } = await open(answers);
      expect(text(el.querySelector('[role="alert"]'))).toContain(message);
      expect(el.querySelector("form")).toBeNull();
      expect(text(el)).not.toContain("No volunteer judges have signed up yet.");

      answers.board = saved;
      await click(byText(el, "button", "Try again"));
      await settle(10);
      expect(el.querySelector('[role="alert"]')).toBeNull();
      expect(field("judge-signup-note").value).toBe("Saturday only");
      expect(field("judge-need-event").value).toBe("Novice LD");
      expect(writes).toEqual([]);
    });

    it("shows no form while the saved rows are still loading", async () => {
      let answer!: (res: Response) => void;
      const { el, field } = await open({ board: () => new Promise<Response>((resolve) => (answer = resolve)) });
      expect(el.querySelector("form")).toBeNull();
      answer(saved());
      await settle(10);
      expect(field("judge-signup-school").value).toBe("Fairfax");
    });

    it("shows a signup saved without formats as it is, not with the tournament's formats ticked", async () => {
      const { signupForm } = await open({ board: saved });
      const checked = [...signupForm()!.querySelectorAll<HTMLInputElement>("input[type=checkbox]:checked")];
      expect(checked.map((box) => text(box.parentElement).trim())).toEqual(["Available for paid jobs"]);
    });

    it("keeps unsaved text in the school post when the signup is saved", async () => {
      const { field, signupForm, writes } = await open({ board: saved, write: () => Response.json({ signup: mine }) });
      await typeInto(field("judge-need-note"), "Now four entries");
      await submit(signupForm());
      await settle(10);
      expect(writes).toHaveLength(1);
      expect(field("judge-need-note").value).toBe("Now four entries");
    });

    it("lists the viewer in the Judge Pool section after volunteering puts them there", async () => {
      const answers: Answers = { board: saved, write: () => Response.json({ signup: mine }) };
      const { el, signupForm } = await open(answers);
      expect(text(el)).not.toContain("Pat Judge");
      answers.pool = () => Response.json({ pool: [{ judge: { id: "j1", name: "Pat Judge" }, weekends: [], formats: [], states: [], canTravel: false }] });
      await submit(signupForm());
      await settle(10);
      expect(text(el)).toContain("Pat Judge");
    });

    it("says the save worked when only the refresh after it fails", async () => {
      const answers: Answers = {
        board: () => Response.json({ signedIn: true, signups: [], needs: [], mine: null, myNeed: null }),
        write: () => Response.json({ signup: mine }),
      };
      const { el, field, signupForm } = await open(answers);
      await typeInto(field("judge-signup-note"), "Saturday only");
      answers.board = busy;
      await submit(signupForm());
      await settle(10);
      expect(text(el.querySelector('[role="alert"]'))).toContain("Your change was saved");
      expect(byText(el, "button", "Update signup")).not.toBeNull();
      expect(field("judge-signup-note").value).toBe("Saturday only");
    });

    it("keeps unsaved text in the signup when the school post is saved", async () => {
      const { field, writes } = await open({ board: saved, write: () => Response.json({ need: myNeed }) });
      await typeInto(field("judge-signup-note"), "Sunday too");
      await typeInto(field("judge-need-count"), "4");
      await submit(field("judge-need-note").closest("form"));
      await settle(10);
      expect(writes).toEqual([expect.objectContaining({ kind: "need", tournId: 7, school: "Madison", judgesNeeded: 4, needKind: "paid" })]);
      expect(field("judge-signup-note").value).toBe("Sunday too");
    });

    it.each([
      ["Withdraw signup", "Sign up to judge", "Update school post"],
      ["Remove school post", "Post that we need judges", "Update signup"],
    ])("%s removes only that row, even when the refresh after it fails", async (button, offered, untouched) => {
      const answers: Answers = { board: saved };
      const { el, writes } = await open(answers);
      answers.board = busy;
      await click(byText(el, "button", button));
      await settle(10);
      expect(writes).toHaveLength(1);
      expect(byText(el, "button", button)).toBeNull();
      expect(byText(el, "button", offered)).not.toBeNull();
      expect(byText(el, "button", untouched)).not.toBeNull();
    });

    it("keeps what was typed when saving is refused", async () => {
      const { el, field, signupForm } = await open({ board: saved, write: busy });
      await typeInto(field("judge-signup-note"), "Sunday too");
      await submit(signupForm());
      await settle(10);
      expect(text(el.querySelector('[role="alert"]'))).toContain("The server is busy");
      expect(field("judge-signup-note").value).toBe("Sunday too");
    });

    it("still shows the forms when the Judge Pool can't be reached", async () => {
      const { el, field } = await open({
        board: saved,
        pool: () => {
          throw new TypeError("Failed to fetch");
        },
      });
      expect(el.querySelector('[role="alert"]')).toBeNull();
      expect(field("judge-signup-school").value).toBe("Fairfax");
    });
  });
});
