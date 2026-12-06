/**
 * @fileoverview Follow / unfollow a YouTube channel from a video card or
 * watch page. Followed channels appear in the My Playlists dropdown.
 *
 * @module components/playlists/FollowChannelButton
 */

"use client"

import { Bell, BellOff } from "lucide-react"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "../../../ui/primitives/tooltip"
import { cn } from "../../../ui/lib/utils"
import { useIsChannelFollowed, useVideoPlaylists } from "../../../hooks/useVideoPlaylists"

/** Props for {@link FollowChannelButton}. */
export interface FollowChannelButtonProps {
  /** Channel display name as stored on the video. */
  channel: string
  /** Optional class for the trigger button. */
  className?: string
  /** When true, renders a text label beside the icon. */
  showLabel?: boolean
}

/**
 * Toggles following a channel. Empty channel names render nothing.
 *
 * @param props - See {@link FollowChannelButtonProps}.
 */
export function FollowChannelButton({ channel, className, showLabel = false }: FollowChannelButtonProps) {
  const name = channel.trim()
  const followed = useIsChannelFollowed(name)
  const { setChannelFollowed, atChannelLimit } = useVideoPlaylists()

  if (!name) return null

  const disabled = !followed && atChannelLimit
  const label = followed ? `Unfollow ${name}` : `Follow ${name}`

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          data-testid="follow-channel"
          data-followed={followed ? "true" : "false"}
          aria-pressed={followed}
          aria-label={label}
          title={disabled ? "Channel follow limit reached" : label}
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
            setChannelFollowed(name, !followed)
          }}
          className={cn(
            "inline-flex items-center gap-1 p-0.5 rounded transition-colors",
            followed
              ? "text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300"
              : "text-muted-foreground hover:text-foreground disabled:opacity-40 disabled:pointer-events-none",
            className,
          )}
        >
          {followed ? <BellOff className="w-4 h-4" aria-hidden /> : <Bell className="w-4 h-4" aria-hidden />}
          {showLabel && <span className="text-xs">{followed ? "Following" : "Follow"}</span>}
        </button>
      </TooltipTrigger>
      <TooltipContent>
        <p>{disabled ? "You have reached the channel follow limit." : label}</p>
      </TooltipContent>
    </Tooltip>
  )
}
