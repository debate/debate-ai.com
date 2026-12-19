/**
 * @fileoverview For every account that saved a registered team name, read
 * published pairings from the tournaments API and invite the participants of
 * any new pairing that includes that team. Unrelated pairings are ignored.
 * A pairing already recorded in `pairing_debate_invites` is not invited again.
 */

import { and, eq, isNotNull, ne } from "drizzle-orm";
import { getDBFromContext } from "@/lib/database/context";
import { pairingDebateInvites, user, userSettings } from "@/lib/database/schema";
import { ensurePairingInviteTables } from "./ensure-tables";
import { pairingParticipants, roundLabelOf, sectionHasTeam, type RoundSchematicLike } from "./pairings";
import { parseRegisteredTeamName } from "./team-name";
import { invitePairingParticipants, type PairingInviteMailer } from "./send";
import { createTournamentsApi, type TournamentsApi } from "./tournaments-api";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

export interface WatchPairingInvitesOptions {
  db?: Database;
  api?: TournamentsApi;
  mailer?: PairingInviteMailer;
  now?: Date;
}

export interface WatchPairingInvitesResult {
  watchers: number;
  pairingsInvited: number;
  participantsInvited: number;
  emailed: number;
}

async function alreadyInvited(
  db: Database,
  userId: string,
  tournId: number,
  roundId: number,
  sectionId: number,
): Promise<boolean> {
  const [row] = await db
    .select({ id: pairingDebateInvites.id })
    .from(pairingDebateInvites)
    .where(
      and(
        eq(pairingDebateInvites.userId, userId),
        eq(pairingDebateInvites.tournId, tournId),
        eq(pairingDebateInvites.roundId, roundId),
        eq(pairingDebateInvites.sectionId, sectionId),
      ),
    )
    .limit(1);
  return Boolean(row);
}

function sectionsOf(schematic: RoundSchematicLike | null): Array<{ id: number; section: NonNullable<RoundSchematicLike["Sections"]>[string] }> {
  if (!schematic?.Sections) return [];
  return Object.values(schematic.Sections)
    .filter((section) => section && typeof section.id === "number")
    .map((section) => ({ id: section.id, section }));
}

/** Scan published pairings and invite participants of matching teams. */
export async function watchPairingInvites(options: WatchPairingInvitesOptions = {}): Promise<WatchPairingInvitesResult> {
  const db = options.db ?? (await getDBFromContext());
  await ensurePairingInviteTables(db);
  const api = options.api ?? createTournamentsApi();
  const now = options.now ?? new Date();

  const watchers = await db
    .select({
      userId: userSettings.userId,
      registeredTeamName: userSettings.registeredTeamName,
      name: user.name,
      email: user.email,
    })
    .from(userSettings)
    .innerJoin(user, eq(user.id, userSettings.userId))
    .where(and(isNotNull(userSettings.registeredTeamName), ne(userSettings.registeredTeamName, "")));

  const result: WatchPairingInvitesResult = {
    watchers: 0,
    pairingsInvited: 0,
    participantsInvited: 0,
    emailed: 0,
  };

  if (watchers.length === 0) return result;

  const tournaments = await api.listTournaments();

  for (const watcher of watchers) {
    const teamName = parseRegisteredTeamName(watcher.registeredTeamName);
    if (!teamName) continue;
    result.watchers += 1;

    for (const tournament of tournaments) {
      const rounds = await api.listPublishedRounds(tournament.id);
      for (const round of rounds) {
        const schematic = await api.getRoundSchematic(tournament.id, round.eventAbbr, round.name);
        const roundId = schematic?.id ?? round.id;
        for (const { id: sectionId, section } of sectionsOf(schematic)) {
          if (section.bye) continue;
          if (!sectionHasTeam(section, teamName)) continue;
          if (await alreadyInvited(db, watcher.userId, tournament.id, roundId, sectionId)) continue;

          const participants = pairingParticipants(section);
          const sent = await invitePairingParticipants({
            db,
            watcher: { id: watcher.userId, name: watcher.name, email: watcher.email },
            tournamentName: tournament.name,
            roundLevel: roundLabelOf(schematic ?? {}) ?? round.label,
            participants,
            mailer: options.mailer,
            now,
          });

          await db.insert(pairingDebateInvites).values({
            userId: watcher.userId,
            tournId: tournament.id,
            roundId,
            sectionId,
            createdAt: now,
          });

          result.pairingsInvited += 1;
          result.participantsInvited += sent.invited.length;
          result.emailed += sent.emailed.length;
        }
      }
    }
  }

  return result;
}
