/**
 * @fileoverview Keeps `resolveToolStorage` / `describeToolStorage` honest about
 * account-backed SQL tables. Every saved-data kind whose tool is in the
 * `/tools` catalog must be described as saved to the account: either a `sql`
 * override or a synced tool that names the table in `TOOL_SQL_ALONGSIDE`.
 * Before this, Practice vs AI, the Reason Editor and AI Judge Decision read
 * "kept on this device otherwise" although their main items are SQL rows
 * linked to the user. Flows and rounds (`/debate`) have no catalog entry but
 * are covered through `STORAGE_PAGES_OUTSIDE_CATALOG`, so they are checked the
 * same way.
 */
import { describe, expect, it } from "vitest";
import { ALL_TOOLS } from "@debate-ai/webview/routes/tools/tool-groups";
import {
  STORAGE_PAGES_OUTSIDE_CATALOG,
  describeToolStorage,
  resolveToolStorage,
} from "@debate-ai/webview/lib/tools/tool-storage";
import { TOOL_KIND_EXPORT_KEYS, TOOL_SQL_EXPORT_KEYS, toolDataExportHref } from "@debate-ai/webview/lib/tools/tool-data-export";
import { SAVED_DATA_KINDS, SAVED_SQL_TOOLS } from "../saved-data";
import { isItemKind } from "../saved-data-items";

const catalogHrefs = new Set([
  ...ALL_TOOLS.map((tool) => tool.href),
  ...STORAGE_PAGES_OUTSIDE_CATALOG.flatMap((group) => group.tools.map((tool) => tool.href)),
]);

describe("SAVED_DATA_KINDS vs the tool storage map", () => {
  const inCatalog = SAVED_DATA_KINDS.filter((kind) => catalogHrefs.has(kind.href));

  it("checks at least the documents, flows and rounds, practice debates and judge decisions tools", () => {
    expect(inCatalog.map((kind) => kind.href)).toEqual(
      expect.arrayContaining(["/reason-editor", "/debate", "/practice/versus-ai", "/practice/judge-decision"]),
    );
  });

  it.each(inCatalog.map((kind) => [kind.label, kind.href] as const))(
    "%s (%s) is described as saved to the account",
    (_label, href) => {
      const storage = resolveToolStorage(href);
      const accountBacked = storage?.kind === "sql" || (storage?.kind === "synced" && Boolean(storage.sql));
      expect(accountBacked, `add ${href} to TOOL_SQL_ALONGSIDE or TOOL_STORAGE_OVERRIDES`).toBe(true);
      expect(describeToolStorage(storage)).toMatch(/^Saved to your account: /);
    },
  );
});

/**
 * A tool page's header **Download** (`toolDataExportHref`) must hold all of
 * the tool's data. A tool that owns an SQL work kind or a "More saved work"
 * table gets a link only when that link is the table's own export.
 */
describe("tool header downloads vs SQL-backed tools", () => {
  const path = (href: string) => href.split("?")[0];
  const sqlOwners = [
    ...SAVED_DATA_KINDS.map((kind) => ({ key: kind.key as string, href: kind.href, link: `/api/settings/saved-data?export=kind&kind=${kind.key}` })),
    ...SAVED_SQL_TOOLS.map((tool) => ({ key: tool.key, href: tool.href, link: `/api/settings/saved-data?export=sql&key=${tool.key}` })),
  ];

  it.each(sqlOwners.map((owner) => [owner.key, owner.href, owner.link] as const))(
    "%s (%s) gets no download that leaves its SQL rows out",
    (key, href, ownExport) => {
      const link = toolDataExportHref(href, "Tool");
      if (link === null) return;
      expect(link, `add ${path(href)} to TOOLS_WITH_UNEXPORTED_SQL`).toBe(ownExport);
      // The tool's link is its only SQL list: no other kind or table belongs to the same page.
      const others = sqlOwners.filter((owner) => owner.key !== key && path(owner.href) === path(href));
      expect(others.map((owner) => owner.key), `${path(href)} keeps more than ${key}`).toEqual([]);
    },
  );

  it.each(Object.entries(TOOL_KIND_EXPORT_KEYS))("%s exports %s, a saved work kind of that tool", (href, key) => {
    const kind = SAVED_DATA_KINDS.find((entry) => entry.key === key);
    expect(kind, `${key} is not in SAVED_DATA_KINDS`).toBeDefined();
    expect(path(kind!.href)).toBe(href);
    expect(isItemKind(key), `${key} has no ?export=kind file`).toBe(true);
  });

  it.each(Object.entries(TOOL_SQL_EXPORT_KEYS))("%s exports %s, a More saved work table of that tool", (href, key) => {
    const tool = SAVED_SQL_TOOLS.find((entry) => entry.key === key);
    expect(tool, `${key} is not in SAVED_SQL_TOOLS`).toBeDefined();
    expect(path(tool!.href)).toBe(href);
  });
});

