import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vite-plus/test";
import { DIGEST_CRON } from "../schedule";
import { DIGEST_STATE_DDL } from "../tables";

describe("cron and migration wiring", () => {
  it("declares the digest cron in wrangler.jsonc and cloudflare.config.ts", () => {
    const wrangler = readFileSync(fileURLToPath(new URL("../../../wrangler.jsonc", import.meta.url)), "utf8");
    const cloudflare = readFileSync(fileURLToPath(new URL("../../../cloudflare.config.ts", import.meta.url)), "utf8");
    expect(wrangler.split(`"${DIGEST_CRON}"`)).toHaveLength(2);
    expect(cloudflare).toContain(`schedule: "${DIGEST_CRON}"`);
  });

  it("keeps migration 0004 and the runtime DDL the same", () => {
    const migration = readFileSync(fileURLToPath(new URL("../../../migrations/0004_email_digest.sql", import.meta.url)), "utf8");
    const normalize = (sql: string) =>
      sql.replace(/--.*$/gm, "").replace(/\s+/g, " ").replace(/;\s*$/, "").replace(/\( /g, "(").replace(/ \)/g, ")").trim();
    expect(normalize(migration)).toBe(normalize(DIGEST_STATE_DDL));
  });
});
