/**
 * @fileoverview Reads the tournaments API the `/tournament` pages use:
 * this site's hosted Tabroom copy (`/api/tabroom`) and live Tabroom
 * (`https://api.tabroom.com/v1`, signed in with the existing Tabroom session
 * when one is configured). Tests inject a fixture client instead.
 *
 * Live Tabroom may refuse unsigned pairing reads. `TABROOM_API_KEY` is not
 * invented here — the request goes out with whatever session
 * {@link tabroomFetch} already has, and a failed live read is skipped so
 * hosted pairings still run.
 */

import { handleTabroomRequest } from "@/lib/tournaments/handler";
import { tabroomFetch } from "@/lib/judge-paradigms/tabroom";
import type { RoundSchematicLike } from "./pairings";

export interface TournamentRef {
  id: number;
  name: string;
}

export interface PublishedRoundRef {
  id: number;
  name: number;
  label: string | null;
  eventAbbr: string;
  eventName: string | null;
}

export interface TournamentsApi {
  listTournaments(): Promise<TournamentRef[]>;
  listPublishedRounds(tournId: number): Promise<PublishedRoundRef[]>;
  getRoundSchematic(tournId: number, eventAbbr: string, roundName: number | string): Promise<RoundSchematicLike | null>;
}

const LIVE_API = "https://api.tabroom.com/v1";

async function readJson(response: Response): Promise<unknown> {
  if (!response.ok) return null;
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function asTournaments(body: unknown): TournamentRef[] {
  if (!Array.isArray(body)) return [];
  const out: TournamentRef[] = [];
  for (const row of body) {
    if (!row || typeof row !== "object") continue;
    const record = row as { id?: unknown; tournId?: unknown; name?: unknown };
    const id = Number(record.tournId ?? record.id);
    if (!Number.isFinite(id) || id <= 0) continue;
    const name = typeof record.name === "string" && record.name.trim() ? record.name.trim() : `Tournament ${id}`;
    out.push({ id, name });
  }
  return out;
}

function asRounds(body: unknown): PublishedRoundRef[] {
  if (!Array.isArray(body)) return [];
  const out: PublishedRoundRef[] = [];
  for (const row of body) {
    if (!row || typeof row !== "object") continue;
    const record = row as {
      id?: unknown;
      name?: unknown;
      label?: unknown;
      Event?: { abbr?: unknown; name?: unknown };
      event?: unknown;
    };
    const id = Number(record.id);
    const name = Number(record.name);
    const eventAbbr = typeof record.Event?.abbr === "string" ? record.Event.abbr : "";
    if (!Number.isFinite(id) || !Number.isFinite(name) || !eventAbbr) continue;
    out.push({
      id,
      name,
      label: typeof record.label === "string" ? record.label : null,
      eventAbbr,
      eventName: typeof record.Event?.name === "string" ? record.Event.name : null,
    });
  }
  return out;
}

async function hostedGet(path: string): Promise<unknown> {
  const response = await handleTabroomRequest(new Request(`https://debate-ai.com/api/tabroom${path}`));
  return readJson(response);
}

async function liveGet(path: string, fetchImpl: typeof fetch): Promise<unknown> {
  try {
    const response = await fetchImpl(`${LIVE_API}${path}`, { headers: { accept: "application/json" } });
    return readJson(response);
  } catch {
    return null;
  }
}

async function schematicFrom(
  get: (path: string) => Promise<unknown>,
  tournId: number,
  eventAbbr: string,
  roundName: number | string,
): Promise<RoundSchematicLike | null> {
  const path = `/pages/invite/${tournId}/${encodeURIComponent(eventAbbr)}/${encodeURIComponent(String(roundName))}`;
  const primary = await get(path);
  if (primary && typeof primary === "object") return primary as RoundSchematicLike;
  const fallback = await get(`${path}/results`);
  return fallback && typeof fallback === "object" ? (fallback as RoundSchematicLike) : null;
}

/** Hosted + live tournaments API. Live failures are ignored. */
export function createTournamentsApi(options?: { liveFetch?: typeof fetch }): TournamentsApi {
  const liveFetch = options?.liveFetch ?? tabroomFetch();
  return {
    async listTournaments() {
      const hosted = asTournaments(await hostedGet("/pages/invite/upcoming"));
      const live = asTournaments(await liveGet("/pages/invite/upcoming", liveFetch));
      const byId = new Map<number, TournamentRef>();
      for (const row of [...hosted, ...live]) byId.set(row.id, row);
      return [...byId.values()];
    },
    async listPublishedRounds(tournId) {
      const hosted = asRounds(await hostedGet(`/rest/tourns/${tournId}/rounds`));
      if (hosted.length > 0) return hosted;
      return asRounds(await liveGet(`/rest/tourns/${tournId}/rounds`, liveFetch));
    },
    async getRoundSchematic(tournId, eventAbbr, roundName) {
      const hosted = await schematicFrom(hostedGet, tournId, eventAbbr, roundName);
      if (hosted?.Sections && Object.keys(hosted.Sections).length > 0) return hosted;
      return schematicFrom((path) => liveGet(path, liveFetch), tournId, eventAbbr, roundName);
    },
  };
}
