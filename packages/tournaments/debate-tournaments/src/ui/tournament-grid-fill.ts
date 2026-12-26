/**
 * Fills a tournament grid row with invite entry counts and the unique school
 * names in its debate divisions. Invite `entryCount` feeds Debate teams and
 * Speakers; each debate division's published field (`/events/:abbr/field`)
 * supplies the school names. Speech events and Congress are not read.
 */

import { recentRowFromInvite, type TournamentsClient, type UpcomingTournament } from "./client";
import { debateDivisionAbbrs, uniqueDebateSchoolCount } from "./tournament-grid";

/** How many debate-division fields one tournament reads at once. */
const FIELD_CONCURRENCY = 4;
/**
 * How many grid rows fill at once. The upcoming list mounts hundreds of rows
 * together; without this cap their invite and field reads pile up and later
 * rows stay on the em dash.
 */
const ROW_FILL_CONCURRENCY = 4;

let activeFills = 0;
const fillWaiters: Array<() => void> = [];

async function withRowFillSlot<T>(signal: AbortSignal | undefined, run: () => Promise<T>): Promise<T> {
  if (activeFills >= ROW_FILL_CONCURRENCY) {
    await new Promise<void>((resolve, reject) => {
      const wake = () => {
        signal?.removeEventListener("abort", onAbort);
        resolve();
      };
      const onAbort = () => {
        const index = fillWaiters.indexOf(wake);
        if (index >= 0) fillWaiters.splice(index, 1);
        reject(signal?.reason ?? new DOMException("Aborted", "AbortError"));
      };
      fillWaiters.push(wake);
      signal?.addEventListener("abort", onAbort, { once: true });
    });
  }
  if (signal?.aborted) throw signal.reason ?? new DOMException("Aborted", "AbortError");
  activeFills++;
  try {
    return await run();
  } finally {
    activeFills--;
    fillWaiters.shift()?.();
  }
}

/**
 * Invite counts plus Debate schools for one grid row. A failed invite keeps
 * the original row; a division whose field is unpublished is skipped.
 */
export async function fillTournamentGridCounts(
  client: Pick<TournamentsClient, "invite" | "field">,
  row: UpcomingTournament,
  signal?: AbortSignal,
): Promise<UpcomingTournament> {
  return withRowFillSlot(signal, () => fillTournamentGridCountsNow(client, row, signal));
}

async function fillTournamentGridCountsNow(
  client: Pick<TournamentsClient, "invite" | "field">,
  row: UpcomingTournament,
  signal?: AbortSignal,
): Promise<UpcomingTournament> {
  let filled = row;
  if (!filled.listedEvents?.length) {
    try {
      filled = recentRowFromInvite(filled, await client.invite(filled.tournId, signal));
    } catch (error) {
      if (signal?.aborted) throw error;
    }
  }
  return fillDebateSchoolCount(client, filled, signal);
}

async function fillDebateSchoolCount(
  client: Pick<TournamentsClient, "field">,
  row: UpcomingTournament,
  signal?: AbortSignal,
): Promise<UpcomingTournament> {
  if (row.debateSchoolCount != null) return row;
  // Skip events known to have no entries; an event whose entry count isn't
  // published yet may still have a field, so it is read.
  const abbrs = debateDivisionAbbrs(row).filter(abbr => {
    const ev = row.listedEvents?.find((e) => e.abbr === abbr);
    return ev?.entryCount == null || !Number.isFinite(ev.entryCount) || ev.entryCount > 0;
  });
  const knowsEvents = Boolean(row.listedEvents?.length || row.events || row.eventTypes);
  if (abbrs.length === 0) {
    return knowsEvents ? { ...row, debateSchoolCount: 0 } : row;
  }
  const fields = await mapPool(abbrs, FIELD_CONCURRENCY, async (abbr) => {
    try {
      return await client.field(row.tournId, abbr, signal);
    } catch (error) {
      if (signal?.aborted) throw error;
      return null;
    }
  });
  const count = uniqueDebateSchoolCount(fields);
  return count == null ? row : { ...row, debateSchoolCount: count };
}

async function mapPool<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      out[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return out;
}
