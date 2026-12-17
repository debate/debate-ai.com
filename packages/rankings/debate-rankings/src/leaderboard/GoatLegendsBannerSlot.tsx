/**
 * @fileoverview Where the All Time Greatest Legends banner sits on the
 * rankings "All time" listings. The banner UI lives in `@debate-ai/videos`
 * (trophy, sparkles, GOAT ticker), which depends on this package, so the
 * all-time view cannot import it; the host hands the banner in through
 * {@link GoatLegendsBannerProvider}, and an all-time page without one simply
 * omits the banner.
 * @module leaderboard/GoatLegendsBannerSlot
 */

"use client"

import { createContext, useContext, type ComponentType, type ReactNode } from "react"

/** Props the host's legends banner receives (none today). */
export type GoatLegendsBannerProps = Record<string, never>

const GoatLegendsBannerContext = createContext<ComponentType<GoatLegendsBannerProps> | null>(null)

/** Supplies the All Time Greatest Legends banner for the rankings All time pages. */
export function GoatLegendsBannerProvider({
  component,
  children,
}: {
  component: ComponentType<GoatLegendsBannerProps>
  children: ReactNode
}) {
  return (
    <GoatLegendsBannerContext.Provider value={component}>{children}</GoatLegendsBannerContext.Provider>
  )
}

/** Renders the provided legends banner, or nothing without a provider. */
export function GoatLegendsBanner() {
  const Banner = useContext(GoatLegendsBannerContext)
  return Banner ? <Banner /> : null
}
