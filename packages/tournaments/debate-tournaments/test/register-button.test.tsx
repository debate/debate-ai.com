// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { TournamentRegisterButton } from "../src/ui/TournamentRegisterButton";
import { byText, click, render, settle, text, type as typeInto, unmountAll } from "./helpers/dom";

afterEach(() => {
  unmountAll();
  vi.unstubAllGlobals();
});

function mockFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => handler(String(input), init)),
  );
}

describe("TournamentRegisterButton", () => {
  it("points signed-out visitors at login", async () => {
    mockFetch(() => new Response(JSON.stringify({ error: "Sign in" }), { status: 401 }));
    const el = await render(<TournamentRegisterButton target={{ tournId: 5, tournName: "Yale" }} />);
    await settle(10);
    const link = el.querySelector('a[href^="/login"]');
    expect(link?.textContent).toContain("Register");
    expect(link?.className).toContain("border");
    expect(link?.className).not.toContain("bg-primary");
  });

  it("registers interest and shows Registered", async () => {
    let registered = false;
    mockFetch((url, init) => {
      if (url.includes("tournament-registrations") && (!init || init.method === "GET" || !init.method)) {
        return new Response(JSON.stringify({ registered, registration: registered ? { id: "r1", school: "HS", note: "" } : null }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (init?.method === "POST") {
        registered = true;
        const body = JSON.parse(String(init.body));
        expect(body).toMatchObject({ tournId: 5, tournName: "Yale", school: "Debate HS" });
        return new Response(
          JSON.stringify({ registered: true, registration: { id: "r1", school: body.school, note: body.note ?? "" } }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response("{}", { status: 404 });
    });

    const el = await render(<TournamentRegisterButton target={{ tournId: 5, tournName: "Yale", tournSource: "tabroom" }} />);
    await settle(10);
    expect(text(el)).toContain("Register");
    const register = [...el.querySelectorAll("button")].find((b) => b.textContent?.includes("Register"))!;
    expect(register.className).toContain("border");
    expect(register.className).not.toContain("bg-primary");
    await click(register);
    await typeInto(el.querySelector('input[placeholder="School or team"]'), "Debate HS");
    await click([...el.querySelectorAll("button")].find((b) => b.getAttribute("type") === "submit")!);
    await settle(10);
    expect(text(el)).toContain("Registered");
  });

  describe("when what is already stored can't be loaded", () => {
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    const busy = () => json({ error: "The server is busy. Try again in a few seconds.", busy: true }, 503);
    const saved = () => json({ registered: true, registration: { id: "r1", school: "Debate HS", note: "LD varsity" } });
    const judging = () =>
      json({ signedIn: true, mine: { id: "j1", school: "Fairfax", volunteer: true, paid: true, formats: ["ld"], note: "Saturday" } });

    /** Mounts the button and opens its modal. `answers.teams` / `answers.judges` can be swapped between clicks. */
    async function open(answers: { teams: () => Response; judges: () => Response }) {
      const writes: string[] = [];
      mockFetch((url, init) => {
        if (init?.method && init.method !== "GET") writes.push(url);
        if (url.includes("tournament-registrations")) return answers.teams();
        if (url.includes("tournament-judge-signups")) return answers.judges();
        return json({}, 404);
      });
      const el = await render(<TournamentRegisterButton target={{ tournId: 5, tournName: "Yale" }} />);
      await settle(10);
      await click(el.querySelector('button[aria-haspopup="dialog"]'));
      await settle(10);
      const section = (title: string) => byText(el, "h3", title)!.closest("section")!;
      return { el, writes, teams: () => section("Register teams"), judges: () => section("Sign up to judge") };
    }

    it.each([
      ["the server is busy", busy, "The server is busy"],
      ["the answer can't be read", () => new Response("<html>"), "Could not load registration."],
    ])("offers Try again instead of a blank teams form when %s", async (_name, failure, message) => {
      const answers = { teams: failure, judges: judging };
      const { el, writes, teams } = await open(answers);
      expect(el.querySelector('a[href^="/login"]')).toBeNull();
      expect(text(teams().querySelector('[role="alert"]'))).toContain(message);
      expect(teams().querySelector("form")).toBeNull();

      answers.teams = saved;
      await click(byText(teams(), "button", "Try again"));
      await settle(10);
      expect(teams().querySelector<HTMLInputElement>('input[placeholder="School or team"]')!.value).toBe("Debate HS");
      expect(byText(teams(), "button", "Update")).not.toBeNull();
      expect(writes).toEqual([]);
    });

    it.each([
      ["the server is busy", busy],
      ["the answer can't be read", () => new Response("<html>")],
    ])("offers Try again instead of a blank judge form when %s", async (_name, failure) => {
      const answers = { teams: saved, judges: failure as () => Response };
      const { writes, teams, judges } = await open(answers);
      expect(teams().querySelector("form")).not.toBeNull();
      expect(text(judges().querySelector('[role="alert"]'))).toContain("Could not load your judge signup.");
      expect(judges().querySelector("form")).toBeNull();

      answers.judges = judging;
      await click(byText(judges(), "button", "Try again"));
      await settle(10);
      expect(judges().querySelector("textarea")!.value).toBe("Saturday");
      expect(byText(judges(), "button", "Update judge signup")).not.toBeNull();
      expect(writes).toEqual([]);
    });

    it("keeps what was typed when saving is refused", async () => {
      const answers = { teams: () => json({ registered: false, registration: null }), judges: judging };
      const { el, teams } = await open(answers);
      await typeInto(teams().querySelector('input[placeholder="School or team"]'), "New HS");
      answers.teams = busy;
      await click(byText(teams(), "button", "Register"));
      await settle(10);
      expect(text(teams().querySelector('[role="alert"]'))).toContain("The server is busy");
      expect(teams().querySelector<HTMLInputElement>('input[placeholder="School or team"]')!.value).toBe("New HS");
      expect(el.querySelector('a[href^="/login"]')).toBeNull();
    });
  });
});
