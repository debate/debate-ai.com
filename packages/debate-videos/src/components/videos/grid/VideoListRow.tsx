/**
 * @fileoverview One video row of the list layout — the leaf of the tree the
 * rows are grouped into (see `video-tree.ts`).
 *
 * The row is stacked tiers next to a thumbnail: the title on top (left off
 * for a round whose tournament, level and teams are all recorded — those say
 * everything it would), the details that identify the video when its groups
 * are scrolled off or collapsed away — the round level and tournament for a
 * round, the channel and category for a lecture — and under them the row's
 * action icons. It stands for a *slot*, so a stacked playlist occupies one
 * row and the `<` / `>` control at the head of the actions swaps which
 * member the row is showing.
 *
 * The 1AC/2NR argument labels, when recorded, sit in small type under the
 * team that ran them in the Aff and Neg cells — the same pairing the cards
 * (`VideoCardThumbnail`) draw. A team name links to its team page (see
 * `videoTeamHref`) and, when the rankings know it, carries its rating; only a
 * label with no team code (a bare school) searches the library instead.
 */

"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Star, ExternalLink, EyeOff, Eye, ListPlus, ListVideo, Play } from "lucide-react"
import { AddToPlaylistButton } from "../playlists/AddToPlaylistButton"
import { getTournamentBadge, getTournamentLogo } from "../card/tournamentLogos"
import { TournamentNameBadge } from "../card/TournamentNameBadge"
import { cn } from "../../../ui/lib/utils"
import { Tooltip, TooltipContent, TooltipTrigger } from "../../../ui/primitives/tooltip"
import { useVideoPlayerStore } from "../../../state/videoPlayerStore"
import { STYLE_COLORS, getRoundBadgeColor, isYouTubePlaceholder } from "../card/videoCardUtils"
import { VideoDateBadge } from "../card/VideoDateBadge"
import { seasonYearForDate } from "../../../data/video-rows"
import { ViewCount } from "@debate-ai/rankings/src/view-count"
import { TopPickBadge } from "../card/TopPickBadge"
import { WatchProgressBadge } from "../card/WatchProgressBadge"
import { VideoDuration } from "../card/VideoDuration"
import { useWatchHistoryEntry } from "../../../hooks/useWatchHistory"
import { formatWatchedAgo } from "../../../state/videoWatchHistory"
import { HideConfirmDialog } from "../card/VideoCardDialogs"
import { PopoutPlayerButton } from "../watch/PopoutPlayerButton"
import { videoRouteHref } from "../../../lib/video-route"
import { videoDisplayTitle } from "../../../lib/computed-title"
import { StackNav, stackMemberLabel, stackMemberLabels } from "../card/StackNav"
import { cleanTournamentName, videoCategoryLabel } from "./video-tree"
import { displayRoundLevel } from "../card/round-level"
import { TOC_TOURNAMENT_IMAGE } from "../card/videoCardUtils"
import { treeIndentStyle } from "./tree-indent"
import { FormatBadge, videoFormat } from "./FormatBadge"
import { type VideoTeamRanking } from "../../../hooks/useVideoTeamRankings"
import { videoTeamHref } from "../../../lib/video-team-href"
import { TeamCodeLabel, type TeamSide } from "@debate-ai/rankings/src/leaderboard/team-label/TeamLabel"
import type { TopicType, VideoType } from "../../../types/videos"
import { hasDecision } from "../../../lib/decision-summary"
import { useDecisionReveal } from "../../../hooks/useDecisionReveal"
import { isDescriptionHidden } from "../card/HiddenDescription"
import { ArgumentLabels } from "../card/ArgumentLabels"

/**
 * One slot of the row's action strip. Below md the strip runs the full width
 * of the row under the thumbnail and its slots share that width evenly, up to
 * a 44px touch target each, so every icon sits in an equal box on one line.
 * `min-w-0!` lets a slot shrink past the app's mobile `button { min-width:
 * 44px }` rule, which would otherwise push the strip onto several lines.
 * From md up the slots shrink back to the tight padded icons of the desktop
 * list.
 */
const ACTION_SLOT =
  "inline-flex h-11 min-w-0! max-w-11 flex-1 items-center justify-center rounded md:h-auto md:max-w-none md:flex-none md:p-1"

/** Icon size inside an {@link ACTION_SLOT}: larger on a phone. */
const ACTION_ICON = "h-4 w-4 md:h-3.5 md:w-3.5"

/** Thumbnail strip at the head of a row, 16:9 like the cards'. */
function RowThumbnail({
  videoId,
  title,
  isPlaying,
}: {
  videoId: string
  title: string
  isPlaying: boolean
}) {
  const [failed, setFailed] = useState(false)

  return (
    <span
      className={cn(
        // 160×90 at full width, the native size of YouTube's `mqdefault`, and
        // a step down on a phone rather than gone: a row without its
        // thumbnail is the hardest kind to pick a video out of.
        "relative block aspect-video w-24 shrink-0 overflow-hidden rounded border border-border bg-muted sm:w-40",
        isPlaying && "border-primary",
      )}
    >
      {/* A plain <img>, as on the cards: one request per row, no layout work,
          and a thumbnail YouTube never generated just fades out. */}
      {!failed && (
        <img
          src={`https://img.youtube.com/vi/${videoId}/mqdefault.jpg`}
          alt=""
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
          onLoad={(event) => {
            if (isYouTubePlaceholder(event.currentTarget)) setFailed(true)
          }}
        />
      )}
      {failed && (
        <span className="flex h-full w-full items-center justify-center px-1 text-center text-[10px] leading-tight text-muted-foreground">
          {title.slice(0, 28)}
        </span>
      )}
      {isPlaying && (
        <span className="absolute inset-0 flex items-center justify-center bg-background/50">
          <Play className="h-4 w-4 fill-current text-primary" />
        </span>
      )}
    </span>
  )
}

/**
 * An Aff or Neg cell: the team, and under it the argument it ran if known.
 *
 * A team found in the current season's rankings (`ranking`) links to its
 * team page and shows its rank (e.g. "#4") as a badge inside the label,
 * whose tooltip lists the team's stats. A team found in a past college
 * season's table links to its past-team page (see `PastTeamProfile`) and
 * shows its last names and its rank that season. A team the rankings don't
 * know links to the `@school-initials` page its label names. Only a label
 * that can't be resolved to a team page (no team code) falls back: with
 * `onSearch` the name is a button that searches the library for that team's
 * videos instead of opening the row, else it is plain text. The team is
 * drawn as a {@link TeamCodeLabel}: school logo or name, then last names
 * (from the rankings row) or initials.
 */
function TeamCell({
  side,
  team,
  argument,
  ranking,
  year,
  onSearch,
}: {
  side: TeamSide
  team?: string | null
  argument?: string | null
  ranking?: VideoTeamRanking | null
  /** The round's year, so the team's hover card finds the right pair's all-time records. */
  year?: number | null
  onSearch?: (text: string) => void
}) {
  const href = videoTeamHref(team, ranking)
  return (
    <td className="px-3 py-3 align-top text-sm">
      <div className="flex min-w-0 items-center gap-1.5">
        {!team ? (
          <span className="text-muted-foreground">—</span>
        ) : href ? (
          <Link
            href={href}
            onClick={(e) => e.stopPropagation()}
            title={`${ranking ? `${ranking.school} ${ranking.name}` : team} — team page`}
            className="min-w-0 text-left hover:text-primary hover:underline"
          >
            <TeamCodeLabel label={team} ranking={ranking} side={side} year={year} showRank />
          </Link>
        ) : onSearch ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onSearch(team)
            }}
            title={`Search for ${team}`}
            className="max-w-full text-left hover:text-primary hover:underline"
          >
            <TeamCodeLabel label={team} ranking={ranking} side={side} year={year} showRank />
          </button>
        ) : (
          <TeamCodeLabel label={team} ranking={ranking} side={side} year={year} showRank />
        )}
      </div>
      {argument && (
        <div className="mt-0.5 line-clamp-2 text-xs leading-tight text-muted-foreground" title={argument}>
          <ArgumentLabels text={argument} />
        </div>
      )}
    </td>
  )
}

export function VideoListRow({
  video,
  depth,
  stackVideos,
  stackIndex,
  onStackSelect,
  isFavorite,
  isHidden,
  isTopPick,
  isRoundMode,
  showWatched,
  showThumbnails,
  onToggleFavorite,
  onHideVideo,
  onUnhideVideo,
  onSearch,
  affRanking,
  negRanking,
  showFormat = false,
  topics,
}: {
  video: VideoType
  /** Tree depth, for the row's indent. */
  depth: number
  /** The stack this row stands for; one entry for a standalone video. */
  stackVideos: VideoType[]
  /** Index of {@link video} within `stackVideos`. */
  stackIndex: number
  /** Flips the row to another member of the stack. */
  onStackSelect: (index: number) => void
  isFavorite: boolean
  isHidden: boolean
  isTopPick: boolean
  isRoundMode: boolean
  /** Draws the "Last watched" cell, for the watch-history listing. */
  showWatched?: boolean
  showThumbnails: boolean
  onToggleFavorite: (videoId: string) => void
  onHideVideo: (videoId: string) => void
  onUnhideVideo: (videoId: string) => void
  /** Fallback for a team name with no team page (no team code): searches the library for it. */
  onSearch?: (text: string) => void
  /** The aff team's current-season rankings row, or its past college season's row. */
  affRanking?: VideoTeamRanking | null
  /** The neg team's current-season rankings row, or its past college season's row. */
  negRanking?: VideoTeamRanking | null
  /** Badges the tournament name with the round's debate format. */
  showFormat?: boolean
  /** `debate-topics.json`, for the season's hover topic in the date badge. */
  topics?: TopicType[]
}) {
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
  // A round's description often names the winner, so it waits for the same
  // "Reveal decision" flag the card and the watch page share.
  const [decisionRevealed, revealDecision] = useDecisionReveal(videoId)
  const descriptionHidden = isDescriptionHidden(hasDecision(affWin, judgeDecision), decisionRevealed)
  // The computed title, when the video has one, replaces the upload's.
  const title = videoDisplayTitle(video)
  const [showHideConfirm, setShowHideConfirm] = useState(false)

  // Per-field selectors rather than the whole store — see `VideoCard` for
  // why: a list holds one of these rows per loaded video, and subscribing
  // each to the store object re-rendered all of them on any player change.
  const isPlaying = useVideoPlayerStore((state) => state.activeVideoId === videoId)
  const isInQueue = useVideoPlayerStore((state) =>
    state.queue.some((item) => item.videoId === videoId),
  )
  const addToQueue = useVideoPlayerStore((state) => state.addToQueue)
  const watched = useWatchHistoryEntry(videoId)
  const router = useRouter()

  const styleNumber = typeof style === "number" ? style : undefined
  const categoryLabel = videoCategoryLabel(video)
  const year = new Date(date).getFullYear()
  const storedSeason = video[17]
  const seasonYear =
    typeof storedSeason === "number" && storedSeason > 0 ? storedSeason : seasonYearForDate(date)
  const cleanTournament = cleanTournamentName(tournament)
  const roundLabel = displayRoundLevel(roundLevel)
  const youtubeUrl = `https://www.youtube.com/watch?v=${videoId}`
  // A round whose tournament, level and both teams are recorded is fully
  // described by its badge, tournament and team cells; the uploader's title
  // only repeats them, so it is left off. Anything less and the title is the
  // one place the missing pieces show.
  const hasCoreRoundInfo = Boolean(
    isRoundMode && cleanTournament && roundLevel?.trim() && affTeam?.trim() && negTeam?.trim(),
  )
  // A round with no Aff or Neg recorded would leave both team cells as bare
  // dashes, so its first cell spans them instead and the title gets the room.
  const spansTeamCells = Boolean(
    isRoundMode && !affTeam?.trim() && !negTeam?.trim() && !arg1AC?.trim() && !arg2NR?.trim(),
  )

  return (
    <>
      <tr
        // The row opens the video's watch page; the popout-player icon among
        // its actions is the way to play it without leaving the listing. A
        // table row cannot be a link, so a modifier-click is honoured by hand.
        onClick={(e) => {
          const href = videoRouteHref(video)
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) {
            window.open(href, "_blank", "noopener")
            return
          }
          router.push(href)
        }}
        className={cn(
          "cursor-pointer border-b border-border last:border-0 transition-colors hover:bg-accent/50",
          isPlaying && "bg-primary/10 hover:bg-primary/10",
          isHidden && "opacity-50",
        )}
      >
        <td
          className="py-2 pr-2 align-top sm:py-3 sm:pr-3"
          style={treeIndentStyle(depth)}
          colSpan={spansTeamCells ? 3 : undefined}
        >
          {/* A grid rather than a flex row so that on a phone the actions can
              drop under the thumbnail and use the row's full width, while from
              sm up they stay in the text column beside it. The left padding
              from sm up stands in for a group row's chevron, so titles line up
              under the round they belong to rather than under its arrow.
              Lectures are listed flat, with no group rows to line up under. */}
          <div
            className={cn(
              "grid items-start gap-x-2 gap-y-1 sm:gap-x-3 sm:gap-y-1.5",
              showThumbnails
                ? "grid-cols-[auto_minmax(0,1fr)] sm:grid-rows-[auto_1fr]"
                : "grid-cols-[minmax(0,1fr)]",
              isRoundMode && "sm:pl-7",
            )}
          >
            {showThumbnails && (
              <span className="sm:row-span-2">
                <RowThumbnail videoId={videoId} title={title} isPlaying={isPlaying} />
              </span>
            )}
          <div className="min-w-0">
            {!hasCoreRoundInfo && (
                <div className="line-clamp-3 text-sm font-medium leading-snug text-foreground">
                  {title}
                </div>
              )}
              <div className={cn("flex", !hasCoreRoundInfo && "mt-0.5", "items-center gap-1.5 overflow-hidden text-xs text-muted-foreground")}>
                {/* The same 🎖️ medal a GOAT round's card wears on its
                    thumbnail, leading the details line so it reads as the
                    round's status rather than one more action icon. */}
                {isTopPick && (
                  <TopPickBadge
                    videoId={videoId}
                    affTeam={affTeam}
                    negTeam={negTeam}
                    title={title}
                    tournament={cleanTournament}
                    year={year}
                    roundLevel={roundLevel}
                    size="xs"
                    className="shrink-0"
                  />
                )}
                {isRoundMode ? (
                  <>
                    {roundLabel && (
                      <span
                        className={cn(
                          "inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 text-[11px] font-medium",
                          getRoundBadgeColor(roundLabel),
                        )}
                      >
                        {roundLabel}
                      </span>
                    )}
                    {showFormat && <FormatBadge style={styleNumber} />}
                    <span className="truncate">
                      {(() => {
                        const logo = getTournamentLogo(cleanTournament);
                        const badge = getTournamentBadge(cleanTournament);
                        if (logo) {
                          if (typeof logo === "string") {
                            return (
                              <span className="flex items-center gap-1.5">
                                <img src={logo} alt={cleanTournament} className="h-4 w-auto object-contain shrink-0" />
                                {badge && <TournamentNameBadge label={badge} />}
                                {channel && (
                                  <>
                                    <span className="text-muted-foreground">·</span>
                                    <span className="truncate">{channel}</span>
                                  </>
                                )}
                              </span>
                            );
                          }
                          if (typeof logo === "function") {
                            const LogoComp = logo;
                            return (
                              <span className="flex items-center gap-1.5">
                                <LogoComp className="h-4 w-auto object-contain shrink-0" />
                                {badge && <TournamentNameBadge label={badge} />}
                                {channel && (
                                  <>
                                    <span className="text-muted-foreground">·</span>
                                    <span className="truncate">{channel}</span>
                                  </>
                                )}
                              </span>
                            );
                          }
                          // StaticImageData from Next.js
                          return (
                            <span className="flex items-center gap-1.5">
                              <img src={logo.src} alt={cleanTournament} className="h-4 w-auto object-contain shrink-0" />
                              {badge && <TournamentNameBadge label={badge} />}
                              {channel && (
                                <>
                                  <span className="text-muted-foreground">·</span>
                                  <span className="truncate">{channel}</span>
                                </>
                              )}
                            </span>
                          );
                        }
                        if (cleanTournament === "TOC") {
                          return (
                            <span className="flex items-center gap-1.5">
                              <img
                                src={TOC_TOURNAMENT_IMAGE}
                                alt="Tournament of Champions"
                                className="h-4 w-auto object-contain shrink-0"
                              />
                              {channel && (
                                <>
                                  <span className="text-muted-foreground">·</span>
                                  <span className="truncate">{channel}</span>
                                </>
                              )}
                            </span>
                          );
                        }
                        return [cleanTournament, channel].filter(Boolean).join(" · ") || "—";
                      })()}
                    </span>
                  </>
                ) : (
                  <>
                    {categoryLabel && (
                      <span
                        className={cn(
                          "inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[11px] font-medium",
                          styleNumber && STYLE_COLORS[styleNumber]
                            ? STYLE_COLORS[styleNumber]
                            : "bg-muted text-muted-foreground",
                        )}
                      >
                        {categoryLabel}
                      </span>
                    )}
                    <span className="truncate">{channel || "—"}</span>
                  </>
                )}
              </div>
            </div>
            <div className={cn("col-span-full min-w-0", showThumbnails && "sm:col-span-1 sm:col-start-2")}>
              {/* The row's controls sit under the title and details rather than
                  in a column of their own, so they never crowd the Date and
                  Views cells and the table stays narrow. */}
              <div
                className="-ml-2.5 flex items-center md:ml-0 md:flex-wrap md:gap-1"
                onClick={(e) => e.stopPropagation()}
              >
                {stackVideos.length > 1 && (
                  <StackNav
                    index={stackIndex}
                    count={stackVideos.length}
                    label={stackMemberLabel(video)}
                    labels={stackMemberLabels(stackVideos)}
                    onSelect={onStackSelect}
                    variant="inline"
                    className="mr-1 shrink-0"
                  />
                )}

                {/* Every row carries it, watched or not: the point of the marker
                    is that you can hover any row and learn where you got to —
                    "Not watched" included. */}
                <span className={ACTION_SLOT}>
                  <WatchProgressBadge entry={watched} size={14} plain showUnwatched />
                </span>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <a
                      href={youtubeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cn(ACTION_SLOT, "text-muted-foreground hover:text-foreground transition-colors")}
                    >
                      <ExternalLink className={ACTION_ICON} />
                    </a>
                  </TooltipTrigger>
                  <TooltipContent>Watch on YouTube</TooltipContent>
                </Tooltip>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      onClick={() => onToggleFavorite(videoId)}
                      className={cn(
                        ACTION_SLOT,
                        "transition-colors",
                        isFavorite
                          ? "text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                      aria-label={isFavorite ? "Remove from My Favorites" : "Star to add to My Favorites"}
                    >
                      <Star className={cn(ACTION_ICON, isFavorite && "fill-current")} />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>{isFavorite ? "Remove from My Favorites" : "Star to add to My Favorites"}</TooltipContent>
                </Tooltip>

                <AddToPlaylistButton
                  videoId={videoId}
                  videoTitle={title}
                  renderTrigger={(open) => (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          onClick={open}
                          className={cn(ACTION_SLOT, "text-muted-foreground transition-colors hover:text-foreground")}
                          aria-label="Add to playlist"
                        >
                          <ListPlus className={ACTION_ICON} />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent>Add to playlist</TooltipContent>
                    </Tooltip>
                  )}
                />

                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      onClick={() => {
                        if (!isInQueue) addToQueue(videoId, title, { style: styleNumber, tournament, year, affTeam, negTeam })
                      }}
                      disabled={isInQueue}
                      className={cn(
                        ACTION_SLOT,
                        "transition-colors",
                        isInQueue ? "text-muted-foreground/50 cursor-not-allowed" : "text-muted-foreground hover:text-foreground",
                      )}
                      aria-label={isInQueue ? "In queue" : "Add to queue"}
                    >
                      <ListVideo className={ACTION_ICON} />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>{isInQueue ? "In queue" : "Add to queue"}</TooltipContent>
                </Tooltip>

                <PopoutPlayerButton
                  video={video}
                  className={ACTION_SLOT}
                  iconClassName={ACTION_ICON}
                />

                <Tooltip>
                  <TooltipTrigger asChild>
                    {isHidden ? (
                      <button
                        onClick={() => onUnhideVideo(videoId)}
                        className={cn(ACTION_SLOT, "text-muted-foreground hover:text-foreground transition-colors")}
                        aria-label="Unhide video"
                      >
                        <Eye className={ACTION_ICON} />
                      </button>
                    ) : (
                      <button
                        onClick={() => setShowHideConfirm(true)}
                        className={cn(ACTION_SLOT, "text-muted-foreground hover:text-destructive transition-colors")}
                        aria-label="Hide video"
                      >
                        <EyeOff className={ACTION_ICON} />
                      </button>
                    )}
                  </TooltipTrigger>
                  <TooltipContent>{isHidden ? "Unhide video" : "Hide video"}</TooltipContent>
                </Tooltip>
              </div>
              {/* The video's length, under the buttons rather than in a column
                  of its own. */}
              <VideoDuration videoId={videoId} className="mt-0.5 sm:mt-1" />
              {/* What the cards have always carried and the rows did not: the
                  uploader's own blurb, clamped to two lines. It is often the
                  only place a lecture says what it actually covers. */}
              {/* A round's blurb can name the winner, so until the decision is
                  revealed the row shows nothing here (no placeholder either). */}
              {description && !descriptionHidden && (
                <p className="mt-0.5 line-clamp-1 text-xs sm:mt-1 sm:line-clamp-2 leading-snug text-muted-foreground/90">
                  {description}
                </p>
              )}
            </div>
          </div>
        </td>

        {isRoundMode && !spansTeamCells && (
          <>
            <TeamCell side="aff" team={affTeam} argument={arg1AC} ranking={affRanking} year={year} onSearch={onSearch} />
            <TeamCell side="neg" team={negTeam} argument={arg2NR} ranking={negRanking} year={year} onSearch={onSearch} />
          </>
        )}

        <td className="py-3 pl-3 pr-0 align-top text-sm text-muted-foreground whitespace-nowrap">
          {/* The same stacked year / month / season the watch page header
              carries; it is a few lines tall but only ~3rem wide, so the
              title column keeps its width on a phone. */}
          <VideoDateBadge
            date={date}
            seasonYear={seasonYear}
            style={videoFormat(video)}
            topics={topics}
            className="w-fit"
          />
          {Number.isNaN(new Date(date).getTime()) && "—"}
        </td>
<td className="py-3 pl-1.5 pr-3 align-top text-sm text-muted-foreground tabular-nums whitespace-nowrap">
          <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium tabular-nums">
            <ViewCount views={viewCount} />
          </span>
        </td>
        {showWatched && (
          <td
            className="px-3 py-3 align-top text-sm text-muted-foreground whitespace-nowrap"
            title={watched?.watchedAt ? new Date(watched.watchedAt).toLocaleString() : undefined}
          >
            {watched ? formatWatchedAgo(watched.watchedAt) : "—"}
          </td>
        )}

      </tr>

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
