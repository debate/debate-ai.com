import { describe, expect, it } from "vite-plus/test";
import { translateMysqlToSqlite as t } from "../src/db/mysql-compat";
import { BOOLEAN_COLUMNS } from "../src/db/generated/columns";
import { fromD1DateTime, normalizeRow, toD1Value, toSqlDateTime } from "../src/db/values";

describe("function rewrites", () => {
  it.each([
    ["CURRENT_TIMESTAMP()", "datetime('now')"],
    ["UTC_TIMESTAMP()", "datetime('now')"],
    ["CURDATE()", "date('now')"],
    ["JSON_ARRAYAGG(x.id)", "json_group_array(x.id)"],
    ["JSON_VALID(x.v)", "json_valid(x.v)"],
    ["MONTH(t.start)", "CAST(strftime('%m', t.start) AS INTEGER)"],
    ["YEAR(t.start)", "CAST(strftime('%Y', t.start) AS INTEGER)"],
    ["DATE(t.start)", "date(t.start)"],
  ])("%s", (mysql, sqlite) => {
    expect(t(mysql)).toBe(sqlite);
  });

  it("converts timestamps with and without an argument", () => {
    expect(t("UNIX_TIMESTAMP(t.start)")).toBe("CAST(strftime('%s', t.start) AS INTEGER)");
    expect(t("UNIX_TIMESTAMP()")).toBe("CAST(strftime('%s','now') AS INTEGER)");
  });

  it("uses the ISO week only for mode 3", () => {
    expect(t("WEEK(t.start, 3)")).toContain("weekday 4");
    expect(t("WEEK(t.start)")).toBe("CAST(strftime('%W', t.start) AS INTEGER)");
    expect(t("WEEK(t.start, 0)")).toBe("CAST(strftime('%W', t.start) AS INTEGER)");
  });

  it("adds and subtracts intervals, scaling weeks to days", () => {
    expect(t("DATE_ADD(t.start, INTERVAL 2 HOUR)")).toBe("datetime(t.start, '+' || (2) || ' hours')");
    expect(t("DATE_SUB(t.start, INTERVAL 1 WEEK)")).toBe("datetime(t.start, '-' || ((1) * 7) || ' days')");
    expect(t("date_sub(t.start, interval 3 month)")).toBe("datetime(t.start, '-' || (3) || ' months')");
  });

  it("leaves a call it cannot translate for the database to reject", () => {
    expect(t("DATE_ADD(t.start, INTERVAL 1 FORTNIGHT)")).toBe("DATE_ADD(t.start, INTERVAL 1 FORTNIGHT)");
    expect(t("DATE_SUB(t.start, 5)")).toBe("DATE_SUB(t.start, 5)");
    expect(t("DATE_ADD(t.start)")).toBe("DATE_ADD(t.start)");
    expect(t("IF(a, b)")).toBe("IF(a, b)");
    expect(t("t.x + INTERVAL 1 FORTNIGHT")).toBe("t.x + INTERVAL 1 FORTNIGHT");
  });

  it("keeps GROUP_CONCAT's separator forms apart", () => {
    expect(t("GROUP_CONCAT(x.name)")).toBe("group_concat(x.name)");
    expect(t("GROUP_CONCAT(DISTINCT x.name SEPARATOR ',')")).toBe("group_concat(DISTINCT x.name)");
    expect(t("GROUP_CONCAT(DISTINCT x.name SEPARATOR '; ')")).toBe("replace(group_concat(DISTINCT x.name), ',', '; ')");
  });

  it("handles functions with no arguments and nested calls", () => {
    expect(t("CONCAT()")).toBe("()");
    expect(t("CONCAT(IF(a, 'x', 'y'), NOW())")).toBe("(((CASE WHEN a THEN 'x' ELSE 'y' END)) || (datetime('now')))");
  });
});

describe("quoting", () => {
  it("copies quoted text through, including escaped quotes, and leaves unterminated ones alone", () => {
    expect(t("select 'it\\'s NOW()' , NOW()")).toBe("select 'it\\'s NOW()' , datetime('now')");
    expect(t("select 'unterminated NOW()")).toBe("select 'unterminated NOW()");
  });

  it("re-quotes double-quoted strings only when asked, escaping what needs it", () => {
    expect(t('where a = "x"', { doubleQuotedStrings: true })).toBe("where a = 'x'");
    expect(t('where a = "it\'s \\"ok\\""', { doubleQuotedStrings: true })).toBe(`where a = 'it''s "ok"'`);
    expect(t('where a = "x"')).toBe('where a = "x"');
  });

  it("matches parentheses around quoted parens and escapes inside function arguments", () => {
    expect(t("CONCAT('(', a, ')')")).toBe("(('(') || (a) || (')'))");
    expect(t("CONCAT('a\\')', b)")).toBe("(('a\\')') || (b))");
    expect(t("IF(a = ',', 'x', `y,z`)")).toBe("(CASE WHEN a = ',' THEN 'x' ELSE `y,z` END)");
    expect(t('IF(a = "\\",", "x", "y")')).toBe('(CASE WHEN a = "\\"," THEN "x" ELSE "y" END)');
  });

  it("does not rewrite when the parenthesis never closes", () => {
    expect(t("select NOW(")).toBe("select NOW(");
  });

  it("masks string literals while rewriting interval arithmetic", () => {
    expect(t("select 'x - INTERVAL 1 DAY', t.a - INTERVAL 1 DAY")).toBe("select 'x - INTERVAL 1 DAY', datetime(t.a, '-' || (1) || ' days')");
  });
});

describe("statement keywords", () => {
  it("rewrites MySQL-only statement words", () => {
    expect(t("select STRAIGHT_JOIN a")).toBe("select JOIN a");
    expect(t("SELECT SQL_CALC_FOUND_ROWS a")).toBe("SELECT  a");
    expect(t("insert ignore into t values (1)")).toBe("INSERT OR IGNORE into t values (1)");
  });
});

describe("value conversion", () => {
  it("formats dates as UTC datetimes", () => {
    expect(toSqlDateTime(new Date("2026-03-04T05:06:07Z"))).toBe("2026-03-04 05:06:07");
  });

  it("turns bind parameters into what D1 accepts", () => {
    expect(toD1Value(undefined)).toBeNull();
    expect(toD1Value(new Date("invalid"))).toBeNull();
    expect(toD1Value(new Date("2026-03-04T05:06:07Z"))).toBe("2026-03-04 05:06:07");
    expect(toD1Value(true)).toBe(1);
    expect(toD1Value(false)).toBe(0);
    expect(toD1Value(5n)).toBe(5);
    expect(toD1Value({ a: 1 })).toBe('{"a":1}');
    expect(toD1Value([1, 2])).toBe("[1,2]");
    expect(toD1Value(null)).toBeNull();
    expect(toD1Value("s")).toBe("s");
    const bytes = new Uint8Array([1]);
    expect(toD1Value(bytes)).toBe(bytes);
    const buffer = new ArrayBuffer(2);
    expect(toD1Value(buffer)).toBe(buffer);
  });

  it("reads stored datetimes back as dates and leaves everything else alone", () => {
    expect(fromD1DateTime("2026-03-04 05:06:07")).toEqual(new Date("2026-03-04T05:06:07Z"));
    expect(fromD1DateTime("not a date")).toBe("not a date");
    expect(fromD1DateTime(7)).toBe(7);
    expect(fromD1DateTime("2026-13-45 99:99:99")).toBe("2026-13-45 99:99:99");
  });

  it("normalizes a row's datetimes and, unless told not to, its boolean columns", () => {
    const row = { start: "2026-03-04 05:06:07", name: "x" };
    expect(normalizeRow(row)).toEqual({ start: new Date("2026-03-04T05:06:07Z"), name: "x" });
    const flag = BOOLEAN_COLUMNS[0];
    expect(normalizeRow({ [flag]: 1 })).toEqual({ [flag]: true });
    expect(normalizeRow({ [flag]: 0 })).toEqual({ [flag]: false });
    expect(normalizeRow({ [flag]: 2 })).toEqual({ [flag]: 2 });
    expect(normalizeRow({ [flag]: 1 }, { booleans: false })).toEqual({ [flag]: 1 });
  });
});
