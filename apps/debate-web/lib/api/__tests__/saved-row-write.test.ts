/**
 * @fileoverview `writeSavedRow` when every attempt is beaten by another write.
 * Its other outcomes are covered through the routes, against a real SQLite
 * database, in `saved-flows-rounds-routes.test.ts`.
 */

import { describe, expect, it, vi } from "vite-plus/test";

import { MAX_SAVED_ROW_WRITE_ATTEMPTS, writeSavedRow } from "@/lib/api/saved-row-write";
import { savedFlows } from "@/lib/database/schema";

describe("writeSavedRow", () => {
  it("gives up as busy, rather than overwriting, when other writes keep landing first", async () => {
    const row = { label: "Theirs", updatedAt: new Date("2026-01-01T00:00:00.000Z") };
    const select = vi.fn(() => ({ from: () => ({ where: () => ({ limit: async () => [row] }) }) }));
    const update = vi.fn(() => ({ set: () => ({ where: () => ({ returning: async () => [] }) }) }));
    const db = { select, update } as unknown as Parameters<typeof writeSavedRow>[0];

    const result = await writeSavedRow(db, savedFlows, {
      userId: "alex",
      clientId: 1,
      label: "Mine",
      data: "{}",
      hasConflict: () => false,
      requireExisting: false,
    });

    expect(result).toEqual({ status: "busy" });
    expect(select).toHaveBeenCalledTimes(MAX_SAVED_ROW_WRITE_ATTEMPTS);
    expect(update).toHaveBeenCalledTimes(MAX_SAVED_ROW_WRITE_ATTEMPTS);
  });
});
