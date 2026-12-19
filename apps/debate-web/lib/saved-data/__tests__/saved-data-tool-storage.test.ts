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
import { describe, expect, it } from "vite-plus/test";
import { ALL_TOOLS } from "@debate-ai/webview/routes/tools/tool-groups";
import {
  STORAGE_PAGES_OUTSIDE_CATALOG,
  describeToolStorage,
  resolveToolStorage,
} from "@debate-ai/webview/lib/tools/tool-storage";
import { TOOL_KIND_EXPORT_KEYS, TOOL_SQL_BUNDLE_KEYS, TOOL_SQL_EXPORT_KEYS, toolDataExportHref } from "@debate-ai/webview/lib/tools/tool-data-export";
import { SAVED_DATA_KINDS, SAVED_SQL_TOOLS } from "../saved-data";
import { isItemKind, PRACTICE_DEBATES_EXPORT, PRACTICE_DEBATES_PARTS } from "../saved-data-items";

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
 * table gets a link only when it carries every SQL list of that page: its own
 * single export (`?export=kind` / `?export=sql`) when that is the page's only
 * list, else a `?export=tool` bundle naming each one (`TOOL_SQL_BUNDLE_KEYS`).
 */
describe("tool header downloads vs SQL-backed tools", () => {
  const path = (href: string) => href.split("?")[0];
  const sqlOwners = [
    ...SAVED_DATA_KINDS.map((kind) => ({ key: kind.key as string, param: "kind", href: kind.href, link: `/api/settings/saved-data?export=kind&kind=${kind.key}` })),
    ...SAVED_SQL_TOOLS.map((tool) => ({ key: tool.key, param: "table", href: tool.href, link: `/api/settings/saved-data?export=sql&key=${tool.key}` })),
  ];

  it.each(sqlOwners.map((owner) => [owner.key, owner.href] as const))(
    "%s (%s) gets no download that leaves its page's SQL rows out",
    (key, href) => {
      const link = toolDataExportHref(href, "Tool");
      if (link === null) return;
      const samePage = sqlOwners.filter((owner) => path(owner.href) === path(href));
      const params = new URL(link, "http://localhost").searchParams;
      if (params.get("export") === "tool") {
        for (const owner of samePage) {
          expect(params.getAll(owner.param), `add ${owner.key} to TOOL_SQL_BUNDLE_KEYS["${path(href)}"]`).toContain(owner.key);
        }
        return;
      }
      if (params.get("export") === PRACTICE_DEBATES_EXPORT) {
        for (const owner of samePage) {
          expect(PRACTICE_DEBATES_PARTS as readonly string[], `add ${owner.key} to the Practice Debates download`).toContain(owner.key);
        }
        return;
      }
      expect(link, `add ${path(href)} to TOOL_SQL_BUNDLE_KEYS`).toBe(sqlOwners.find((owner) => owner.key === key)!.link);
      expect(samePage.map((owner) => owner.key), `${path(href)} keeps more than ${key}`).toEqual([key]);
    },
  );

  it.each(Object.entries(TOOL_SQL_BUNDLE_KEYS))("%s bundles only kinds and tables that page owns", (href, bundle) => {
    for (const kind of bundle.kinds ?? []) {
      expect(isItemKind(kind), `${kind} has no export`).toBe(true);
      expect(SAVED_DATA_KINDS.find((entry) => entry.key === kind)?.href.split("?")[0], kind).toBe(href);
    }
    for (const table of bundle.tables ?? []) {
      expect(SAVED_SQL_TOOLS.find((entry) => entry.key === table)?.href.split("?")[0], table).toBe(href);
    }
  });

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

