/**
 * @fileoverview Video card displaying debate video metadata, thumbnail, and action buttons.
 * @module components/video-card/VideoCard
 */

"use client"

import { memo } from "react"
import { Card } from "../../../ui/primitives/card"
import { GlowingEffect } from "../../../ui/effects/glowing-effect"
import { TooltipProvider } from "../../../ui/primitives/tooltip"
import { useVideoPlayerStore } from "../../../state/videoPlayerStore"
import { formatVideoDate, getYearTopic } from "./videoCardUtils"
import { videoDisplayTitle } from "../../../lib/computed-title"
import { VideoCardThumbnail } from "./VideoCardThumbnail"
import { useDecisionReveal } from "../../../hooks/useDecisionReveal"
import { VideoCardActions } from "./VideoCardActions"
import type { TopicType, VideoType } from "../../../types/videos"

/** Props for the {@link VideoCard} component. */
export interface VideoCardProps {
  /** Tuple of video data fields; see {@link VideoType} for the full index map. */
  video: VideoType
  /** Whether to show the YouTube thumbnail above the action row. */
  showThumbnails: boolean
  /** Topic list used to resolve the year-topic text for the "T" tooltip button. */
  topics?: TopicType[]
  /** Callback invoked with badge text when the date/channel badge is clicked. */
  onBadgeClick: (text: string) => void
  /** Callback invoked with `videoId` when the user confirms hiding a video. */
  onHideVideo: (videoId: string) => void
  /** Callback invoked with `videoId` to un-hide a previously hidden video. */
  onUnhideVideo: (videoId: string) => void
  /** Whether this video is currently hidden (dims the card and shows "Hidden" badge). */
  isHidden: boolean
  /** Whether this card is marked as a top pick (shows medal badge on thumbnail). */
  isTopPick: boolean
  /** When `true` shows the full long date in the action row; otherwise abbreviated month. */
  showFullDate?: boolean
  /** When `true` renders a description text block below the action row. */
  showDescription?: boolean
  /** When `false` hides the video's length under the action row (default `true`). */
  showDuration?: boolean
}

/**
 * Video card composing a thumbnail overlay and an action/metadata row.
 *
 * Delegates thumbnail rendering to {@link VideoCardThumbnail} and all action
 * buttons to {@link VideoCardActions}. The card itself only manages the play
 * state ring and the hidden-video visual treatment.
 *
 * @param props - See {@link VideoCardProps}.
 */
function VideoCardComponent({
  video,
  showThumbnails,
  topics,
  onBadgeClick,
  onHideVideo,
  onUnhideVideo,
  isHidden,
  isTopPick,
  showFullDate = false,
  showDescription = false,
  showDuration = true,
}: VideoCardProps) {
  const [
    videoId,
    ,
    date,
    channel,
    viewCount,
    description,
    style,
    tournament,
    roundLevel,
    affTeam,
    negTeam,
    affWin,
    judgeDecision,
    arg1AC,
    arg2NR,
  ] = video
  // The computed title, when the video has one, stands in for the upload's
  // everywhere the card names the video (its pill, tooltips, the queue).
  const title = videoDisplayTitle(video)

  // Narrow selectors, not the whole store: a grid holds hundreds of these
  // cards, and subscribing each to the store object re-rendered every one of
  // them on any player change — a queue add, a play/pause, the search handler
  // being registered. Each selector below yields a primitive or a stable
  // action, so a card only re-renders when its own state actually changes.
  const isPlaying = useVideoPlayerStore((state) => state.activeVideoId === videoId)
  const isInQueue = useVideoPlayerStore((state) =>
    state.queue.some((item) => item.videoId === videoId),
  )
  const setActiveVideo = useVideoPlayerStore((state) => state.setActiveVideo)
  const addToQueue = useVideoPlayerStore((state) => state.addToQueue)
  // The winner's gold border and the decision wait for "Reveal decision",
  // here or on the watch page, which shares this flag.
  const [decisionRevealed, revealDecision] = useDecisionReveal(videoId)

  const year = new Date(date).getFullYear()
  const styleNumber = typeof style === "number" ? style : undefined
  const videoMeta = { style: styleNumber, tournament, year, affTeam, negTeam }

  const youtubeUrl = `https://www.youtube.com/watch?v=${videoId}`
  const hasTeams = !!(affTeam || negTeam)
  const hasFullMetadata = Boolean(tournament && affTeam && negTeam)
  const styleSuffix = styleNumber === 1 ? " (Policy)" : styleNumber === 2 ? " (PF)" : styleNumber === 3 ? " (LD)" : ""
  const cleanTournament = tournament ? tournament.replace(/\d+/g, "").trim() + styleSuffix : undefined
  // Prefer the competition season on the tuple so Sep/Nov LD/PF topics resolve
  // under e.g. 2027 (26-27), not the publish calendar year alone.
  const seasonYear = typeof video[17] === "number" && video[17] > 0 ? video[17] : year
  const monthShort = formatVideoDate(date, "month") || undefined
  const yearTopic = getYearTopic(seasonYear, styleNumber, topics, monthShort)

  return (
    <TooltipProvider>
      <div className="block h-full relative group/card">
        <Card
          className={`overflow-hidden hover:shadow-lg transition-shadow duration-300 flex flex-col h-full relative p-0 gap-1 ${
            isPlaying ? "ring-2 ring-primary" : ""
          } ${
            isHidden
              ? "opacity-60 ring-2 ring-dashed ring-muted-foreground/50"
              : ""
          }`}
        >
          <GlowingEffect
            spread={80}
            glow={false}
            disabled={false}
            proximity={200}
            inactiveZone={0.3}
            borderWidth={3}
            blur={2}
            movementDuration={0.5}
          />

          {isHidden && (
            <div className="absolute top-1 left-1 z-10">
              <span className="text-[9px] bg-muted/90 text-muted-foreground py-0.5 rounded font-medium">
                Hidden
              </span>
            </div>
          )}

          <VideoCardThumbnail
            videoId={videoId}
            title={title}
            showThumbnails={showThumbnails}
            isPlaying={isPlaying}
            isTopPick={isTopPick}
            hasFullMetadata={hasFullMetadata}
            hasTeams={hasTeams}
            cleanTournament={cleanTournament}
            year={year}
            roundLevel={roundLevel}
            affTeam={affTeam}
            negTeam={negTeam}
            affWin={decisionRevealed ? affWin : null}
            arg1AC={arg1AC}
            arg2NR={arg2NR}
            youtubeUrl={youtubeUrl}
            videoMeta={videoMeta}
            styleNumber={styleNumber}
            video={video}
            publishDate={date}
          />

          <VideoCardActions
            video={video}
            videoId={videoId}
            title={title}
            youtubeUrl={youtubeUrl}
            date={date}
            channel={channel}
            viewCount={viewCount}
            description={description}
            yearTopic={yearTopic}
            isInQueue={isInQueue}
            addToQueue={addToQueue}
            videoMeta={videoMeta}
            judgeDecision={judgeDecision}
            affWin={affWin}
            decisionRevealed={decisionRevealed}
            onRevealDecision={revealDecision}
            isHidden={isHidden}
            onHideVideo={onHideVideo}
            onUnhideVideo={onUnhideVideo}
            onBadgeClick={onBadgeClick}
            showFullDate={showFullDate}
            showDescription={showDescription}
            showDuration={showDuration}
          />
        </Card>
      </div>
    </TooltipProvider>
  )
}

/**
 * Memoised: the grid re-renders on every keystroke in the search box and on
 * every page appended by infinite scroll, and without this each of those
 * re-rendered every card already on screen.
 */
export const VideoCard = memo(VideoCardComponent)
