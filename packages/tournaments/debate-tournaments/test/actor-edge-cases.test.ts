import { beforeAll, describe, expect, it } from "vite-plus/test";
import { actorForHostUser, anonymousActor, findPersonByEmail, findPersonPermissions, permissionActor, type TabroomPerson } from "../src/api/actor";
import { runWithTabroomDb } from "../src/db/runtime";
import { applyTabroomSchema, createSqliteD1 } from "./helpers/sqlite-d1";

const person = (over: Partial<TabroomPerson> = {}): TabroomPerson => ({ id: 1, first: "A", last: "B", email: "a@b.c", site_admin: 0, ...over });
const perm = (tourn: number, tag: string | null) => ({ tourn, tag, event: null, category: null });

describe("anonymous actor", () => {
  it("can do nothing and has no allowed tournaments", async () => {
    expect(anonymousActor.type).toBe("anonymous");
    expect(await anonymousActor.can("tourn", "read", 1)).toBe(false);
    expect(anonymousActor.allowedIds()).toEqual({ all: false, ids: [] });
    await expect(anonymousActor.assert("tourn", "read")).rejects.toMatchObject({ status: 403, code: "AUTH_FORBIDDEN" });
  });
});

describe("permissionActor", () => {
  const actor = permissionActor(person({ id: 7 }), [perm(10, "owner"), perm(11, "admin"), perm(12, "editor"), perm(13, "unknown"), perm(14, null), perm(10, "editor")]);

  it("carries the person", () => {
    expect(actor).toMatchObject({ type: "person", id: 7, Person: { id: 7 } });
  });

  it("ranks owner above admin above editor for one tournament", async () => {
    expect(await actor.can("tourn", "owner", 10)).toBe(true);
    expect(await actor.can("tourn", "owner", 11)).toBe(false);
    expect(await actor.can("tourn", "update", 11)).toBe(true);
    expect(await actor.can("tourn", "update", 12)).toBe(false);
    expect(await actor.can("tourn", "read", 12)).toBe(true);
    expect(await actor.can("tourn", "read", 13)).toBe(false);
    expect(await actor.can("tourn", "read", 14)).toBe(false);
    expect(await actor.can("tourn", "read", 99)).toBe(false);
  });

  it("answers for any tournament the person touches when no id is given", async () => {
    expect(await actor.can("tourn", "owner")).toBe(true);
    expect(await permissionActor(person(), [perm(1, "editor")]).can("tourn", "update")).toBe(false);
    expect(await permissionActor(person(), []).can("tourn", "read")).toBe(false);
  });

  it("only grants on tournaments, never on other resources", async () => {
    expect(await actor.can("circuit", "read", 10)).toBe(false);
  });

  it("asserts by throwing a 403 when not allowed", async () => {
    await expect(actor.assert("tourn", "update", 12)).rejects.toMatchObject({ status: 403 });
    await expect(actor.assert("tourn", "update", 11)).resolves.toBeUndefined();
  });

  it("lists distinct tournaments held with a known tag", () => {
    expect(actor.allowedIds()).toEqual({ all: false, ids: [10, 11, 12] });
  });

  it("makes a site admin an owner everywhere, with every id listed", async () => {
    const admin = permissionActor(person({ site_admin: 1 }), [perm(5, "editor"), perm(5, "admin")]);
    expect(await admin.can("tourn", "owner", 999)).toBe(true);
    expect(admin.allowedIds()).toEqual({ all: true, ids: [5, 5] });
  });
});

describe("actorForHostUser", () => {
  const d1 = createSqliteD1();
  beforeAll(() => {
    applyTabroomSchema(d1);
    d1.raw.exec("insert into person (id, first, last, email, site_admin) values (1, 'Sam', 'Host', 'sam@example.com', 0), (2, 'Ada', 'Admin', 'ada@example.com', 1)");
    d1.raw.exec("insert into permission (person, tourn, tag) values (1, 40, 'owner'), (1, 41, 'editor'), (1, null, 'admin')");
  });
  const inDb = <T>(fn: () => Promise<T>) => runWithTabroomDb(d1, fn);

  it("is anonymous without an email", async () => {
    expect(await inDb(() => actorForHostUser(null))).toBe(anonymousActor);
    expect(await inDb(() => actorForHostUser({ email: "" }))).toBe(anonymousActor);
  });

  it("matches the person case-insensitively and collects only tournament permissions", async () => {
    expect((await inDb(() => findPersonByEmail("  SAM@Example.com ")))?.id).toBe(1);
    expect(await inDb(() => findPersonPermissions(1))).toHaveLength(2);
    const actor = await inDb(() => actorForHostUser({ email: "Sam@example.com" }));
    expect(actor.id).toBe(1);
    expect(await actor.can("tourn", "owner", 40)).toBe(true);
    expect(await actor.can("tourn", "update", 41)).toBe(false);
    expect(actor.allowedIds().ids.sort()).toEqual([40, 41]);
  });

  it("never grants site admin from the host side, only from the person row", async () => {
    const admin = await inDb(() => actorForHostUser({ email: "ada@example.com" }));
    expect(admin.allowedIds().all).toBe(true);
  });

  it("is a signed-in actor with no person when the email is unknown", async () => {
    const actor = await inDb(() => actorForHostUser({ email: "nobody@example.com" }));
    expect(actor.type).toBe("person");
    expect(actor.Person).toBeUndefined();
    expect(await actor.can("tourn", "read", 40)).toBe(false);
    expect(actor.allowedIds()).toEqual({ all: false, ids: [] });
    await expect(actor.assert("tourn", "read")).rejects.toMatchObject({ status: 403 });
  });

  it("treats a failing person lookup as an unknown person", async () => {
    const empty = createSqliteD1();
    const actor = await runWithTabroomDb(empty, () => actorForHostUser({ email: "sam@example.com" }));
    expect(actor.type).toBe("person");
    expect(actor.Person).toBeUndefined();
  });

  it("falls back to no permissions when the permission lookup fails", async () => {
    const partial = createSqliteD1();
    partial.raw.exec("create table person (id integer primary key, first text, last text, email text, site_admin integer, tz text)");
    partial.raw.exec("insert into person (id, first, last, email, site_admin) values (3, 'Pat', 'P', 'pat@example.com', 0)");
    const actor = await runWithTabroomDb(partial, () => actorForHostUser({ email: "pat@example.com" }));
    expect(actor.id).toBe(3);
    expect(actor.allowedIds()).toEqual({ all: false, ids: [] });
    expect(await actor.can("tourn", "read")).toBe(false);
  });
});
