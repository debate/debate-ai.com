import { beforeAll, describe, expect, it } from "vite-plus/test";
import { bindReplacements, createSequelizeShim, QueryTypes } from "../src/db/sequelize-shim";
import { createSqliteD1 } from "./helpers/sqlite-d1";

describe("bindReplacements edge cases", () => {
  it("returns the statement untouched without replacements", () => {
    expect(bindReplacements("select ?", undefined)).toEqual({ sql: "select ?", params: [] });
  });

  it("expands an empty list to NULL and a list to one bind per item", () => {
    expect(bindReplacements("a in (:ids)", { ids: [] })).toEqual({ sql: "a in (NULL)", params: [] });
    expect(bindReplacements("a in (?)", [[1, 2, 3]])).toEqual({ sql: "a in (?, ?, ?)", params: [1, 2, 3] });
  });

  it("leaves quoted text, escaped quotes, :: casts and unknown names alone", () => {
    expect(bindReplacements("select ':x', \"a\\\":x\", `:x`, a::int, :nope, :x", { x: 7 })).toEqual({
      sql: "select ':x', \"a\\\":x\", `:x`, a::int, :nope, ?",
      params: [7],
    });
  });

  it("does not treat a prototype property as a replacement", () => {
    expect(bindReplacements("select :toString", { x: 1 }).sql).toBe("select :toString");
  });

  it("leaves a colon not followed by a name, and converts dates and booleans", () => {
    expect(bindReplacements("select ': ', :d, :b", { d: new Date("2030-01-02T03:04:05Z"), b: true })).toEqual({
      sql: "select ': ', ?, ?",
      params: ["2030-01-02 03:04:05", 1],
    });
  });

  it("copes with a quote that never closes", () => {
    expect(bindReplacements("select 'open :x", { x: 1 }).sql).toBe("select 'open :x");
  });
});

describe("createSequelizeShim results", () => {
  const d1 = createSqliteD1();
  const db: any = createSequelizeShim(() => d1);

  beforeAll(() => {
    d1.raw.exec("create table item (id integer primary key, name text)");
    d1.raw.exec("create table thing (id integer primary key, name text)");
    d1.raw.exec("create table thing_setting (id integer primary key, thing integer, tag text, value text, value_text text, value_date text)");
    d1.raw.exec("insert into thing values (1, 'one')");
    d1.raw.exec(
      "insert into thing_setting (thing, tag, value, value_text, value_date) values " +
        "(1, 'when', 'date', null, '2030-01-01 00:00:00'), (1, 'blob', 'json', '{\"a\":1}', null), (1, 'empty', 'json', '', null), " +
        "(1, 'note', 'text', 'hello', null), (1, 'flag', '1', null, null)",
    );
    d1.raw.exec("create table bare (id integer primary key)");
    d1.raw.exec("insert into bare values (5)");
  });

  it("returns [insertId, changes] for inserts, [undefined, changes] for updates and deletes", async () => {
    const [id, inserted] = await db.sequelize.query("insert into item (name) values (:n)", { replacements: { n: "a" }, type: QueryTypes.INSERT });
    expect(id).toBe(1);
    expect(inserted).toBe(1);
    expect(await db.sequelize.query("update item set name = 'b'", { type: QueryTypes.UPDATE })).toEqual([undefined, 1]);
    expect(await db.sequelize.query("delete from item", { type: QueryTypes.DELETE })).toEqual([undefined, 1]);
  });

  it("returns [rows, meta] for raw queries and null for a plain query with no rows", async () => {
    const [rows, meta] = await db.sequelize.query("select 1 as one", { type: QueryTypes.RAW });
    expect(rows).toEqual([{ one: 1 }]);
    expect(meta).toBeDefined();
    expect(await db.sequelize.query("select * from item", { plain: true })).toBeNull();
  });

  it("limits findAll and builds IN filters from arrays", async () => {
    d1.raw.exec("insert into item (name) values ('x'), ('y'), ('z')");
    expect(await db.item.findAll({ limit: 2 })).toHaveLength(2);
    expect((await db.item.findAll({ where: { name: ["x", "z"] } })).map((r: any) => r.name)).toEqual(["x", "z"]);
    expect(await db.item.findAll()).toHaveLength(3);
    expect(db.item.tableName).toBe("item");
  });

  it("authenticates without doing anything, and is not thenable", async () => {
    await expect(db.sequelize.authenticate()).resolves.toBeUndefined();
    expect(db.then).toBeUndefined();
    expect(db[Symbol.iterator]).toBeUndefined();
  });

  it("summons a row with its settings decoded by type", async () => {
    const row = await db.summon(db.thing, 1);
    expect(row).toMatchObject({ id: 1, name: "one", table: "thing" });
    expect(row.settings).toEqual({
      when: new Date("2030-01-01T00:00:00Z"),
      blob: { a: 1 },
      empty: undefined,
      note: "hello",
      flag: "1",
    });
  });

  it("summons nothing for a missing row, and a row without a settings table gets no settings", async () => {
    expect(await db.summon(db.thing, 99)).toBeUndefined();
    expect(await db.summon(db.bare, 5)).toMatchObject({ id: 5, table: "bare", settings: {} });
  });
});
