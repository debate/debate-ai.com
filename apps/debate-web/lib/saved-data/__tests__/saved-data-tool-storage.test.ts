/**
 * @fileoverview Keeps Settings → General "Where each tool saves" honest about
 * the SQL tables behind Settings → "Saved to your account". Every saved-data
 * kind whose tool is in the `/tools` catalog must be described as saved to the
 * account: either a `sql` override or a synced tool that names the table in
 * `TOOL_SQL_ALONGSIDE`. Before this, Practice vs AI, the Reason Editor and AI
 * Judge Decision read "kept on this device otherwise" although their main
 * items are SQL rows linked to the user. Flows and rounds (`/debate`) have no
 * catalog entry but are listed through `STORAGE_PAGES_OUTSIDE_CATALOG`, so
 * they are checked the same way.
 */
import { describe, expect, it } from "vitest";
import { ALL_TOOLS } from "@debate-ai/webview/routes/tools/tool-groups";
import {
  STORAGE_PAGES_OUTSIDE_CATALOG,
  describeToolStorage,
  resolveToolStorage,
} from "@debate-ai/webview/lib/tools/tool-storage";
import { TOOL_SQL_MANAGE_TARGETS } from "@debate-ai/webview/lib/tools/tool-storage-overview";
import { SAVED_DATA_KINDS, SAVED_SQL_TOOLS } from "../saved-data";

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
 * "Where each tool saves" links SQL tools to one Saved to your account list
 * (`TOOL_SQL_MANAGE_TARGETS`). A renamed kind or table, or a kind moved to
 * another tool, would leave a Manage link that opens "nothing saved".
 */
describe("TOOL_SQL_MANAGE_TARGETS vs the saved-data lists", () => {
  it.each(Object.entries(TOOL_SQL_MANAGE_TARGETS))("%s opens a list that belongs to that tool", (href, target) => {
    const owners =
      target.section === "items"
        ? SAVED_DATA_KINDS.filter((kind) => kind.key === target.key)
        : target.section === "more"
          ? SAVED_SQL_TOOLS.filter((tool) => tool.key === target.key)
          : [];
    expect(owners, `${target.section}:${target.key} is not a saved-data list`).toHaveLength(1);
    expect(owners[0].href.split("?")[0]).toBe(href);
  });

  it("covers every single-list SAVED_DATA_KINDS tool in the catalog", () => {
    const perHref = new Map<string, number>();
    for (const kind of SAVED_DATA_KINDS) perHref.set(kind.href, (perHref.get(kind.href) ?? 0) + 1);
    const singleList = SAVED_DATA_KINDS.filter(
      (kind) => catalogHrefs.has(kind.href) && perHref.get(kind.href) === 1,
    ).map((kind) => kind.href);
    expect(singleList.filter((href) => !(href in TOOL_SQL_MANAGE_TARGETS))).toEqual([]);
  });
});
