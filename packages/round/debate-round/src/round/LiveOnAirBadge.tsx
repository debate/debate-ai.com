/**
 * @fileoverview The small pill a live-streamed round shows in its corner:
 * "Live stream" while the round is live, "On air · 1AC" (pulsing red) while
 * this browser is broadcasting a speech. When the audio isn't getting through
 * it says so ("Reconnecting · 1AC", amber), and how much was never sent, so a
 * debater doesn't take a broken broadcast for a working one. Links to the
 * round's listening page in the video library, so a debater can share it.
 *
 * @module round/LiveOnAirBadge
 */

"use client"

import { Radio } from "lucide-react"
import { formatBroadcastLength, liveRoundPagePath } from "@debate-ai/timer/src/recorder/live-radio"
import { cn } from "../ui/lib/utils"
import type { LiveRoundBroadcastState } from "./useLiveRoundBroadcast"

export function LiveOnAirBadge({ state }: { state: LiveRoundBroadcastState }) {
  if (!state.enabled || !state.streamId) return null
  const onAir = !!state.onAirSpeech
  const { retrying, lostMs } = state.upload
  const lost = lostMs > 0 ? formatBroadcastLength(Math.max(lostMs, 1000)) : null
  const label = retrying
    ? onAir ? `Reconnecting · ${state.onAirSpeech}` : "Sending audio…"
    : onAir ? `On air · ${state.onAirSpeech}` : "Live stream"
  const title = [
    retrying
      ? "Your audio isn't reaching the server. It's being kept and sent again; keep this page open."
      : onAir
        ? "Your speech is being broadcast live."
        : "This round is live streamed.",
    lost && `${lost} of your audio couldn't be sent and is missing from the stream.`,
    "Open the listening page.",
  ].filter(Boolean).join(" ")
  return (
    <a
      href={liveRoundPagePath(state.streamId)}
      target="_blank"
      rel="noreferrer"
      title={title}
      className={cn(
        "fixed bottom-3 left-3 z-40 flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold shadow-sm",
        retrying
          ? "border-amber-500/50 bg-amber-500 text-black"
          : onAir
            ? "border-red-500/50 bg-red-500 text-white"
            : "border-border bg-background/90 text-muted-foreground backdrop-blur",
      )}
    >
      <Radio className={cn("h-3.5 w-3.5", onAir && !retrying && "animate-pulse")} />
      <span role="status">
        {label}
        {lost && ` · ${lost} not sent`}
      </span>
    </a>
  )
}
