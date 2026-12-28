/**
 * @fileoverview A `prefer` rule for collections whose records carry an
 * `updatedAt` in epoch milliseconds: the copy changed last wins a merge.
 *
 * Pure: no storage or network.
 *
 * @module account-sync/prefer-newer-record
 */

function updatedAtOf(record: unknown): number {
  if (typeof record !== "object" || record === null) return 0;
  const { updatedAt } = record as { updatedAt?: unknown };
  return typeof updatedAt === "number" && Number.isFinite(updatedAt) ? updatedAt : 0;
}

/**
 * This browser's copy wins only when it is strictly newer. A tie, or a local
 * copy with no usable time, keeps the account's. Times come from each device's
 * clock, so one running ahead can win over a later change made elsewhere.
 */
export function preferNewerRecord(local: unknown, remote: unknown): "local" | "remote" {
  return updatedAtOf(local) > updatedAtOf(remote) ? "local" : "remote";
}
