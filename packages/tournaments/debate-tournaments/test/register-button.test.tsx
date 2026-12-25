// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { TournamentRegisterButton } from "../src/ui/TournamentRegisterButton";
import { click, render, settle, text, type as typeInto, unmountAll } from "./helpers/dom";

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
});
