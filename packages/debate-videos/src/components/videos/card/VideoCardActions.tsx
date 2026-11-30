/**
 * @fileoverview Action button strip and metadata row rendered below a video card thumbnail.
 * @module components/video-card/VideoCardActions
 */

"use client"

import { useState } from "react"
import {
  Star,
  Calendar,
  Eye,
  ListPlus,
  ListVideo,
  EyeOff,
  Eye as EyeIcon,
  ExternalLink,
  Scale,
} from "lucide-react"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "../../../ui/primitives/tooltip"
import { ViewCount } from "@debate-ai/rankings/src/view-count"
import { formatVideoDate } from "./videoCardUtils"
import { topicDisplayLines } from "@debate-ai/rankings/src/topics/debate-topics"
import { HideConfirmDialog } from "./VideoCardDialogs"
import { WatchPageLink } from "../watch/WatchPageLink"
import { WatchProgressBadge } from "./WatchProgressBadge"
import { FormatBadge } from "../grid/FormatBadge"
import { AddToPlaylistButton } from "../playlists/AddToPlaylistButton"
import { demoStyleOfTuple } from "../../../data/demo-style"
import { VideoDuration } from "./VideoDuration"
import { useWatchHistoryEntry } from "../../../hooks/useWatchHistory"
import type { VideoType } from "../../../types/videos"
import { decisionSummary, hasDecision } from "../../../lib/decision-summary"
import { isDescriptionHidden } from "./HiddenDescription"
import { useRoundJudges } from "../../../hooks/useRoundJudges"
import { JudgeVotes } from "../watch/JudgeVotes"

/** A revealed round's saved judges, colored by vote; nothing when none are saved. */
function RevealedJudges({ videoId, affWin }: { videoId: string; affWin?: boolean | null }) {
  const { judges, squirrels } = useRoundJudges(videoId, true)
  return <JudgeVotes className="mt-1 block text-xs text-muted-foreground" judges={judges} squirrels={squirrels} affWin={affWin} />
}

/** Shape of the video metadata forwarded to the player store on queue add. */
interface VideoMeta {
  style?: number
  tournament?: string | null
  year: number
  affTeam?: string | null
  negTeam?: string | null
}

/** Props for the {@link VideoCardActions} component. */
interface VideoCardActionsProps {
  /** The whole video row, so the watch link can use the canonical address. */
  video?: VideoType
  /** YouTube video ID. */
  videoId: string
  /** Video title (used in tooltip and dialog copy). */
  title: string
  /** Full YouTube watch URL. */
  youtubeUrl: string
  /** ISO date string from the video metadata. */
  date: string
  /** Channel name shown in the date tooltip. */
  channel: string
  /** Total YouTube view count. */
  viewCount: number
  /** Video description text (used in judge-decision tooltip). */
  description?: string
  /** Resolved year topic text; shown in the "T" topic tooltip button. */
  yearTopic?: string
  /** Whether this video is bookmarked as a favourite. */
  isFavorite: boolean
  /** Callback invoked with `videoId` to toggle the favourite state. */
  onToggleFavorite: (videoId: string) => void
  /** Whether this video is already in the play queue. */
  isInQueue: boolean
  /**
   * Callback to push the video to the play queue.
   * Matches the signature of `useVideoPlayerStore().addToQueue`.
   */
  addToQueue: (videoId: string, title: string, meta: VideoMeta) => void
  /** Metadata forwarded to the store on queue add. */
  videoMeta: VideoMeta
  /** Judge decision string (e.g. `"2-1"`, `"3-0"`). */
  judgeDecision?: string | null
  /** Who won: true aff, false neg, null/absent not recorded. A winner alone is a decision. */
  affWin?: boolean | null
  /** Whether the viewer has revealed the decision; until then a button stands in for it. */
  decisionRevealed: boolean
  /** Reveals the decision (and the winner's gold border). */
  onRevealDecision: () => void
  /** Whether the video is currently hidden from the grid. */
  isHidden: boolean
  /** Callback invoked with `videoId` to hide the video after confirmation. */
  onHideVideo: (videoId: string) => void
  /** Callback invoked with `videoId` to un-hide the video. */
  onUnhideVideo: (videoId: string) => void
  /** Callback invoked with badge text when the channel/date badge is clicked. */
  onBadgeClick: (text: string) => void
  /** When `true` shows the full long date; otherwise shows abbreviated month only. */
  showFullDate: boolean
  /** When `true` renders a description text block below the action row. */
  showDescription: boolean
  /** When `false` hides the video's length under the buttons (default `true`). */
  showDuration?: boolean
}

/**
 * Renders the bottom metadata and action row of a video card.
 *
 * Actions (left to right): external YouTube link, favourite toggle, add-to-queue,
 * topic tooltip button (when a year topic is available), hide/unhide toggle,
 * date+channel badge, view count, and judge decision (when present, behind
 * a "Reveal decision" button until revealed).
 *
 * Manages `showHideConfirm` state locally and renders the {@link HideConfirmDialog}
 * inline so the parent card doesn't need to track dialog open state.
 *
 * @param props - See {@link VideoCardActionsProps}.
 */
export function VideoCardActions({
  video,
  videoId,
  title,
  youtubeUrl,
  date,
  channel,
  viewCount,
  description,
  yearTopic,
  isFavorite,
  onToggleFavorite,
  isInQueue,
  addToQueue,
  videoMeta,
  judgeDecision,
  affWin,
  decisionRevealed,
  onRevealDecision,
  isHidden,
  onHideVideo,
  onUnhideVideo,
  onBadgeClick,
  showFullDate,
  showDescription,
  showDuration = true,
}: VideoCardActionsProps) {
  const [showHideConfirm, setShowHideConfirm] = useState(false)
  // The description often names the winner, so it waits for the reveal too.
  const descriptionHidden = isDescriptionHidden(hasDecision(affWin, judgeDecision), decisionRevealed)
  // The action row carries the marker too, so a grid with thumbnails turned
  // off — and the dense rows below it — still say what has been watched. It
  // is the one place the marker shows on an *unwatched* video as well: every
  // card then has it, and hovering any card answers how far you got.
  const watched = useWatchHistoryEntry(videoId)

  return (
    <>
      <div className="px-2 pb-1 pt-0 flex-1 flex flex-col">
        <div className="flex items-center gap-1 sm:gap-1.5 text-xs text-muted-foreground flex-wrap">
          {/* External YouTube link */}
          <a
            href={youtubeUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="p-0.5 rounded text-muted-foreground hover:text-foreground hover:text-primary transition-colors"
            title={`Watch "${title}" on YouTube`}
          >
            <ExternalLink className="w-4 h-4" />
          </a>

          {/* Watch progress — an empty ring reading "Not watched" until it
              has been played, so the marker is on every card in the grid */}
          <WatchProgressBadge entry={watched} size={14} plain showUnwatched />

          {/* Favourite toggle */}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  onToggleFavorite(videoId)
                }}
                className={`p-0.5 rounded transition-colors ${
                  isFavorite
                    ? "text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                aria-label={
                  isFavorite ? "Remove from My Favorites" : "Star to add to My Favorites"
                }
              >
                <Star
                  className={`w-4 h-4 ${isFavorite ? "fill-current" : ""}`}
                />
              </button>
            </TooltipTrigger>
            <TooltipContent>
              <p>
                {isFavorite ? "Remove from My Favorites" : "Star to add to My Favorites"}
              </p>
            </TooltipContent>
          </Tooltip>

          {/* Choose which playlists hold the video */}
          <AddToPlaylistButton
            videoId={videoId}
            videoTitle={title}
            renderTrigger={(open) => (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      open()
                    }}
                    className="p-0.5 rounded text-muted-foreground hover:text-foreground transition-colors"
                    aria-label="Add to playlist"
                  >
                    <ListPlus className="w-4 h-4" />
                  </button>
                </TooltipTrigger>
                <TooltipContent>
                  <p>Add to playlist</p>
                </TooltipContent>
              </Tooltip>
            )}
          />

          {/* Add-to-queue */}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  if (!isInQueue) addToQueue(videoId, title, videoMeta)
                }}
                disabled={isInQueue}
                className={`p-0.5 rounded transition-colors ${
                  isInQueue
                    ? "text-muted-foreground/50 cursor-not-allowed"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                aria-label={isInQueue ? "In queue" : "Add to queue"}
              >
                <ListVideo className="w-4 h-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent>
              <p>{isInQueue ? "In queue" : "Add to queue"}</p>
            </TooltipContent>
          </Tooltip>

          {/* Watch page — the video, its transcript and related videos */}
          <WatchPageLink videoId={videoId} title={title} video={video} />

          {/* Topic tooltip button */}
          {yearTopic && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={(e) => e.stopPropagation()}
                  className="p-0.5 rounded text-muted-foreground hover:text-foreground transition-colors font-semibold text-xs"
                  aria-label="View topic"
                >
                  T
                </button>
              </TooltipTrigger>
              <TooltipContent className="max-w-xs">
                <div className="text-sm whitespace-pre-line space-y-2">
                  {description && !descriptionHidden ? (
                    <>
                      <p className="font-semibold text-primary">
                        {topicDisplayLines(yearTopic)}
                      </p>
                      <p>
                        {description.split("\n").slice(2).join("\n").trim()}
                      </p>
                    </>
                  ) : (
                    <p>{topicDisplayLines(yearTopic)}</p>
                  )}
                </div>
              </TooltipContent>
            </Tooltip>
          )}

          {/* Hide / unhide toggle */}
          {isHidden ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    onUnhideVideo(videoId)
                  }}
                  className="p-0.5 rounded text-muted-foreground hover:text-foreground transition-colors"
                  aria-label="Unhide video"
                >
                  <EyeIcon className="w-4 h-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent>
                <p>Unhide video</p>
              </TooltipContent>
            </Tooltip>
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    setShowHideConfirm(true)
                  }}
                  className="p-0.5 rounded text-muted-foreground hover:text-destructive transition-colors"
                  aria-label="Hide video"
                >
                  <EyeOff className="w-4 h-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent>
                <p>Hide video</p>
              </TooltipContent>
            </Tooltip>
          )}

          {/* Date + channel badge */}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  onBadgeClick(channel)
                }}
                className="flex items-center gap-1 shrink-0 text-muted-foreground hover:text-foreground transition-colors"
              >
                <Calendar className="h-3 w-3" />
                <span>{formatVideoDate(date, showFullDate ? "full" : "month")}</span>
              </button>
            </TooltipTrigger>
            <TooltipContent>
              <div className="text-sm space-y-1">
                <p className="font-medium">{channel}</p>
                <p className="text-orange-400">
                  {formatVideoDate(date)}
                </p>
              </div>
            </TooltipContent>
          </Tooltip>

          {/* Judge decision: a recorded winner alone is enough for the button */}
          {hasDecision(affWin, judgeDecision) && !decisionRevealed && (
            <button
              type="button"
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                onRevealDecision()
              }}
              className="flex items-center gap-1 shrink-0 text-muted-foreground hover:text-foreground"
            >
              <Scale className="h-3.5 w-3.5" />
              <span>Reveal decision</span>
            </button>
          )}
          {hasDecision(affWin, judgeDecision) && decisionRevealed && (
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="flex items-center gap-1 shrink-0 cursor-help">
                  <Scale className="h-3.5 w-3.5" />
                  <span>{decisionSummary(affWin, judgeDecision)}</span>
                </div>
              </TooltipTrigger>
              <TooltipContent className="max-w-xs">
                <p className="text-sm">{description}</p>
              </TooltipContent>
            </Tooltip>
          )}
        </div>

        {/* Revealed: the judges, each in the color of the side they voted for */}
        {hasDecision(affWin, judgeDecision) && decisionRevealed && (
          <RevealedJudges videoId={videoId} affWin={affWin} />
        )}

        {/* Format, views and length stack under the buttons, one per line,
            rather than crowding the row above. A demo debate's badge says
            which format it demonstrates, as a round's does. */}
        <div className="mt-1 flex flex-col items-start gap-1 text-xs text-muted-foreground">
          {video && <FormatBadge style={demoStyleOfTuple(video) ?? undefined} />}
          <span className="inline-flex items-center gap-1 shrink-0 rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium tabular-nums">
            <ViewCount views={viewCount} icon={<Eye className="h-3 w-3" />} />
          </span>
          {showDuration && <VideoDuration videoId={videoId} />}
        </div>

        {/* Optional description block. A round's blurb can name the winner, so
            until the decision is revealed the card shows nothing here (no
            placeholder either). */}
        {showDescription && description && !descriptionHidden && (
          <div className="mt-2 pt-2 border-t border-border">
            <p className="text-xs text-muted-foreground line-clamp-3">
              {description}
            </p>
          </div>
        )}
      </div>

      <HideConfirmDialog
        open={showHideConfirm}
        onOpenChange={setShowHideConfirm}
        onConfirm={() => onHideVideo(videoId)}
        videoId={videoId}
        title={title}
      />
    </>
  )
}
