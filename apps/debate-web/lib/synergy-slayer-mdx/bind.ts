/**
 * @fileoverview Registers the D1-backed Synergy Slayer MDX loader with the
 * help-docs package so journal pages can compile SQL content at request time
 * without importing `@/` from that package.
 *
 * @module lib/synergy-slayer-mdx/bind
 */
import { registerSynergySlayerMdxAccess } from "@debate-ai/help-docs/lib/synergy-slayer/access";
import { getDBFromContext } from "@/lib/database/context";
import { ensureSynergySlayerMdxSeeded } from "./seed";
import { getSynergySlayerMdx, listSynergySlayerMdx } from "./store";

let bound = false;

/** Idempotent: wire help-docs to D1 for this Worker isolate. */
export function bindSynergySlayerMdx(): void {
  if (bound) return;
  bound = true;
  registerSynergySlayerMdxAccess({
    async get(slug) {
      const db = await getDBFromContext();
      await ensureSynergySlayerMdxSeeded(db);
      const row = await getSynergySlayerMdx(db, slug);
      return row
        ? { slug: row.slug, title: row.title, description: row.description, content: row.content }
        : null;
    },
    async list() {
      const db = await getDBFromContext();
      await ensureSynergySlayerMdxSeeded(db);
      const rows = await listSynergySlayerMdx(db);
      return rows.map((row) => ({
        slug: row.slug,
        title: row.title,
        description: row.description,
        content: row.content,
      }));
    },
  });
}

/** Test-only: allow rebinding. */
export function resetSynergySlayerMdxBind(): void {
  bound = false;
}
