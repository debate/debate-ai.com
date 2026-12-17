/**
 * @fileoverview Where a team profile shows related prediction markets. The
 * markets UI lives in `@debate-ai/predictions`, which depends on this package
 * for ranking presets, so the profile pages cannot import it; the host hands
 * the section in through {@link ProfileTeamMarketsProvider} instead, and a
 * profile rendered without one simply has no Prediction markets button.
 * @module leaderboard/profile/ProfileTeamMarketsSlot
 */

"use client"

import { createContext, useContext, type ComponentType, type ReactNode } from "react"

/** Props the host's related-markets component receives. */
export interface ProfileTeamMarketsProps {
  /** Stable entry hashes for this team across the divisions it appears in. */
  hashes: readonly string[]
  /** Optional team label for empty/loading copy. */
  teamName?: string
  /** Show a short "no markets" note instead of nothing when the team has none (used inside the modal). */
  showEmpty?: boolean
}

const ProfileTeamMarketsContext = createContext<ComponentType<ProfileTeamMarketsProps> | null>(null)

/** Supplies the component that renders a team's Prediction markets section. */
export function ProfileTeamMarketsProvider({
  component,
  children,
}: {
  component: ComponentType<ProfileTeamMarketsProps>
  children: ReactNode
}) {
  return (
    <ProfileTeamMarketsContext.Provider value={component}>{children}</ProfileTeamMarketsContext.Provider>
  )
}

/** Whether the host supplied a markets component, i.e. whether a Prediction markets button makes sense. */
export function useHasProfileTeamMarkets(): boolean {
  return useContext(ProfileTeamMarketsContext) !== null
}

/** Renders the provided markets component for `hashes`, or nothing without a provider. */
export function ProfileTeamMarkets({ hashes, teamName, showEmpty }: ProfileTeamMarketsProps) {
  const Markets = useContext(ProfileTeamMarketsContext)
  return Markets ? <Markets hashes={hashes} teamName={teamName} showEmpty={showEmpty} /> : null
}
