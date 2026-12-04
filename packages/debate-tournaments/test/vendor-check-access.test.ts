/**
 * Pure RBAC helpers from vendored Tabroom authorization — no DB required.
 */
import { describe, expect, it } from "vitest";
import { checkAccess, createActor, getPerson, requirePerson, requireSiteAdmin, requireAccess } from "../vendor/tabroom-build/indexcards/api/middleware/auth/authorization.js";
import { resourceKey } from "../vendor/tabroom-build/indexcards/api/middleware/auth/buildTarget.js";
import type { Target } from "../vendor/tabroom-build/indexcards/api/middleware/auth/buildTarget.js";

const tournTarget = (id = 1): Target => ({ id, resource: "tourn", tournId: id });
const eventTarget = (id = 5): Target => ({
  id,
  resource: "event",
  eventId: id,
  categoryId: 2,
  tournId: 1,
});
const panelTarget = (): Target => ({
  id: 50,
  resource: "panel",
  panelId: 50,
  roundId: 9,
  eventId: 5,
  categoryId: 2,
  tournId: 1,
});

describe("resourceKey", () => {
  it("formats numeric and composite ballot ids", () => {
    expect(resourceKey("tourn", 12)).toBe("tourn:12");
    expect(resourceKey("ballot", { judgeId: 3, panelId: 9 })).toBe("ballot:judgeId=3,panelId=9");
  });
});

describe("checkAccess", () => {
  it("denies empty or non-array perms", () => {
    expect(checkAccess("tourn", "read", tournTarget(), null as never)).toBe(false);
    expect(checkAccess("tourn", "read", tournTarget(), [])).toBe(false);
  });

  it("grants owner full access on the scoped resource", () => {
    expect(
      checkAccess("tourn", "write", tournTarget(7), [{ role: "owner", scope: "tourn", id: 7 }]),
    ).toBe(true);
    expect(
      checkAccess("tourn", "write", tournTarget(8), [{ role: "owner", scope: "tourn", id: 7 }]),
    ).toBe(false);
  });

  it("inherits child access from a tourn tabber and respects notActions", () => {
    const perms = [{ role: "tabber", scope: "tourn", id: 1 }];
    expect(checkAccess("event", "read", eventTarget(), perms)).toBe(true);
    expect(checkAccess("panel", "write", panelTarget(), perms)).toBe(true);
    // tabber cannot take tourn/owner even on the tourn itself
    expect(checkAccess("tourn", "owner", tournTarget(), perms)).toBe(false);
  });

  it("honours self role for ballot actions and action hierarchy", () => {
    const judgeTarget: Target = {
      id: 10,
      resource: "judge",
      judgeId: 10,
      categoryId: 2,
      tournId: 1,
    };
    const perms = [{ role: "self", scope: "judge", id: 10 }];
    expect(checkAccess("judge", "read", judgeTarget, perms)).toBe(true);
    expect(checkAccess("judge", "check", judgeTarget, perms)).toBe(true);
    expect(checkAccess("judge", "write", judgeTarget, perms)).toBe(false);
  });

  it("throws when a role is unknown", () => {
    expect(() =>
      checkAccess("tourn", "read", tournTarget(), [{ role: "wizard", scope: "tourn", id: 1 } as never]),
    ).toThrow(/not implemented/i);
  });

  it("uses chapterAdmin and prefs roles", () => {
    const chapter: Target = { id: 3, resource: "chapter" };
    expect(
      checkAccess("chapter", "write", chapter, [{ role: "chapterAdmin", scope: "chapter", id: 3 }]),
    ).toBe(true);
    expect(
      checkAccess("chapter", "owner", chapter, [{ role: "chapterAdmin", scope: "chapter", id: 3 }]),
    ).toBe(false);
    expect(
      checkAccess("chapter", "prefs", chapter, [{ role: "prefs", scope: "chapter", id: 3 }]),
    ).toBe(true);
  });
});

describe("createActor / require* middleware", () => {
  it("builds anonymous and person actors", async () => {
    const anon = createActor({} as never, null);
    expect(anon.type).toBe("anonymous");
    expect(await anon.can("tourn", "read", 1)).toBe(false);
    await expect(anon.assert("tourn", "read", 1)).rejects.toMatchObject({ code: "AUTH_FORBIDDEN" });
    expect(anon.allowedIds("tourn", "read")).toEqual({ all: false, ids: [] });
    anon.grant([]);

    const admin = createActor({} as never, { id: 1, site_admin: true } as never);
    expect(admin.type).toBe("person");
    expect(await admin.can("tourn", "write", 99)).toBe(true);
    expect(admin.allowedIds("tourn", "read")).toEqual({ all: true, ids: [] });
  });

  it("lists allowed ids from granted roles and rejects invalid can() calls", async () => {
    const actor = createActor({} as never, { id: 2, site_admin: false } as never);
    actor.grant([
      { role: "owner", scope: "tourn", id: 7 },
      { role: "tabber", scope: "tourn", id: 8 },
      { role: "self", scope: "judge", id: 10 },
      { role: "prefs", scope: "chapter", id: 3, tournId: 7 } as never,
    ]);
    expect(actor.allowedIds("tourn", "read")).toEqual({ all: false, ids: expect.arrayContaining([7, 8]) });
    expect(actor.allowedIds("event", "read").all).toBe(true);
    expect(actor.allowedIds("judge", "read").ids).toContain(10);
    expect(() => actor.allowedIds("", "read")).toThrow(/Invalid auth call/);
    await expect(actor.can("", "read", 1)).rejects.toThrow(/Invalid auth call/);
  });

  it("requirePerson / requireSiteAdmin / getPerson gate requests", () => {
    let nextCount = 0;
    const next = () => {
      nextCount += 1;
    };
    const res = {
      statusCode: 0,
      body: null as unknown,
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      type() {
        return this;
      },
      json(body: unknown) {
        this.body = body;
        return this;
      },
    };

    requirePerson({ person: null, actor: { type: "anonymous" } } as never, res as never, next);
    expect(res.statusCode).toBe(401);
    expect(nextCount).toBe(0);

    requirePerson(
      { person: { id: 1 }, actor: { type: "person", Person: { id: 1 } } } as never,
      res as never,
      next,
    );
    expect(nextCount).toBe(1);

    requireSiteAdmin({ actor: null } as never, res as never, next);
    expect(res.statusCode).toBe(401);
    requireSiteAdmin({ actor: { Person: { site_admin: false } } } as never, res as never, next);
    expect(res.statusCode).toBe(403);
    requireSiteAdmin({ actor: { Person: { site_admin: true } } } as never, res as never, next);
    expect(nextCount).toBe(2);

    expect(() => getPerson({ person: null } as never)).toThrow(/not Authenticated/i);
    expect(getPerson({ person: { id: 9 } } as never)).toEqual({ id: 9 });
  });

  it("requireAccess rejects anonymous and forbidden actors", async () => {
    const res = {
      statusCode: 0,
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      type() {
        return this;
      },
      json() {
        return this;
      },
    };
    let nextCalled = false;
    const mw = requireAccess("tourn", "read");
    await mw({ actor: { type: "anonymous" }, params: { tournId: "1" } } as never, res as never, () => {
      nextCalled = true;
    });
    expect(nextCalled).toBe(false);
    expect(res.statusCode).toBe(401);

    const forbidden = {
      type: "person",
      assert: async () => {
        const err = new Error("Forbidden") as Error & { code: string; status: number };
        err.code = "AUTH_FORBIDDEN";
        err.status = 403;
        throw err;
      },
    };
    await mw({ actor: forbidden, params: { tournId: "1" } } as never, res as never, () => {
      nextCalled = true;
    });
    expect(res.statusCode).toBe(403);

    const ok = {
      type: "person",
      assert: async () => {},
    };
    nextCalled = false;
    await mw({ actor: ok, params: { tournId: "1" } } as never, res as never, () => {
      nextCalled = true;
    });
    expect(nextCalled).toBe(true);
  });
});
