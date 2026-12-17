/**
 * @fileoverview The two buttons in a team profile's header: "Simulate matchup"
 * and "Prediction markets". Each opens a {@link ProfileModal} holding the
 * matchup simulator or the related prediction markets, which mount (and fetch)
 * only once their modal is opened. The markets button appears only when the
 * host supplies a markets component (see `ProfileTeamMarketsProvider`).
 * @module leaderboard/profile/ProfileTeamActions
 */

"use client"

import { useMemo, useState } from "react"
import { Coins, Swords } from "lucide-react"
import { Button } from "../ui/primitives/button"
import { MatchupSimulator } from "./MatchupSimulator"
import { ProfileModal } from "./ProfileModal"
import { ProfileTeamMarkets, useHasProfileTeamMarkets } from "./ProfileTeamMarketsSlot"

type Panel = "simulate" | "markets"

export interface ProfileTeamActionsProps {
  /** The team's `teamSlug`, locking it into the simulator. */
  teamSlug: string
  /** The team's name, for the simulator title and markets copy. */
  teamName: string
  /** Stable entry hashes for the team across its divisions. */
  hashes: readonly string[]
}

export function ProfileTeamActions({ teamSlug, teamName, hashes: hashList }: ProfileTeamActionsProps) {
  // The parent hands a fresh array each render; the markets fetch keys on identity.
  const hashKey = hashList.join(",")
  const hashes = useMemo(() => (hashKey ? hashKey.split(",") : []), [hashKey])
  const [panel, setPanel] = useState<Panel | null>(null)
  const hasMarkets = useHasProfileTeamMarkets()
  const close = () => setPanel(null)

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2" data-profile-team-actions>
      <Button type="button" variant="outline" size="sm" aria-haspopup="dialog" onClick={() => setPanel("simulate")}>
        <Swords aria-hidden />
        Simulate matchup
      </Button>
      {hasMarkets && (
        <Button type="button" variant="outline" size="sm" aria-haspopup="dialog" onClick={() => setPanel("markets")}>
          <Coins aria-hidden />
          Prediction markets
        </Button>
      )}
      <ProfileModal open={panel === "simulate"} onClose={close} label={`Simulate ${teamName} vs. any ranked team`}>
        <MatchupSimulator lockedTeamSlug={teamSlug} title={`Simulate ${teamName} vs. any ranked team`} />
      </ProfileModal>
      {hasMarkets && (
        <ProfileModal open={panel === "markets"} onClose={close} label="Prediction markets">
          <ProfileTeamMarkets hashes={hashes} teamName={teamName} showEmpty />
        </ProfileModal>
      )}
    </div>
  )
}
