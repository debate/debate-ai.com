/** @vitest-environment jsdom */
/**
 * @fileoverview Team coaching in Preferences: roster add/remove, assigning to
 * everyone or chosen students, deleting, what a student sees, and failures.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { TeamCoachingSection } from "../../../src/components/settings/sections/TeamCoachingSection";
import { bodyText, button, change, click, cleanup, flush, installDomShims, mockFetch, mount, toggle, type Route } from "../../helpers/dom";

interface State {
  students: string[];
  assignments: Array<Record<string, unknown>>;
  mine: Array<Record<string, unknown>>;
}
let state: State;

function routes(tier = "research-team", extra: Route[] = []): Route[] {
  return [
    ...extra,
    { match: "/api/stripe/subscription", respond: () => ({ tier }) },
    { method: "GET", match: "/api/team/students", respond: () => ({ students: state.students, max: 3 }) },
    {
      method: "GET",
      match: "/api/team/assignments",
      respond: () => ({ assignments: state.assignments, limits: { lessonPlans: 5, practiceDrills: 7 } }),
    },
    { match: "/api/team/my-assignments", respond: () => ({ assignments: state.mine }) },
    { method: "POST", match: "/api/team/", respond: { ok: true } },
    { method: "DELETE", match: "/api/team/", respond: { ok: true } },
  ];
}

const assignment = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  kind: "lesson-plan",
  title: `Plan ${id}`,
  body: "",
  studentEmails: null,
  dueAt: null,
  createdAt: "2024-01-01",
  ...extra,
});

const title = () => document.querySelector<HTMLInputElement>("input[placeholder=Title]")!;
const studentInput = () => document.querySelector<HTMLInputElement>("input[type=email]")!;

beforeAll(() => installDomShims());
beforeEach(() => {
  state = { students: ["a@x.com", "b@x.com"], assignments: [], mine: [] };
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function render(tier?: string, extra: Route[] = []) {
  const fetchMock = mockFetch(routes(tier, extra));
  mount(<TeamCoachingSection />);
  await flush();
  return fetchMock;
}

describe("TeamCoachingSection — visibility", () => {
  it("renders nothing for an account that is neither a coach nor a student", async () => {
    mockFetch(routes("free"));
    const view = mount(<TeamCoachingSection />);
    await flush();
    expect(view.container.innerHTML).toBe("");
  });

  it("says so when nothing could be loaded, and Try again brings the roster in", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("offline")) as unknown as typeof fetch;
    mount(<TeamCoachingSection />);
    await flush();
    expect(document.querySelector("[role=alert]")!.textContent).toContain("Couldn't check for team tools");
    expect(bodyText()).not.toContain("Students (");

    mockFetch(routes());
    click(button("Try again"));
    await flush();
    expect(document.querySelector("[role=alert]")).toBeNull();
    expect(bodyText()).toContain("Students (2 / 3)");
  });

  it("asks a busy plan lookup again by itself", async () => {
    const busy = () => new Response("{}", { status: 503, headers: { "Retry-After": "0" } });
    await render("research-team", [{ match: "/api/stripe/subscription", respond: busy, once: true }]);
    await flush();
    expect(document.querySelector("[role=alert]")).toBeNull();
    expect(bodyText()).toContain("Students (2 / 3)");
  });

  it("renders nothing for a signed-out visitor", async () => {
    mockFetch([{ match: "/api/team/my-assignments", respond: { error: "Sign in" }, status: 401 }, ...routes("free")]);
    const view = mount(<TeamCoachingSection />);
    await flush();
    expect(view.container.innerHTML).toBe("");
  });

  it("tells a student when their assignments couldn't be loaded", async () => {
    mockFetch([{ match: "/api/team/my-assignments", respond: { busy: true }, status: 503 }, ...routes("free")]);
    mount(<TeamCoachingSection />);
    await flush();
    expect(document.querySelector("[role=alert]")!.textContent).toContain("Couldn't check for team tools");
  });

  it("shows only 'Assigned to you' for a student on a free plan", async () => {
    state.mine = [assignment(9, { coachName: "Coach Kim", title: "Drill A", kind: "practice-drill", body: "Do it", dueAt: "2030-05-06T12:00:00Z" })];
    await render("free");
    const text = bodyText();
    expect(text).toContain("Assigned to you");
    expect(text).toContain("Practice drill: Drill A");
    expect(text).toContain("From Coach Kim");
    expect(text).toContain("Do it");
    expect(text).toContain("due ");
    expect(text).not.toContain("Students (");
    expect(document.body.textContent).not.toContain("Delete");
  });

  it("falls back to 'your coach' when the coach has no name", async () => {
    state.mine = [assignment(9, { coachName: null })];
    await render("free");
    expect(bodyText()).toContain("From your coach");
  });

  it("treats an unknown plan tier as not a coach", async () => {
    const { calls } = await render("nonsense-tier");
    expect(calls.some((c) => c.url.includes("/api/team/students"))).toBe(false);
  });

  it("copes with a plan route that errors", async () => {
    state.mine = [assignment(1, { coachName: "C" })];
    mockFetch([
      { match: "/api/stripe/subscription", respond: { error: "x" }, status: 500 },
      { match: "/api/team/my-assignments", respond: () => ({ assignments: state.mine }) },
    ]);
    mount(<TeamCoachingSection />);
    await flush();
    expect(bodyText()).toContain("Assigned to you");
    expect(bodyText()).not.toContain("Students (");
    expect(document.querySelector("[role=alert]")!.textContent).toContain("Some of this couldn't be loaded");
  });
});

describe("TeamCoachingSection — roster", () => {
  it("shows the roster count against the cap and the assignment totals", async () => {
    state.assignments = [assignment(1), assignment(2, { kind: "practice-drill" }), assignment(3)];
    await render();
    const text = bodyText();
    expect(text).toContain("Students (2 / 3)");
    expect(text).toContain("(2 / 5 lesson plans, 1 / 7 drills)");
  });

  it("adds a student, clears the field and reloads the roster", async () => {
    const { calls } = await render();
    expect(button("Add student").disabled).toBe(true);
    change(studentInput(), "new@x.com");
    state.students.push("new@x.com");
    click(button("Add student"));
    await flush();
    const post = calls.find((c) => c.method === "POST" && c.url === "/api/team/students")!;
    expect(post.body).toEqual({ email: "new@x.com" });
    expect(bodyText()).toContain("Students (3 / 3)");
    expect(document.querySelector("input[type=email]")).toBeNull();
  });

  it("removes a student with their address URL-encoded", async () => {
    state.students = ["a+b@x.com"];
    const { calls } = await render();
    state.students = [];
    click(button("Remove"));
    await flush();
    expect(calls.find((c) => c.method === "DELETE")!.url).toBe("/api/team/students?email=a%2Bb%40x.com");
    expect(bodyText()).toContain("Students (0 / 3)");
  });

  it("forgets a removed student as an assignment target", async () => {
    const { calls } = await render();
    toggle(document.querySelector<HTMLInputElement>("input[type=checkbox]")!);
    state.students = ["b@x.com"];
    click(button("Remove"));
    await flush();
    change(title(), "Plan");
    click(button("Assign"));
    await flush();
    expect(calls.find((c) => c.method === "POST" && c.url === "/api/team/assignments")!.body).toMatchObject({ studentEmails: null });
  });

  it("keeps the roster on screen, marked out of date, when the reload after a change fails", async () => {
    await render();
    mockFetch([{ method: "GET", match: "/api/", respond: { error: "x" }, status: 500 }, ...routes()]);
    click(button("Remove"));
    await flush();
    expect(bodyText()).toContain("Students (2 / 3)");
    expect(document.querySelector("[role=alert]")!.textContent).toContain("out of date");
  });

  it("drops the roster once the plan is read and has lapsed", async () => {
    await render();
    mockFetch(routes("free"));
    click(button("Remove"));
    await flush();
    expect(bodyText()).not.toContain("Students (");
  });

  it("shows the server's error when adding fails and keeps the email", async () => {
    await render("research-team", [{ method: "POST", match: "/api/team/students", respond: { error: "Roster full" }, status: 409 }]);
    change(studentInput(), "new@x.com");
    click(button("Add student"));
    await flush();
    expect(bodyText()).toContain("Roster full");
    expect(studentInput().value).toBe("new@x.com");
  });

  it("falls back to the status code when the error body has no message", async () => {
    await render("research-team", [{ method: "POST", match: "/api/team/students", respond: () => new Response("bad", { status: 502 }) }]);
    change(studentInput(), "new@x.com");
    click(button("Add student"));
    await flush();
    expect(bodyText()).toContain("Request failed (502)");
  });

  it("reports a network error and clears it on the next successful action", async () => {
    const { fn } = await render();
    const original = fn.getMockImplementation()!;
    fn.mockImplementationOnce(() => Promise.reject(new Error("offline")));
    change(studentInput(), "x@x.com");
    click(button("Add student"));
    await flush();
    expect(bodyText()).toContain("Network error.");
    fn.mockImplementation(original);
    click(button("Add student"));
    await flush();
    expect(bodyText()).not.toContain("Network error.");
  });

  it("hides the add form once the roster is full", async () => {
    state.students = ["a@x.com", "b@x.com", "c@x.com"];
    await render();
    expect(document.querySelector("input[type=email]")).toBeNull();
  });
});

describe("TeamCoachingSection — assignments", () => {
  it("keeps Assign disabled without a title or without students", async () => {
    await render();
    expect(button("Assign").disabled).toBe(true);
    change(title(), "   ");
    expect(button("Assign").disabled).toBe(true);
    change(title(), "Plan");
    expect(button("Assign").disabled).toBe(false);
  });

  it("disables Assign for an empty roster and offers no per-student targets", async () => {
    state.students = [];
    await render();
    change(title(), "Plan");
    expect(button("Assign").disabled).toBe(true);
    expect(document.querySelector("input[type=checkbox]")).toBeNull();
  });

  it("assigns to all students by default, then resets the form", async () => {
    const { calls } = await render();
    expect(bodyText()).toContain("For: all students");
    change(title(), "Cross-ex");
    change(document.querySelector("textarea")!, "Read chapter 2");
    change(document.querySelector("select")!, "practice-drill");
    change(document.querySelector("input[type=date]")!, "2030-01-02");
    click(button("Assign"));
    await flush();
    const post = calls.find((c) => c.method === "POST" && c.url === "/api/team/assignments")!;
    expect(post.body).toEqual({
      kind: "practice-drill",
      title: "Cross-ex",
      body: "Read chapter 2",
      dueAt: "2030-01-02",
      studentEmails: null,
    });
    expect(title().value).toBe("");
    expect(document.querySelector("textarea")!.value).toBe("");
    expect(document.querySelector<HTMLInputElement>("input[type=date]")!.value).toBe("");
  });

  it("targets only the chosen students and sends a null due date when blank", async () => {
    const { calls } = await render();
    const boxes = [...document.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
    toggle(boxes[1]);
    expect(bodyText()).not.toContain("For: all students");
    change(title(), "Targeted");
    click(button("Assign"));
    await flush();
    const post = calls.find((c) => c.method === "POST" && c.url === "/api/team/assignments")!;
    expect(post.body).toMatchObject({ studentEmails: ["b@x.com"], dueAt: null, kind: "lesson-plan" });
    expect([...document.querySelectorAll<HTMLInputElement>("input[type=checkbox]")].every((b) => !b.checked)).toBe(true);
  });

  it("can untick a target again", async () => {
    await render();
    const [first] = document.querySelectorAll<HTMLInputElement>("input[type=checkbox]");
    toggle(first);
    expect(bodyText()).not.toContain("For: all students");
    toggle(first);
    expect(bodyText()).toContain("For: all students");
  });

  it("lists assignments with who they are for and deletes one by id", async () => {
    state.assignments = [assignment(4, { studentEmails: ["a@x.com", "b@x.com"] }), assignment(5)];
    const { calls } = await render();
    expect(bodyText()).toContain("Lesson plan: Plan 4");
    expect(bodyText()).toContain("a@x.com, b@x.com");
    expect(bodyText()).toContain("All students");
    state.assignments = [assignment(5)];
    click(button("Delete"));
    await flush();
    expect(calls.find((c) => c.method === "DELETE")!.url).toBe("/api/team/assignments?id=4");
    expect(bodyText()).not.toContain("Plan 4");
  });

  it("keeps the form filled in when assigning fails", async () => {
    await render("research-team", [{ method: "POST", match: "/api/team/assignments", respond: { error: "Limit reached" }, status: 403 }]);
    change(title(), "Too many");
    click(button("Assign"));
    await flush();
    expect(bodyText()).toContain("Limit reached");
    expect(title().value).toBe("Too many");
  });
});
