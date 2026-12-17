/**
 * @fileoverview Thumbnail section for a video card with metadata overlay badges and play state.
 * @module components/video-card/VideoCardThumbnail
 */

"use client"

import { useState, useEffect } from "react"
import { Play, Volume2 } from "lucide-react"
import { cn } from "../../../ui/lib/utils"
import { TOURNAMENT_COLORS, getRoundBadgeColor, TOC_TOURNAMENT_IMAGE, isTOCTournament, isYouTubePlaceholder } from "./videoCardUtils"
import { TopPickBadge } from "./TopPickBadge"
import { NewVideoBadge } from "./NewVideoBadge"
import { displayRoundLevel } from "./round-level"
import { WatchProgressBadge, WatchProgressBar } from "./WatchProgressBadge"
import { useWatchHistoryEntry } from "../../../hooks/useWatchHistory"
import { useVideoNewBadge } from "../../../hooks/useVideoNewBadge"
import { videoRouteHref } from "../../../lib/video-route"
import { videoWatchHref } from "../../../lib/video-slug"
import { getTournamentBadge, getTournamentLogo } from "./tournamentLogos"
import { TournamentNameBadge } from "./TournamentNameBadge"
import { TeamNameLink } from "./TeamNameLink"
import { TEAM_SIDE_SURFACE_CLASS, TeamCodeLabel } from "@debate-ai/rankings/src/leaderboard/team-label/TeamLabel"
import { useContextTeamRanking } from "../../../hooks/useVideoTeamRankings"
import type { VideoType } from "../../../types/videos"
import { ArgumentLabels } from "./ArgumentLabels"

/** Shape of the video metadata forwarded to the player store on play. */
interface VideoMeta {
  style?: number
  tournament?: string | null
  year: number
  affTeam?: string | null
  negTeam?: string | null
}

/** Props for the {@link VideoCardThumbnail} component. */
interface VideoCardThumbnailProps {
  /** YouTube video ID used to build the thumbnail URL. */
  videoId: string
  /** Video title shown in the overlay when full metadata is unavailable. */
  title: string
  /** When `false` the entire thumbnail section is omitted. */
  showThumbnails: boolean
  /** Whether this video is currently playing in the persistent player. */
  isPlaying: boolean
  /** Whether this card is tagged as a top pick (shows medal badge). */
  isTopPick: boolean
  /** Whether all structured metadata fields are populated. */
  hasFullMetadata: boolean
  /** Whether affirmative/negative team names are present. */
  hasTeams: boolean
  /** Tournament name with year digits stripped, shown as an overlay badge. */
  cleanTournament?: string
  /** Publication year of the video. */
  year: number
  /** Round level string (e.g. `"Finals"`, `"Quarterfinals"`). */
  roundLevel?: string | null
  /** Affirmative team name. */
  affTeam?: string | null
  /** Negative team name. */
  negTeam?: string | null
  /** Whether the affirmative team won (`true`), neg won (`false`), or unknown. */
  affWin?: boolean | null
  /** Affirmative 1AC argument label. */
  arg1AC?: string | null
  /** Negative 2NR argument label. */
  arg2NR?: string | null
  /** Full YouTube watch URL for the external-link fallback. */
  youtubeUrl: string
  /** Metadata forwarded to the player store when the user starts playback. */
  videoMeta: VideoMeta
  /** Style number used for tournament badge colour lookup. */
  styleNumber?: number
  /** The full video tuple for building the canonical watch page URL. */
  video?: VideoType
  /** Publish date string (tuple index 2) for the New badge window. */
  publishDate?: string
}

/**
 * Renders the 16:9 thumbnail area of a video card.
 *
 * Features:
 * - Lazy-loads the YouTube `mqdefault` thumbnail via `next/image`.
 * - Detects image load failures via `MutationObserver` + error events and
 *   fades the broken image out, falling back to the metadata overlay alone.
 * - Overlays tournament, year, round-level, and team badges when full metadata
 *   is available, otherwise shows the video title as a pill link.
 * - Dims and shows a "Now playing" indicator when `isPlaying` is `true`.
 * - Shows a hover play button when the card is not playing.
 *
 * @param props - See {@link VideoCardThumbnailProps}.
 */
export function VideoCardThumbnail({
  videoId,
  title,
  showThumbnails,
  isPlaying,
  isTopPick,
  hasFullMetadata,
  hasTeams,
  cleanTournament,
  year,
  roundLevel,
  affTeam,
  negTeam,
  affWin,
  arg1AC,
  arg2NR,
  youtubeUrl,
  videoMeta,
  styleNumber,
  video,
  publishDate,
}: VideoCardThumbnailProps) {
  const [thumbnailFailed, setThumbnailFailed] = useState(false)
  const roundLabel = displayRoundLevel(roundLevel)
  // Subscribed here rather than passed down: the grid's cards are memoised and
  // a progress write every twenty seconds would otherwise re-render all of
  // them. See `hooks/useWatchHistory.ts`.
  const watched = useWatchHistoryEntry(videoId)
  const dateForNew = publishDate ?? (typeof video?.[2] === "string" ? video[2] : "")
  const { showNew, dismissNew } = useVideoNewBadge(videoId, dateForNew)
  const affRanking = useContextTeamRanking(video, affTeam)
  const negRanking = useContextTeamRanking(video, negTeam)

  // Grids reuse card instances as the user filters and pages, so a failure
  // recorded for one video must not stick to the next one rendered here.
  useEffect(() => {
    setThumbnailFailed(false)
  }, [videoId])

  if (!showThumbnails) return null

  const watchHref = video ? videoRouteHref(video) : videoWatchHref(title)

  return (
    <div className="relative w-full aspect-[16/9] overflow-hidden bg-muted">
      <a
        href={watchHref}
        className="absolute inset-0 z-10"
        aria-label={`Watch "${title}" with transcript`}
      />
      {/*
        A plain <img>, deliberately, rather than next/image with `fill`:
        `fill` only positions the image through inline styles, and the Vite
        shim this app builds with hands remote URLs to a layout component that
        emits none of them. The thumbnail then dropped out of the ratio box and
        rendered at its intrinsic size below it, leaving a tall blank band at
        the top of every card with the overlay floating in the middle of it.
        There is nothing to lose here either way — images are configured
        unoptimized, and YouTube already serves this at a fixed size.
      */}
      <img
        src={`https://img.youtube.com/vi/${videoId}/mqdefault.jpg`}
        alt={title}
        loading="lazy"
        decoding="async"
        onError={() => setThumbnailFailed(true)}
        onLoad={(event) => {
          if (isYouTubePlaceholder(event.currentTarget)) setThumbnailFailed(true)
        }}
        ref={(node) => {
          if (node?.complete && (node.naturalHeight === 0 || isYouTubePlaceholder(node))) setThumbnailFailed(true)
        }}
        className={`absolute inset-0 h-full w-full object-cover transition-opacity ${
          thumbnailFailed ? "opacity-0" : "opacity-100"
        }`}
      />

      {/* Watch page link overlay - clicking the card navigates to watch page */}
      <a
        href={video ? videoRouteHref(video) : videoWatchHref(title)}
        className="absolute inset-0 z-10"
        aria-label={`Watch "${title}" with transcript`}
      />

      {/* Metadata overlay */}
      <div className="absolute inset-0 flex items-center justify-center p-3">
        <div className="max-w-[90%]">
          {hasFullMetadata ? (
            <div className="flex flex-col items-center justify-center gap-1.5">
              {/* Row 1: tournament · year · round */}
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {isTopPick && (
                  <TopPickBadge
                    videoId={videoId}
                    affTeam={affTeam}
                    negTeam={negTeam}
                    title={title}
                    tournament={cleanTournament}
                    year={year}
                    roundLevel={roundLevel}
                    size="md"
                  />
                )}
                {cleanTournament ? (() => {
                  const logo = getTournamentLogo(cleanTournament);
                  const badge = getTournamentBadge(cleanTournament);
                  if (logo) {
                    if (typeof logo === "string") {
                      return (
                        <>
                          <img
                            src={logo}
                            alt={cleanTournament}
                            className="h-6 w-auto object-contain drop-shadow-lg [filter:drop-shadow(0_0_2px_rgba(0,0,0,0.7))]"
                          />
                          {badge && <TournamentNameBadge label={badge} />}
                        </>
                      );
                    }
                    if (typeof logo === "function") {
                      const LogoComp = logo;
                      return (
                        <>
                          <LogoComp className="h-6 w-auto object-contain drop-shadow-lg [filter:drop-shadow(0_0_2px_rgba(0,0,0,0.7))]" />
                          {badge && <TournamentNameBadge label={badge} />}
                        </>
                      );
                    }
                    // StaticImageData from Next.js
                    return (
                      <>
                        <img
                          src={logo.src}
                          alt={cleanTournament}
                          className="h-6 w-auto object-contain drop-shadow-lg [filter:drop-shadow(0_0_2px_rgba(0,0,0,0.7))]"
                        />
                        {badge && <TournamentNameBadge label={badge} />}
                      </>
                    );
                  }
                  if (isTOCTournament(cleanTournament)) {
                    return (
                      <img
                        src={TOC_TOURNAMENT_IMAGE}
                        alt="Tournament of Champions"
                        className="h-6 w-auto object-contain drop-shadow-lg [filter:drop-shadow(0_0_2px_rgba(0,0,0,0.7))]"
                      />
                    );
                  }
                  return (
                    <span
                      className={cn(
                        "text-sm font-bold backdrop-blur-md border px-2 py-1 rounded [font-variant:small-caps] tracking-wider shadow-lg",
                        styleNumber && TOURNAMENT_COLORS[styleNumber]
                          ? TOURNAMENT_COLORS[styleNumber]
                          : "text-purple-300 bg-purple-900/80 border-purple-400/90",
                      )}
                    >
                      {cleanTournament}
                    </span>
                  );
                })() : null}
                {year && (
                  <span className="text-sm font-bold text-orange-300 backdrop-blur-md bg-orange-900/80 border border-orange-400/90 px-2 py-1 rounded shadow-lg">
                    '{String(year).slice(-2)}
                  </span>
                )}
                {/* Elimination rounds only; a prelim's R1–R8 would crowd the card. */}
                {roundLabel && !/\d/.test(roundLabel) && (
                  <>
                    {roundLabel === "Final" && (
                      <span className="text-base">🏆</span>
                    )}
                    <span
                      className={cn(
                        "text-sm font-semibold px-2 py-1 rounded border backdrop-blur-md shadow-lg",
                        getRoundBadgeColor(roundLabel),
                      )}
                    >
                      {roundLabel}
                    </span>
                  </>
                )}
              </div>

              {/* Row 2: aff vs neg team badges */}
              {hasTeams && (
                <div className="flex flex-wrap items-start justify-center gap-2">
                  {affTeam && (
                    <div className="flex flex-col items-center gap-0.5">
                      <TeamNameLink
                        team={affTeam}
                        ranking={affRanking}
                        raised
                        className={cn(
                          "text-xs font-bold backdrop-blur-md px-1.5 py-0.5 rounded",
                          TEAM_SIDE_SURFACE_CLASS.aff,
                          affWin === true
                            ? "border-[3px] border-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.6)]"
                            : "border border-blue-400/90 shadow-lg",
                        )}
                      >
                        <TeamCodeLabel label={affTeam} ranking={affRanking} side="aff" year={year} bare showRank />
                      </TeamNameLink>
                      {arg1AC && (
                        <span className="text-xs font-medium text-blue-100 backdrop-blur-md bg-blue-950/90 px-2 py-0.5 rounded border border-blue-800/50 shadow-sm text-center max-w-[120px] leading-tight">
                          <ArgumentLabels text={arg1AC} tone="overlay" className="justify-center" />
                        </span>
                      )}
                    </div>
                  )}
                  {negTeam && (
                    <div className="flex flex-col items-center gap-0.5">
                      <TeamNameLink
                        team={negTeam}
                        ranking={negRanking}
                        raised
                        className={cn(
                          "text-xs font-bold backdrop-blur-md px-1.5 py-0.5 rounded",
                          TEAM_SIDE_SURFACE_CLASS.neg,
                          affWin === false
                            ? "border-[3px] border-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.6)]"
                            : "border border-red-400/90 shadow-lg",
                        )}
                      >
                        <TeamCodeLabel label={negTeam} ranking={negRanking} side="neg" year={year} bare showRank />
                      </TeamNameLink>
                      {arg2NR && (
                        <span className="text-xs font-medium text-red-100 backdrop-blur-md bg-red-950/90 px-2 py-0.5 rounded border border-red-800/50 shadow-sm text-center max-w-[120px] leading-tight">
                          <ArgumentLabels text={arg2NR} tone="overlay" className="justify-center" />
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            /* Fallback: title pill link when metadata is sparse */
            <div className="flex flex-col items-center gap-2">
              {isTopPick && (
                <TopPickBadge
                  videoId={videoId}
                  affTeam={affTeam}
                  negTeam={negTeam}
                  title={title}
                  tournament={cleanTournament}
                  year={year}
                  roundLevel={roundLevel}
                  size="lg"
                />
              )}
              <a
                href={watchHref}
                onClick={(e) => e.stopPropagation()}
                className="group/link block text-center"
                title={`Watch "${title}"`}
              >
                <div className="backdrop-blur-md bg-white/90 border border-white px-3 py-2 rounded-lg shadow-lg">
                  <h3 className="text-base font-semibold text-blue-600 line-clamp-3 group-hover/link:text-blue-800 transition-colors">
                    {title}
                  </h3>
                </div>
              </a>
            </div>
          )}
        </div>
      </div>

      {/* New (last 2 weeks) — click dismisses; watch progress sits beside it */}
      {showNew && (
        <NewVideoBadge
          onDismiss={dismissNew}
          className="absolute left-1.5 top-1.5 z-20"
        />
      )}
      {/* How much of this the user has already watched */}
      <WatchProgressBadge entry={watched} className="absolute right-1.5 top-1.5 z-10" />

      {/* Play state overlay */}
      {isPlaying ? (
        <div className="absolute inset-0 flex items-center justify-center bg-black/60">
          <div className="flex items-center gap-2 text-white text-sm font-medium">
            <Volume2 className="h-5 w-5 animate-pulse" />
            <span>Now playing</span>
          </div>
        </div>
      ) : (
        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover/card:opacity-100 transition-opacity bg-black/30">
          <div className="bg-black/70 rounded-full p-3">
            <Play className="h-6 w-6 text-white fill-white" />
          </div>
        </div>
      )}

      <WatchProgressBar entry={watched} />
    </div>
  )
}

