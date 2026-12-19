import { describe, expect, it } from "vite-plus/test";
import { createTournamentsHandler } from "../src/api/handler";
import { DEMO_TOURN_ID } from "../src/host/demo-account";
import type { D1DatabaseLike } from "../src/db/d1-types";

function brokenD1(thrown: unknown): D1DatabaseLike {
  const fail = () => {
    throw thrown;
  };
  return { prepare: fail, batch: fail, exec: fail } as unknown as D1DatabaseLike;
}

function callWith(d1: D1DatabaseLike) {
  const handler = createTournamentsHandler({
    basePath: "/api/tabroom",
    getDb: () => d1,
    getUser: (req) => (req.headers.get("x-user") ? { email: req.headers.get("x-user") } : null),
  });
  return async (path: string, init: RequestInit & { user?: string; json?: unknown } = {}) => {
    const headers = new Headers(init.headers);
    if (init.user) headers.set("x-user", init.user);
    if (init.json !== undefined) headers.set("content-type", "application/json");
    const res = await handler(
      new Request(`https://debate-ai.test/api/tabroom${path}`, {
        ...init,
        headers,
        body: init.json === undefined ? init.body : JSON.stringify(init.json),
      }),
    );
    return { status: res.status, body: (await res.json()) as any };
  };
}

describe("host routes when the database fails", () => {
  const call = callWith(brokenD1(new Error("database offline")));

  it.each([
    ["the demo seed", "/host/demo", { method: "POST" }],
    ["a demo reset", "/host/demo/reset", { method: "POST" }],
    ["the demo admin view", `/host/tourns/${DEMO_TOURN_ID}/admin`, {}],
    ["a demo round", "/host/demo/rounds/5/sections", {}],
    ["my tournaments", "/host/tourns", { user: "host@example.com" }],
    ["deleting a tournament", "/host/tourns/7", { method: "DELETE", user: "host@example.com" }],
  ])("answers 500 with the database's message for %s", async (_name, path, init) => {
    const res = await call(path, init as RequestInit);
    expect(res.status).toBe(500);
    expect(res.body.detail).toBe("database offline");
  });

  it("answers 500 for a demo edit and for creating a tournament", async () => {
    expect(await call("/host/demo/edit", { method: "POST", json: { kind: "entry", id: 1, name: "x" } })).toMatchObject({
      status: 500,
      body: { detail: "database offline" },
    });
    const created = await call("/host/tourns", {
      method: "POST",
      user: "host@example.com",
      json: { name: "Cup", start: "2030-03-01T09:00:00-08:00", end: "2030-03-02T18:00:00-08:00", events: [{ format: "ld" }] },
    });
    expect(created).toMatchObject({ status: 500, body: { detail: "database offline" } });
  });
});

describe("host routes when the failure carries no message", () => {
  const call = callWith(brokenD1("plain string"));

  it("falls back to each route's own wording", async () => {
    expect((await call("/host/demo", { method: "POST" })).body.detail).toBe("Could not load the demo tournament.");
    expect((await call("/host/demo/reset", { method: "POST" })).body.detail).toBe("Could not reset the demo tournament.");
    expect((await call(`/host/tourns/${DEMO_TOURN_ID}/admin`)).body.detail).toBe("Could not load the admin view.");
    expect((await call("/host/demo/rounds/5/sections")).body.detail).toBe("Could not load that round.");
    expect((await call("/host/tourns", { user: "a@b.c" })).body.detail).toBe("Could not load your tournaments.");
    expect((await call("/host/tourns/7", { method: "DELETE", user: "a@b.c" })).body.detail).toBe("Could not delete that tournament.");
    expect((await call("/host/demo/edit", { method: "POST", json: { kind: "judge", id: 2 } })).body.detail).toBe("Could not save that edit.");
  });
});

describe("host route validation", () => {
  const call = callWith(brokenD1(new Error("unused")));

  it("rejects bad ids before touching the database", async () => {
    expect((await call("/host/tourns/0/admin")).status).toBe(404);
    expect((await call("/host/tourns/abc/admin")).status).toBe(404);
    expect((await call("/host/demo/rounds/0/sections")).status).toBe(404);
    expect((await call("/host/demo/rounds/x/sections")).status).toBe(404);
  });

  it("requires a signed-in host to list and create tournaments", async () => {
    expect((await call("/host/tourns")).status).toBe(401);
    expect((await call("/host/tourns", { method: "POST", json: {} })).status).toBe(401);
    expect((await call("/host/tourns/7", { method: "DELETE" })).status).toBe(401);
  });

  it("answers 400 with the first issue for an invalid demo edit or tournament", async () => {
    const edit = await call("/host/demo/edit", { method: "POST", json: { kind: "nope" } });
    expect(edit.status).toBe(400);
    expect(typeof edit.body.detail).toBe("string");

    const bad = await call("/host/tourns", {
      method: "POST",
      user: "host@example.com",
      json: {
        name: "Cup",
        start: "2030-03-01T09:00:00-08:00",
        end: "2030-03-02T18:00:00-08:00",
        regStart: "2030-02-10T00:00:00-08:00",
        regEnd: "2030-02-01T00:00:00-08:00",
        events: [{ format: "ld" }],
      },
    });
    expect(bad.status).toBe(400);
    expect(bad.body.issues.length).toBeGreaterThan(0);
    expect(bad.body.issues[0]).toHaveProperty("path");
  });
});
