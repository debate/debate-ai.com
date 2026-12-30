/**
 * @fileoverview The watch page — one video at its own URL, with its
 * transcript beside it, and the related videos and the play queue
 * underneath.
 *
 * `/videos/watch/<title-slug>-<videoId>`. This is what the transcript dialog
 * over the grid used to be: the same player, the same synced transcript and
 * the same toolbar controls, but linkable, shareable, indexable, and with
 * room for the sentences to be read rather than squinted at through a modal.
 *
 * `?embed=1` is a compact layout for iframes: no app sidebar, related list,
 * or team-stats column — just the player, titles, controls and speech tabs.
 * The copy-format menu's "Embed HTML…" item hands out that iframe snippet.
 *
 * ## It is the only player while it is mounted
 *
 * The library's rule is that exactly one YouTube embed exists at a time —
 * two of them fight over playback and over picture-in-picture. So this page
 * does not mount a second player beside the floating one: on mount it claims
 * playback through `setTheaterVideoId`, which stands the floating widget
 * down, and it registers its own iframe as `videoPlayerIframeRef` so
 * `sendYouTubeCommand` (and anything built on it, like the slow-the-spread
 * speed toggle) keeps driving the embed the user is actually watching.
 *
 * Leaving the page reverses both, after writing the current position back to
 * the store — so the floating player resumes mid-sentence instead of
 * restarting, which is the whole point of it being persistent.
 *
 * ## What sits beside the player
 *
 * The right-hand column is a tab strip rather than one panel — YouTube's
 * caption cues, then the long-form documents (the round typed up speech by
 * speech, the AI summary of it), then the analysis videos an editor has tied
 * to this one. Every round — and any video whose AI summary or written
 * analysis goes speech by speech — also gets the round one tab per speech
 * there, with a judge-panel outcome simulator in each, and a speech timeline
 * under the player whose segments seek to — and open — each speech. A round
 * nobody wrote up gets its format's standard speeches, which the reader
 * times with "Mark start" (see `lib/round-formats.ts`). Those arrive as props from the server rather than being
 * fetched here: they are the reason this page is worth indexing, and a
 * crawler never waits for a client fetch.
 *
 * ## Switching videos navigates
 *
 * Anything on this page that changes the store's active video — clicking a
 * related row, picking an entry in the stacked playlist, playing
 * something from the queue panel, skipping to the next queued video —
 * navigates to that video's watch page rather than silently swapping the
 * embed, so the URL always names what is playing. The one exception is a
 * related row's popout icon, which never switches anything: it lines the
 * video up as the store's `popoutNext`, and the floating player starts it
 * once this page releases playback.
 * @module panels/watch/VideoWatchPage
 */

"use client"

import type React from "react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { AlertCircle, Eye, ListChecks, ListOrdered, ListPlus, Loader2 } from "lucide-react"
import { CommentSection } from "@debate-ai/comments"
import { SpeechStartsDialog, type SpeechDetectionControl } from "@debate-ai/timer"
import { ViewCount } from "@debate-ai/rankings/src/view-count"

import { isWatchTextEntryTarget } from "../../lib/watch-keyboard"
import { WatchToolbar } from "../../components/videos/watch/WatchToolbar"
import { TournamentBracketControl } from "../../components/videos/watch/TournamentBracketControl"
import { GetEmbedCodeDialog } from "../../components/videos/watch/GetEmbedCodeDialog"
import { PlayerIconButton } from "../../components/videos/player/PlayerIconButton"
import { AddToPlaylistButton, addToPlaylistLabel } from "../../components/videos/playlists/AddToPlaylistButton"
import { VideoDateBadge } from "../../components/videos/card/VideoDateBadge"
import { seasonYearForDate } from "../../data/video-rows"
import { WatchSidePanel, type WatchSideTab } from "../../components/videos/watch/WatchSidePanel"
import type { LinkedVideo } from "../../components/videos/watch/WatchAnalysisPanel"
import { VideoListRows } from "../../components/videos/grid/VideoListRows"
import { WatchQueuePanel } from "../../components/videos/watch/WatchQueuePanel"
import { WatchSearchBox } from "../../components/videos/watch/WatchSearchBox"
import { RelatedVideoCategoryTabs } from "../../components/videos/watch/RelatedVideoCategoryTabs"
import { WatchRebuttalRedo } from "../../components/videos/watch/WatchRebuttalRedo"
import { WatchStackPlaylist } from "../../components/videos/watch/WatchStackPlaylist"
import { WatchTeamStats } from "../../components/videos/watch/WatchTeamStats"
import {
  WatchMatchupBarProvider,
  WatchMatchupDetailsButton,
  WatchPredictedWinPct,
} from "../../components/videos/watch/WatchMatchupBarContext"
import type { SpeechFocusRequest } from "../../components/videos/watch/WatchRoundPanel"
import { useDocumentPictureInPicture } from "../../components/videos/player/useDocumentPictureInPicture"
import {
  buildEmbedUrl,
  describePlayerError,
  isPlayerMessage,
  pipEmbedUrl,
  startListening,
  watchUrl,
} from "../../components/videos/player/youtubeEmbed"
import { useTranscript } from "../../components/videos/transcript/useTranscript"
import { groupIntoSentences } from "../../components/videos/transcript/transcriptUtils"
import {
  DEBATE_STYLE_LABELS,
  TOURNAMENT_COLORS,
  getRoundBadgeColor,
  splitElimBadgeLabel,
  formatVideoDate,
  getMonthBadgeColor,
  getTournamentBadge,
  getTournamentLogo,
} from "../../components/videos/card/videoCardUtils"
import { TournamentNameBadge } from "../../components/videos/card/TournamentNameBadge"
import { displayRoundLevel } from "../../components/videos/card/round-level"
import { TopPickBadge } from "../../components/videos/card/TopPickBadge"
import { ArgumentLabels } from "../../components/videos/card/ArgumentLabels"
import { isTopPickVideo } from "../../lib/topPickBadges"
import { FormatBadge, videoFormat } from "../../components/videos/grid/FormatBadge"
import { demoStyleOfTuple } from "../../data/demo-style"
import { cn } from "../../ui/lib/utils"
import { Tooltip, TooltipContent, TooltipTrigger } from "../../ui/primitives/tooltip"
import { TeamNameLink } from "../../components/videos/card/TeamNameLink"
import { TEAM_SIDE_SURFACE_CLASS, TeamCodeLabel } from "@debate-ai/rankings/src/leaderboard/team-label/TeamLabel"
import { useVideoTeamRankings } from "../../hooks/useVideoTeamRankings"
import { LecturesSidebarShell } from "../LecturesSidebarShell"
import { useVideoState } from "../../hooks/useVideoState"
import { useDecisionReveal } from "../../hooks/useDecisionReveal"
import { useRoundDecision } from "../../hooks/useRoundDecision"
import { WatchDecision } from "../../components/videos/watch/WatchDecision"
import { WatchRoundVote } from "../../components/videos/watch/WatchRoundVote"
import { isRedoVideo } from "../../lib/redo-video"
import { SIDE_TEXT } from "../../components/videos/watch/JudgeVotes"
import type { RoundDecisionJudge } from "../../lib/round-decision"
import { useVideoFeed, useVideoMeta } from "../../hooks/useVideoFeed"
import { useRelatedVideos } from "../../hooks/useRelatedVideos"
import { useInfiniteScroll } from "../../hooks/useInfiniteScroll"
import type {
  RelatedVideoCategory,
  RelatedVideoCategoryKey,
} from "../../data/related-videos"
import {
  sendYouTubeCommand,
  useVideoPlayerStore,
  videoPlayerIframeRef,
} from "../../state/videoPlayerStore"
import { savePlayerState } from "../../state/videoPlayerPersistence"
import { recordWatchProgress } from "../../state/videoWatchHistory"
import { anotherTabIsPlaying, mayAutoplayInThisTab } from "../../state/oneTabPlayback"
import { useVideoDuration } from "../../state/videoDurations"
import { videoWatchHref } from "../../lib/video-slug"
import { videoRouteHref } from "../../lib/video-route"
import { watchAdjacentVideos } from "../../lib/watch-adjacent-videos"
import { miniPlayerHref, openMiniPlayerWindow } from "../../lib/mini-player-window"
import type { VideoDocument } from "../../lib/video-documents"
import {
  captionText,
  withCaptionTranscripts,
  withSpeechStarts,
} from "../../lib/round-speeches"
import { resolveRoundSpeeches } from "../../lib/round-formats"
import type { RoundContext } from "../../lib/speech-outcomes"
import { forgetPublishedSpeechStarts, readSpeechStarts, writeSpeechStart } from "../../state/speechStartMarks"
import { readSpeechSegmentation, writeSpeechSegmentation } from "../../state/speechAiCache"
import { shareVideoAiResult, useSharedVideoAi } from "../../state/sharedVideoAi"
import { detectRoundSpeeches } from "../../lib/speech-ai-client"
import {
  breakSkipTarget,
  leadInSkipTarget,
  preferredSpeechStart,
  speechBreaks,
  type SpeechBreak,
} from "../../lib/speech-breaks"
import {
  FORMAT_LABELS,
  applySpeechSegmentation,
  type SpeechSegmentation,
} from "../../lib/speech-segmentation"
import { lectureCategoryDisplayLabel, type VideoType } from "../../types/videos"
import { videoComputedTitle, videoDisplayTitle } from "../../lib/computed-title"
import { DebateFlowChartButton } from "../../components/videos/watch/flow-chart/DebateFlowChartButton"
import { videoPageTitle, type VideoPageTitleRanks } from "../../lib/video-page-title"
import { formatVideoCopy, type CopyFormat } from "../../lib/copy-format"
import { isVideoEmbedSearch, videoEmbedUrl } from "../../lib/video-embed"
import {
  START_SPEECH_LABELS,
  START_SPEECH_PREFERENCES,
  readWatchPreference,
  writeWatchPreference,
  type StartSpeechPreference,
} from "../../lib/watch-preferences"

/** The watch page shows one round, so it can afford its past high school season's ratings file. */
const WATCH_TEAM_RANKINGS_OPTIONS = { pastHs: true } as const

/** Shared empty default, so an absent list keeps one identity across renders. */
const NO_VIDEOS: VideoType[] = []

/** How many search results the list under the player shows at once. */
const RELATED_SEARCH_PAGE_SIZE = 40

/**
 * A team badge in a column so argument text, the predicted win %, and
 * revealed judges can stack under the Aff/Neg box without joining the
 * header's horizontal flex row as siblings of the badge.
 */
function TeamWithArgument({
  argument,
  side,
  judges,
  children,
}: {
  argument?: string | null
  side: "aff" | "neg"
  /** Judges who voted this side; shown under the Aff/Neg team card after Reveal. */
  judges?: RoundDecisionJudge[]
  children: React.ReactNode
}) {
  const label = argument?.trim()
  const sideJudges = judges ?? []
  return (
    <span className="inline-flex max-w-[16rem] flex-col items-start gap-0.5">
      {children}
      {label ? (
        <span
          title={`${side === "aff" ? "1AC" : "2NR"}: ${label}`}
          className={cn(
            "text-xs font-medium leading-tight",
            side === "aff" ? "text-blue-700 dark:text-blue-300" : "text-red-700 dark:text-red-300",
          )}
        >
          <ArgumentLabels text={label} />
        </span>
      ) : null}
      {sideJudges.length > 0 ? (
        <ul
          className="flex flex-col gap-0.5 text-xs font-medium leading-tight"
          aria-label={`Judges who voted ${side === "aff" ? "Aff" : "Neg"}`}
          data-testid={`team-card-judges-${side}`}
        >
          {sideJudges.map((judge, index) => (
            <li
              key={`${judge.name}-${index}`}
              className={SIDE_TEXT[side]}
              title={
                judge.squirreled
                  ? `Voted ${side === "aff" ? "Aff" : "Neg"} (squirreled)`
                  : `Voted ${side === "aff" ? "Aff" : "Neg"}`
              }
            >
              {judge.name}
              {judge.squirreled ? "*" : ""}
            </li>
          ))}
        </ul>
      ) : null}
    </span>
  )
}

/** How long the permalink control shows its "copied" tick. */
const COPIED_FEEDBACK_MS = 1800

export interface VideoWatchPageProps {
  /** The video this page is about; see {@link VideoType} for the index map. */
  video: VideoType
  /** Videos shown under the player — same tournament, format or category. */
  related?: VideoType[]
  /**
   * Relatedness labels for this video (tournament, format, more). Shown as
   * jump filters above the related list when there is more than one.
   */
  relatedCategories?: RelatedVideoCategory[]
  /** Which relatedness pass claimed each initial related video id. */
  relatedCategoryByVideoId?: Record<string, RelatedVideoCategoryKey>
  /** Whether `/api/videos/related` has another page past the first. */
  relatedHasMore?: boolean
  /**
   * Long-form documents for this video — the speech-by-speech transcript, the
   * AI summary, the written analysis. Each becomes a tab beside the player.
   */
  documents?: VideoDocument[]
  /** Videos an editor tied to this one; they fill the "Analysis" tab. */
  links?: LinkedVideo[]
  /**
   * Every member of the stacked playlist this video belongs to — the round
   * and its analysis, the parts of a split upload — in stack order, this
   * video included. Shown as a playlist under the player when it holds two
   * or more.
   */
  stack?: VideoType[]
  /** App-owned navigation dock, rendered at the top of the sidebar. */
  dockSlot?: React.ReactNode
  /** App-owned account menu for the sidebar's foot; see `LecturesSidebarShell`. */
  accountSlot?: React.ReactNode
  /** Compact account menu for the icon rail; see `LecturesSidebarShell`. */
  railAccountSlot?: React.ReactNode
  /** App-specific toolbar buttons — see `SlowSpreadButton`. */
  extraControls?: React.ReactNode
  /**
   * App-supplied tabs for the column beside the player, shown first — e.g. a
   * featured round's speech docs. See {@link WatchSideTab}.
   */
  sideTabs?: WatchSideTab[]
  /**
   * Each team's rank as the server found it for the page's `<title>`, so the
   * heading matches it before the client's rankings load; see
   * `loadVideoTeamRanks`.
   */
  titleRanks?: VideoPageTitleRanks
}

export function VideoWatchPage({
  video,
  related: relatedVideos = NO_VIDEOS,
  relatedCategories = [],
  relatedCategoryByVideoId = {},
  relatedHasMore = false,
  documents = [],
  links = [],
  stack = NO_VIDEOS,
  dockSlot,
  accountSlot,
  railAccountSlot,
  extraControls,
  sideTabs,
  titleRanks,
}: VideoWatchPageProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  /** Compact layout for iframe embeds: player, titles, controls, speech tabs only. */
  const isEmbed = isVideoEmbedSearch(searchParams)
  const [embedDialogOpen, setEmbedDialogOpen] = useState(false)

  // The playlist already lists its members; the related rows need not repeat them.
  const seededRelated = useMemo(() => {
    const inStack = new Set(stack.map((member) => member[0]))
    return inStack.size > 1
      ? relatedVideos.filter((candidate) => !inStack.has(candidate[0]))
      : relatedVideos
  }, [relatedVideos, stack])

  const relatedFeed = useRelatedVideos({
    videoId: video[0],
    initialVideos: seededRelated,
    initialCategories: relatedCategories,
    initialCategoryByVideoId: relatedCategoryByVideoId,
    initialHasMore: relatedHasMore,
  })

  // Drop stack companions from pages loaded after the first paint too.
  const related = useMemo(() => {
    const inStack = new Set(stack.map((member) => member[0]))
    return inStack.size > 1
      ? relatedFeed.videos.filter((candidate) => !inStack.has(candidate[0]))
      : relatedFeed.videos
  }, [relatedFeed.videos, stack])

  const relatedLoadMoreRef = useRef<HTMLDivElement | null>(null)

  const [
    videoId,
    uploadTitle,
    date,
    channel,
    viewCount,
    , // description: kept on the record, not shown here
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

  // The name the player, queue, watch history and AI prompts carry: the
  // computed title (stored, or built from the tuple) rather than the upload's.
  // Depends on the tuple alone, so it is stable while the rankings load.
  const title = useMemo(() => videoDisplayTitle(video), [video])

  // The header badges name each team by its debaters' last names when the
  // rankings of the round's own season know it (the current season, a past
  // college table, or a past high school season's ratings), else by its
  // code's initials.
  const watchedVideos = useMemo(() => [video], [video])
  const teamRanking = useVideoTeamRankings(watchedVideos, true, WATCH_TEAM_RANKINGS_OPTIONS)
  const affRanking = teamRanking(video, affTeam)
  const negRanking = teamRanking(video, negTeam)

  // The heading names the round — year, tournament, level, the teams with
  // their ranks and arguments — rather than repeating the upload's title.
  // The stored computed title comes first (it has the round's own season's
  // ranks and full last names); else one is built from the rankings loaded
  // here. A round with either doesn't show the upload's title under it.
  const pageTitle = useMemo(
    () =>
      videoComputedTitle(video) ??
      videoPageTitle(video, {
        aff: affRanking?.rank ?? titleRanks?.aff,
        neg: negRanking?.rank ?? titleRanks?.neg,
        affNames: affRanking?.name ?? null,
        negNames: negRanking?.name ?? null,
      }),
    [video, affRanking, negRanking, titleRanks],
  )

  // A demo debate is a lecture with a debate format of its own (the admin's
  // pick, else its title's guess), and that format is what makes this a round
  // page: speech detection, the timeline and the per-speech tabs all key off
  // it, exactly as for a round.
  const styleNumber = typeof style === "number" ? style : (demoStyleOfTuple(video) ?? undefined)
  const categoryLabel = typeof style === "string" ? lectureCategoryDisplayLabel(style) : undefined
  const roundLabel = displayRoundLevel(roundLevel)
  const formatStyle = videoFormat(video)
  const isTopPick = isTopPickVideo(video)
  const year = useMemo(() => new Date(date).getFullYear(), [date])
  // The competition season the round belongs to ("25-26"): the tuple's own
  // season when the feed sent one, else the one its publish date falls in.
  const seasonYear = useMemo(() => {
    const stored = video[17]
    return typeof stored === "number" && stored > 0 ? stored : seasonYearForDate(date)
  }, [video, date])
  const videoMeta = useMemo(
    () => ({ style: styleNumber, tournament, year, affTeam, negTeam }),
    [styleNumber, tournament, year, affTeam, negTeam],
  )

  const activeVideoId = useVideoPlayerStore((state) => state.activeVideoId)
  const activeVideoTitle = useVideoPlayerStore((state) => state.activeVideoTitle)
  const isPlaying = useVideoPlayerStore((state) => state.isPlaying)
  const autoplay = useVideoPlayerStore((state) => state.autoplay)
  const setAutoplay = useVideoPlayerStore((state) => state.setAutoplay)
  const playbackRate = useVideoPlayerStore((state) => state.playbackRate)
  const queue = useVideoPlayerStore((state) => state.queue)
  const isInQueue = useVideoPlayerStore((state) => state.queue.some((item) => item.videoId === videoId))
  const setActiveVideo = useVideoPlayerStore((state) => state.setActiveVideo)
  const setTheaterVideoId = useVideoPlayerStore((state) => state.setTheaterVideoId)
  const setIsPlaying = useVideoPlayerStore((state) => state.setIsPlaying)
  const addToQueue = useVideoPlayerStore((state) => state.addToQueue)
  const playNextInQueue = useVideoPlayerStore((state) => state.playNextInQueue)

  const { state: viewState, actions: viewActions } = useVideoState()
  // The decision and the winner's gold border stay hidden until the viewer
  // clicks the scales button; the video's card shares the same flag. Every
  // round has the button: one with no stored decision is looked up on
  // Tabroom / College Debate Results, and shows "?" when nothing is found.
  const [decisionRevealed, revealDecision] = useDecisionReveal(videoId)
  const isRound = styleNumber !== undefined
  // Redo videos are lectures in the library (no numeric style) but still get
  // the judging panel's community vote. Lectures do not.
  const isRedo = !isRound && isRedoVideo(uploadTitle)
  const roundDecision = useRoundDecision(videoId, decisionRevealed && isRound)
  // The winner the gold border marks: the video's own, else the looked-up one.
  const winnerAffWin = typeof affWin === "boolean" ? affWin : roundDecision.decision.affWin
  // After Reveal, list each judge under the Aff/Neg team card they voted for.
  const judgesBySide = useMemo(() => {
    const judges = roundDecision.decision.judges
    return {
      aff: judges.filter((judge) => judge.side === "aff"),
      neg: judges.filter((judge) => judge.side === "neg"),
    }
  }, [roundDecision.decision.judges])
  const { counts, meta: videoLibraryMeta } = useVideoMeta()

  // The search box above the related videos swaps the list under the player
  // for the library's matches — in place, with no navigation, so the video
  // above keeps playing while the reader lines up what to watch next.
  const [relatedQuery, setRelatedQuery] = useState("")
  // Search replaces the related list; don't keep asking for related pages
  // while the reader is looking at matches instead.
  useInfiniteScroll(
    relatedLoadMoreRef,
    !isEmbed && relatedQuery === "" && relatedFeed.hasMore,
    relatedFeed.isLoading || relatedFeed.isLoadingMore,
    relatedFeed.loadMore,
  )
  const searchFeed = useVideoFeed({
    source: "all",
    q: relatedQuery,
    pageSize: RELATED_SEARCH_PAGE_SIZE,
    enabled: relatedQuery !== "",
  })
  const searchResults = useMemo(
    () => searchFeed.videos.filter((candidate) => candidate[0] !== videoId),
    [searchFeed.videos, videoId],
  )
  const listedVideos = relatedQuery ? searchResults : related
  // Stored length feeds Chicago-style citations; the title meta no longer
  // surfaces it (the player's scrubber still shows progress).
  const storedDuration = useVideoDuration(videoId)

  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const videoWrapperRef = useRef<HTMLDivElement | null>(null)
  /** Latest position reported by the embed — handed back to the popout player on the way out. */
  const currentTimeRef = useRef(0)
  /** The video's length as the embed reports it, for the watch history's percentage. */
  const durationRef = useRef(0)
  /** The rate still needs applying to this load: a fresh embed always starts at 1x. */
  const pendingPlaybackRate = useRef(false)
  /** The breaks between speeches and whether to skip them, read by the embed's position reports. */
  const breaksRef = useRef<SpeechBreak[]>([])
  const skipBreaksRef = useRef(true)
  /** The preferred speech's start, for a round that opened at 0:00 to begin there. */
  const startSpeechTargetRef = useRef<number | null>(null)
  /** Whether this video opened at 0:00 and hasn't reached its preferred speech yet. */
  const leadInPendingRef = useRef(false)

  const [currentTime, setCurrentTime] = useState(0)
  /** The video's length, for the speech timeline's proportions; 0 until the embed reports it. */
  const [duration, setDuration] = useState(0)
  /** The last speech picked on the timeline, for the side panel to open. */
  const [focusSpeech, setFocusSpeech] = useState<SpeechFocusRequest | null>(null)
  /**
   * Second to open the embed at, resolved from the video's saved timestamp
   * once this page has claimed playback. `null` until then: the value can
   * only be read from `localStorage`, so rendering the iframe before it is
   * known would either mismatch the server's markup or reload the embed a
   * frame later.
   *
   * It is tagged with the video it belongs to because moving between two
   * watch pages reuses this component with new props — an untagged number
   * would open the incoming video at the outgoing one's position for the one
   * render before the effect below catches up.
   */
  const [startSeconds, setStartSeconds] = useState<{ videoId: string; seconds: number } | null>(
    null,
  )
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [isLinkCopied, setIsLinkCopied] = useState(false)
  const [playerError, setPlayerError] = useState<number | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  /** Position a self-inflicted reload (PiP, retry) has to resume from. */
  const [resumeSeconds, setResumeSeconds] = useState<number | null>(null)
  /**
   * Whether this browser exposes a clipboard for the permalink control.
   * Resolved in an effect rather than read during render: `navigator` does
   * not exist on the server, and deciding there would render the control
   * only on the client and mismatch the markup on hydration.
   */
  const [canCopyLink, setCanCopyLink] = useState(false)
  /** What the copy button copies; read from storage after mount, like the clipboard. */
  const [copyFormat, setCopyFormat] = useState<CopyFormat>("url")

  const {
    isSupported: isPipSupported,
    isActive: isPipActive,
    pipWindow,
    toggle: togglePip,
  } = useDocumentPictureInPicture(videoWrapperRef)

  const { snippets: cues, loading: transcriptLoading } = useTranscript(videoId, true)
  const sentences = useMemo(() => (cues ? groupIntoSentences(cues) : []), [cues])
  const hasTranscript = sentences.length > 0
  /**
   * Whether the column beside the player has anything in it. Captions arrive
   * after the first paint, so this stays true while they load and the page
   * widens only once it is settled that there is nothing to show.
   */
  /** The round's speeches as written up, or its format's standard order — empty for a lecture. */
  const baseSpeeches = useMemo(() => resolveRoundSpeeches(documents, styleNumber ?? style), [documents, styleNumber, style])
  /**
   * Speech timing is public per video (`state/sharedVideoAi.ts`): the
   * latest "Detect speeches" run and the hand-marked starts any viewer
   * published are what everyone sees.
   */
  const shared = useSharedVideoAi(videoId)
  /** Starts this browser kept unpublished (signed out, or a publish that failed). */
  const [localMarks, setLocalMarks] = useState<Record<string, number>>({})
  /** Marks made on this visit, which win over everything (`null` clears one). */
  const [sessionMarks, setSessionMarks] = useState<Record<string, number | null>>({})
  useEffect(() => {
    setLocalMarks(readSpeechStarts(videoId))
    setSessionMarks({})
  }, [videoId])
  /** Speech starts by speech key: unpublished ones fill gaps, the published map, then this visit's marks. */
  const speechMarks = useMemo(() => {
    const marks: Record<string, number> = { ...localMarks, ...shared.starts }
    for (const [key, seconds] of Object.entries(sessionMarks)) {
      if (seconds === null) delete marks[key]
      else marks[key] = seconds
    }
    return marks
  }, [localMarks, shared.starts, sessionMarks])
  const handleMarkStart = useCallback(
    (speechKey: string, seconds: number | null) => {
      const value = seconds === null ? null : Math.max(0, Math.floor(seconds))
      const next = { ...speechMarks }
      if (value === null) delete next[speechKey]
      else next[speechKey] = value
      // Kept here until the publish lands, so a signed-out mark isn't lost.
      writeSpeechStart(videoId, speechKey, value)
      setLocalMarks(readSpeechStarts(videoId))
      setSessionMarks((prev) => ({ ...prev, [speechKey]: value }))
      const forVideo = videoId
      void shareVideoAiResult(forVideo, { kind: "starts", key: "", data: next }, { replace: true }).then((status) => {
        if (status < 200 || status >= 300) return
        forgetPublishedSpeechStarts(forVideo, next)
        if (detectVideoRef.current === forVideo) setLocalMarks(readSpeechStarts(forVideo))
      })
    },
    [videoId, speechMarks],
  )
  const markedKeys = useMemo(() => new Set(Object.keys(speechMarks)), [speechMarks])
  const [startsDialogOpen, setStartsDialogOpen] = useState(false)
  /** The speeches the AI found in the captions, as this browser last ran them. */
  const [localSegmentation, setSegmentation] = useState<SpeechSegmentation | null>(null)
  /** Whether this visit ran "Detect speeches" — then its own answer shows even if it couldn't publish. */
  const [detectedHere, setDetectedHere] = useState(false)
  /**
   * The published detection wins, so a round anyone detected is placed the
   * same for every viewer; this browser's copy fills in when none is
   * published yet (or this visit's run couldn't be).
   */
  const segmentation = (detectedHere ? localSegmentation : null) ?? shared.segmentation ?? localSegmentation
  const segmentationIsShared = !!shared.segmentation && segmentation === shared.segmentation
  const [detecting, setDetecting] = useState(false)
  const [detectError, setDetectError] = useState<string | null>(null)
  const detectVideoRef = useRef(videoId)
  useEffect(() => {
    detectVideoRef.current = videoId
    setSegmentation(readSpeechSegmentation(videoId))
    setDetectedHere(false)
    setDetecting(false)
    setDetectError(null)
  }, [videoId])
  /**
   * The round speech by speech: the AI's detected timing laid over what was
   * written, then the reader's own marks (which win), then each untyped
   * speech given the captions spoken during it.
   */
  const speeches = useMemo(
    () =>
      withCaptionTranscripts(
        withSpeechStarts(applySpeechSegmentation(baseSpeeches, segmentation), speechMarks),
        sentences,
      ),
    [baseSpeeches, segmentation, speechMarks, sentences],
  )
  /** The quiet stretches between speeches (prep time, breaks) — see `lib/speech-breaks.ts`. */
  const breaks = useMemo(() => speechBreaks(speeches, cues), [speeches, cues])
  /** "Skip breaks": jump over them so playback goes speech to speech. On by default, remembered. */
  const [skipBreaks, setSkipBreaks] = useState(true)
  /** Which speech a newly opened round begins at (First / Last / 2nd / 3rd to last). */
  const [startSpeech, setStartSpeech] = useState<StartSpeechPreference>("first")
  useEffect(() => {
    setSkipBreaks(readWatchPreference("skipBreaks"))
    setStartSpeech(readWatchPreference("startSpeech"))
  }, [])
  const handleSkipBreaksChange = useCallback((value: boolean) => {
    setSkipBreaks(value)
    writeWatchPreference("skipBreaks", value)
  }, [])
  const handleStartSpeechChange = useCallback((value: StartSpeechPreference) => {
    setStartSpeech(value)
    writeWatchPreference("startSpeech", value)
  }, [])
  breaksRef.current = breaks
  skipBreaksRef.current = skipBreaks
  startSpeechTargetRef.current = useMemo(
    () => preferredSpeechStart(speeches, startSpeech),
    [speeches, startSpeech],
  )
  /** The speeches as the shared speech-start modal (@debate-ai/timer) takes them. */
  const speechStartItems = useMemo(() => speeches.map(({ key, label }) => ({ key, label })), [speeches])
  const speechStartSeconds = useMemo(() => {
    const starts: Record<string, number> = {}
    for (const speech of speeches) if (speech.startSeconds !== null) starts[speech.key] = speech.startSeconds
    return starts
  }, [speeches])
  const roundTranscript = useMemo(
    () => (baseSpeeches.length > 0 ? captionText(sentences) : ""),
    [baseSpeeches.length, sentences],
  )
  const handleDetectSpeeches = useCallback(async () => {
    if (sentences.length === 0) return
    const forVideo = videoId
    setDetecting(true)
    setDetectError(null)
    try {
      // The raw cues, not the sentences: a sentence of unpunctuated auto-captions
      // can run across the pause between two speeches and hide it.
      const { segmentation: result, source, aiError } = await detectRoundSpeeches(
        {
          captions: cues ?? sentences,
          videoTitle: title,
          formatHint:
            styleNumber !== undefined ? DEBATE_STYLE_LABELS[styleNumber as keyof typeof DEBATE_STYLE_LABELS] : undefined,
          aff: affTeam ?? undefined,
          neg: negTeam ?? undefined,
        },
        styleNumber,
      )
      if (detectVideoRef.current !== forVideo) return
      writeSpeechSegmentation(forVideo, result, source === "pauses" ? "pauses" : "ai")
      setSegmentation(result)
      setDetectedHere(true)
      // Published for every viewer of this video. The AI's answer replaces
      // whatever was there; the caption-pause fallback only fills an empty
      // slot, so it never displaces a better AI detection.
      void shareVideoAiResult(
        forVideo,
        { kind: "segmentation", key: "", data: result },
        { replace: source !== "pauses" },
      )
      if (source === "pauses") {
        setDetectError(`${aiError ?? "The AI was unavailable."} Placed speeches from the caption pauses instead — check them.`)
      }
    } catch (error) {
      if (detectVideoRef.current !== forVideo) return
      setDetectError(error instanceof Error ? error.message : "Speech detection failed.")
    } finally {
      if (detectVideoRef.current === forVideo) setDetecting(false)
    }
  }, [cues, sentences, videoId, title, styleNumber, affTeam, negTeam])
  const handleClearDetected = useCallback(() => {
    writeSpeechSegmentation(videoId, null)
    setSegmentation(null)
    setDetectedHere(false)
  }, [videoId])
  const speechDetection = useMemo<SpeechDetectionControl | undefined>(
    () =>
      baseSpeeches.length > 0 || segmentation
        ? {
            onDetect: () => void handleDetectSpeeches(),
            // Clears only this browser's unpublished copy; a published one is
            // replaced by the next detection, not deleted.
            onClear: localSegmentation && !segmentationIsShared ? handleClearDetected : undefined,
            running: detecting,
            error: detectError,
            result: segmentation
              ? `${FORMAT_LABELS[segmentation.format]} · ${segmentation.speeches.length} speech${segmentation.speeches.length === 1 ? "" : "es"} found${segmentationIsShared ? " · shared" : ""}`
              : null,
            available: sentences.length > 0,
          }
        : undefined,
    [
      baseSpeeches.length,
      segmentation,
      localSegmentation,
      segmentationIsShared,
      handleDetectSpeeches,
      handleClearDetected,
      detecting,
      detectError,
      sentences.length,
    ],
  )
  const roundContext = useMemo<RoundContext>(
    () => ({
      format: styleNumber !== undefined ? DEBATE_STYLE_LABELS[styleNumber as keyof typeof DEBATE_STYLE_LABELS] : undefined,
      tournament,
      roundLevel,
      aff: affTeam,
      neg: negTeam,
      decision: judgeDecision,
    }),
    [styleNumber, tournament, roundLevel, affTeam, negTeam, judgeDecision],
  )

  const hasSidePanel =
    (sideTabs?.length ?? 0) > 0 ||
    hasTranscript ||
    transcriptLoading ||
    speeches.length > 0 ||
    documents.some((document) => (document.body ?? "").trim().length > 0) ||
    links.length > 0

  // Claim playback from the floating popout player for as long as this page
  // is mounted, and hand it back — with the position — on the way out.
  useEffect(() => {
    // A move between two watch pages keeps this component, so everything
    // tracked about the outgoing video is cleared here rather than relying on
    // an unmount that doesn't happen.
    currentTimeRef.current = 0
    durationRef.current = 0
    setCurrentTime(0)
    setDuration(0)
    setFocusSpeech(null)
    setResumeSeconds(null)
    setPlayerError(null)

    // Opened in a new tab while another tab plays: load paused, leave that
    // tab playing (see `state/oneTabPlayback.ts`).
    setActiveVideo(videoId, title, videoMeta, undefined, { autoplay: mayAutoplayInThisTab() })
    setTheaterVideoId(videoId)
    // Remembered so the floating player can bring the reader back here.
    useVideoPlayerStore.getState().setWatchPage({ videoId, path: window.location.pathname })
    // `setActiveVideo` resolves the video's saved timestamp; read it back
    // rather than duplicating that lookup here. Seed the tracked position
    // with it too: until the embed's first `infoDelivery` broadcast arrives,
    // this is the only position known, and `handleTogglePip` reads this same
    // ref with no fallback — popping into PiP in that window should reopen
    // at the video's actual second, not a hard 0.
    const resolvedStartSeconds = useVideoPlayerStore.getState().startTime
    currentTimeRef.current = resolvedStartSeconds
    // A round opened from its very beginning starts at the preferred speech
    // instead, once the speeches are timed (they can arrive after the embed).
    leadInPendingRef.current = resolvedStartSeconds < 1
    setStartSeconds({ videoId, seconds: resolvedStartSeconds })
    return () => {
      const store = useVideoPlayerStore.getState()
      const seconds = currentTimeRef.current
      // Leaving the page is the last chance to record how far this got — the
      // next position report belongs to whatever plays next.
      recordWatchProgress({
        videoId,
        positionSeconds: seconds,
        durationSeconds: durationRef.current,
        title,
        flush: true,
      })
      if (seconds > 0 && store.activeVideoId === videoId) {
        // A video that was left paused here doesn't start in the floating
        // player over one another tab is playing.
        setActiveVideo(videoId, title, videoMeta, seconds, {
          autoplay: store.isPlaying || !anotherTabIsPlaying(),
        })
        savePlayerState({
          videoId,
          title,
          meta: videoMeta,
          isMinimized: store.isMinimized,
          playbackRate: store.playbackRate,
          queue: store.queue,
          savedTime: seconds,
        })
      }
      // Only stand down if this page is still the one holding playback: on a
      // move to another watch page the next one has already claimed it, and
      // clearing here would let the floating player back in behind it.
      if (store.theaterVideoId === videoId) setTheaterVideoId(null)
    }
  }, [videoId, title, videoMeta, setActiveVideo, setTheaterVideoId])

  // Switching the active video is a navigation here: a related row, or the
  // queue advancing, changes the URL rather than the embed behind it.
  useEffect(() => {
    // Read through to the store rather than trusting this render's snapshot:
    // on the first commit it still names whatever was playing before, which
    // would bounce the page straight back to the previous video.
    const store = useVideoPlayerStore.getState()
    if (!store.activeVideoId || store.activeVideoId === videoId) return
    // A related row is the usual way this fires, and those rows carry the
    // season, tournament and teams the canonical address is built from — so
    // that case navigates straight to it. The queue can also hold a video
    // this page has never seen, and the store keeps only an id and a title;
    // that falls back to the flat `/videos/watch/` address, which exists for
    // exactly this and redirects to the canonical one on arrival.
    const next = [...related, ...searchResults].find(
      (candidate) => candidate[0] === store.activeVideoId,
    )
    router.push(
      next
        ? videoRouteHref(next)
        : videoWatchHref(store.activeVideoTitle ?? ""),
    )
  }, [activeVideoId, activeVideoTitle, videoId, related, searchResults, router])

  // A fresh embed always starts at 1x, so re-apply the chosen rate on first play.
  useEffect(() => {
    pendingPlaybackRate.current = playbackRate !== 1
  }, [videoId, playbackRate, reloadKey])

  // Track playback from the embed's own broadcasts: position for the
  // transcript, play state for the toolbar, errors for the overlay.
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isPlayerMessage(event, iframeRef.current)) return
      try {
        const data = JSON.parse(event.data)
        if (data.event === "onError") {
          const code = typeof data.info === "number" ? data.info : Number(data.info?.errorCode)
          if (!Number.isNaN(code)) setPlayerError(code)
          return
        }
        if (data.event === "onStateChange") {
          setPlayerError(null)
          if (data.info === 1 || data.info === 3) {
            setIsPlaying(true)
            if (pendingPlaybackRate.current) {
              pendingPlaybackRate.current = false
              sendYouTubeCommand("setPlaybackRate", [playbackRate])
            }
          } else if (data.info === 2 || data.info === 0) {
            setIsPlaying(false)
            recordWatchProgress({
              videoId,
              positionSeconds:
                data.info === 0
                  ? durationRef.current || currentTimeRef.current
                  : currentTimeRef.current,
              durationSeconds: durationRef.current,
              title,
              // Only "ended" proves the video was watched through; a pause
              // just flushes whatever position it stopped at.
              completed: data.info === 0,
              flush: true,
            })
            // When autoplay is on, queue up the next video in line
            if (data.info === 0 && autoplay && queue.length > 0) {
              playNextInQueue()
            }
          }
        }
        if (data.event === "infoDelivery" && data.info?.errorCode != null) {
          const code = Number(data.info.errorCode)
          if (!Number.isNaN(code)) setPlayerError(code)
        }
        if (data.event === "infoDelivery" && data.info?.duration != null) {
          const duration = Number(data.info.duration)
          if (Number.isFinite(duration) && duration > 0) {
            durationRef.current = duration
            setDuration(duration)
          }
        }
        if (data.event === "infoDelivery" && data.info?.currentTime != null) {
          const previous = currentTimeRef.current
          // Playback just ran into a quiet break between speeches: jump to the next one.
          const reported = data.info.currentTime as number
          // Opened at 0:00: skip ahead to the preferred speech, once.
          let leadIn: number | null = null
          if (leadInPendingRef.current) {
            const target = startSpeechTargetRef.current
            leadIn = leadInSkipTarget(target, reported)
            if (leadIn !== null || (target !== null && reported >= target)) leadInPendingRef.current = false
          }
          const skipTo =
            leadIn ?? (skipBreaksRef.current ? breakSkipTarget(breaksRef.current, previous, reported) : null)
          if (skipTo !== null) sendYouTubeCommand("seekTo", [skipTo, true])
          currentTimeRef.current = data.info.currentTime as number
          setCurrentTime(data.info.currentTime as number)
          // Throttled in the store; see `state/videoWatchHistory.ts`.
          recordWatchProgress({
            videoId,
            positionSeconds: currentTimeRef.current,
            durationSeconds: durationRef.current,
            title,
          })
        }
      } catch {
        // ignore non-JSON messages
      }
    }
    // Inside PiP the wrapper page posts to the PiP window, not this one
    const targets = pipWindow ? [window, pipWindow] : [window]
    targets.forEach((target) => target.addEventListener("message", handleMessage))
    return () => targets.forEach((target) => target.removeEventListener("message", handleMessage))
  }, [playbackRate, setIsPlaying, videoId, title, pipWindow])

  // Re-send the handshake for a few seconds after every load: YouTube ignores
  // commands and posts no events until it lands, and moving the iframe into a
  // PiP window re-creates it.
  useEffect(() => {
    let attempts = 0
    startListening(iframeRef.current)
    const interval = setInterval(() => {
      startListening(iframeRef.current)
      if (++attempts >= 12) clearInterval(interval)
    }, 400)
    return () => clearInterval(interval)
  }, [videoId, reloadKey, resumeSeconds, isPipActive])

  useEffect(() => {
    setCanCopyLink(Boolean(navigator.clipboard))
    setCopyFormat(readWatchPreference("copyFormat"))
  }, [])

  useEffect(() => {
    const handleChange = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener("fullscreenchange", handleChange)
    return () => document.removeEventListener("fullscreenchange", handleChange)
  }, [])

  const setIframeRef = useCallback((el: HTMLIFrameElement | null) => {
    iframeRef.current = el
    // Claim the shared handle `sendYouTubeCommand` posts to, so the toolbar
    // and the speed toggle drive this embed rather than a torn-down one.
    videoPlayerIframeRef.current = el
  }, [])

  const seekTo = useCallback((seconds: number) => {
    sendYouTubeCommand("seekTo", [seconds, true])
    sendYouTubeCommand("playVideo")
  }, [])

  const handlePlayPause = useCallback(() => {
    sendYouTubeCommand(isPlaying ? "pauseVideo" : "playVideo")
    setIsPlaying(!isPlaying)
  }, [isPlaying, setIsPlaying])

  // Space toggles play/pause anywhere on the watch page except text entry —
  // the toolbar no longer carries a play/pause button.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== " " && event.code !== "Space") return
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
      if (isWatchTextEntryTarget(event.target)) return
      event.preventDefault()
      handlePlayPause()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [handlePlayPause])

  const handleTogglePip = useCallback(() => {
    setResumeSeconds(currentTimeRef.current)
    // The embed reloads either way; keep it playing if it was.
    if (isPlaying) setAutoplay(true)
    void togglePip()
  }, [togglePip, isPlaying, setAutoplay])

  const handleToggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined)
      return
    }
    // Fullscreen the video wrapper alone (the same element PiP hands off
    // from), not the whole left stage — a viewer asking for fullscreen wants
    // the video, not the title/description column beside it.
    void videoWrapperRef.current?.requestFullscreen?.().catch(() => undefined)
  }, [])

  const handleRetry = useCallback(() => {
    setPlayerError(null)
    setResumeSeconds(currentTimeRef.current)
    setReloadKey((key) => key + 1)
  }, [])

  const copyInFormat = useCallback(
    (format: CopyFormat) => {
      const text = formatVideoCopy(format, {
        url: window.location.href,
        title: pageTitle,
        publishedAt: date,
        durationSeconds: storedDuration || durationRef.current || null,
      })
      void navigator.clipboard
        ?.writeText(text)
        .then(() => {
          setIsLinkCopied(true)
          setTimeout(() => setIsLinkCopied(false), COPIED_FEEDBACK_MS)
        })
        .catch(() => undefined)
    },
    [pageTitle, date, storedDuration],
  )

  const handleCopyLink = useCallback(() => copyInFormat(copyFormat), [copyInFormat, copyFormat])

  const handleCopyFormatChange = useCallback(
    (format: CopyFormat) => {
      setCopyFormat(format)
      writeWatchPreference("copyFormat", format)
      copyInFormat(format)
    },
    [copyInFormat],
  )

  /** Absolute `?embed=1` URL for the iframe snippet in the copy menu. */
  const embedSrc = useMemo(() => {
    const path = videoRouteHref(video)
    const absolute =
      typeof window !== "undefined"
        ? new URL(path, window.location.origin).href
        : `https://debate-ai.com${path}`
    return videoEmbedUrl(absolute)
  }, [video])

  // The mini player window takes over playback from here, so this embed
  // pauses first — two copies of one round talking over each other is the
  // thing the one-player rule exists to prevent. The window opens at the
  // second this one had reached.
  const handleOpenMiniWindow = useCallback(() => {
    sendYouTubeCommand("pauseVideo")
    setIsPlaying(false)
    recordWatchProgress({
      videoId,
      positionSeconds: currentTimeRef.current,
      durationSeconds: durationRef.current,
      title,
      flush: true,
    })
    void openMiniPlayerWindow(miniPlayerHref(videoId, currentTimeRef.current))
  }, [setIsPlaying, videoId, title])

  // Leaving for the library hands playback to the floating player; the
  // unmount effect above carries the position across.
  const handlePopOut = useCallback(() => router.push("/videos"), [router])

  // Playlist-menu Next / Previous: stack neighbors first, else the related feed.
  const adjacentVideos = useMemo(
    () => watchAdjacentVideos(videoId, stack, related),
    [videoId, stack, related],
  )
  const goToAdjacentVideo = useCallback(
    (target: typeof adjacentVideos.next) => {
      if (!target) return
      router.push(videoRouteHref(target))
    },
    [router],
  )

  // The library seeds its search box from `?q=` on mount, so a click on a
  // tournament or channel here lands on that search rather than on an
  // unfiltered grid. A team name goes to its team page instead (see
  // `TeamNameLink`), searching only when it has none.
  const handleBadgeClick = useCallback(
    (text: string) => router.push(`/videos?q=${encodeURIComponent(text)}`),
    [router],
  )

  const resolvedStart = startSeconds?.videoId === videoId ? startSeconds.seconds : null
  const embedStart = resolvedStart === null ? null : (resumeSeconds ?? resolvedStart)
  const iframeSrc =
    embedStart === null
      ? null
      : isPipActive
        ? // about:blank PiP documents send no referrer (YouTube error 153); the wrapper does
          pipEmbedUrl(videoId, { autoplay, startSeconds: embedStart })
        : buildEmbedUrl(videoId, { autoplay, controls: true, startSeconds: embedStart })

  const quickLinkCounts = useMemo(
    () =>
      ({
        lectures: counts.lectures,
        policy: counts.byStyle[1] ?? 0,
        ld: counts.byStyle[3] ?? 0,
        pf: counts.byStyle[2] ?? 0,
        college: counts.byStyle[4] ?? 0,
        topPicks: counts.topPicks,
        favorites: viewState.favorites.size,
        statistics: counts.total,
      }) as Record<string, number>,
    [counts, viewState.favorites],
  )

  // Skip breaks, start-speech, and Speech starts sit beside Auto-scroll in
  // the By speech tab; the row under the player keeps them only when that
  // tab is hidden.
  const roundPlaybackControls =
    speeches.length > 0 ? (
      <>
        {breaks.length > 0 && (
          <label
            className="inline-flex h-6 shrink-0 cursor-pointer select-none items-center gap-1 rounded border border-border px-1.5 text-[11px] hover:bg-muted"
            title={`Jump over the ${breaks.length} quiet break${breaks.length === 1 ? "" : "s"} between speeches (prep time) so playback goes speech to speech`}
          >
            <input
              type="checkbox"
              checked={skipBreaks}
              onChange={(event) => handleSkipBreaksChange(event.target.checked)}
              className="h-3 w-3 cursor-pointer accent-primary"
            />
            Skip breaks
          </label>
        )}
        <label
          className="inline-flex h-6 shrink-0 cursor-pointer select-none items-center gap-1 rounded border border-border px-1.5 text-[11px] hover:bg-muted"
          title="When opening a new video at the beginning, start at this speech (once speeches are timed)"
        >
          Start at
          <select
            value={startSpeech}
            onChange={(event) => handleStartSpeechChange(event.target.value as StartSpeechPreference)}
            className="h-5 max-w-[7.5rem] cursor-pointer rounded border-0 bg-transparent py-0 pl-0.5 pr-0 text-[11px] focus:outline-none"
            aria-label="Which speech to start from when opening a new video"
          >
            {START_SPEECH_PREFERENCES.map((value) => (
              <option key={value} value={value}>
                {START_SPEECH_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => setStartsDialogOpen(true)}
          className="inline-flex h-6 shrink-0 items-center gap-1 rounded border border-border px-1.5 text-[11px] hover:bg-muted"
          title="Label where each speech begins"
        >
          <ListOrdered className="h-3.5 w-3.5" />
          Speech starts
        </button>
      </>
    ) : null

  // The upload month, shown as a colored badge under the year (or alone when
  // there is no year badge to stack under).
  const monthLabel = formatVideoDate(date, "month")
  // Views sit under the month/season column (year → month → season → views).
  // The channel's Follow button (#2479) sits just above the views, so views
  // stay last in the column.
  const viewsUnderSeason = (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-sm font-medium tabular-nums cursor-default">
          <ViewCount views={viewCount} icon={<Eye className="h-3.5 w-3.5" />} />
        </span>
      </TooltipTrigger>
      <TooltipContent>
        <div className="text-sm space-y-1">
          <p className="font-medium">{channel}</p>
          <p className="text-muted-foreground">{formatVideoDate(date, "full")}</p>
        </div>
      </TooltipContent>
    </Tooltip>
  )

  // Embed mode fills the frame (`min-h-[100vh]`) so chrome under the player
  // is reachable when the host iframe is viewport-tall and the framed
  // AppShell column scrolls (`overflow-y-auto`).
  const page = (
      <div
        className={cn(
          "bg-background space-y-6",
          isEmbed ? "min-h-[100vh] p-2 sm:p-3" : "min-h-screen p-3 sm:p-6",
        )}
      >
        <div className="grid grid-cols-1 gap-4 items-start">
          <div className="min-w-0 space-y-3 bg-background">
            <WatchMatchupBarProvider>
            {/* Rounds keep tournament/team badges left and the toolbar right.
                Lectures leave the toolbar alone above the player (left-aligned)
                and put category / date / views / channel under it instead —
                the season stack ("26-27" over "Dec") is the wrong shape for a
                non-round upload. */}
            <div
              className={cn(
                "flex items-center gap-3 flex-wrap",
                isRound ? "justify-between" : "justify-start",
              )}
              data-testid="watch-toolbar-row"
            >
              {isRound && (
              <div className="flex items-start gap-1.5 flex-wrap min-w-0">
                {/* Top Pick badge sits alone in its own column. */}
                {isTopPick && (
                  <div className="flex flex-col items-start gap-1" data-testid="watch-top-pick-stack">
                    <TopPickBadge
                      videoId={videoId}
                      affTeam={affTeam}
                      negTeam={negTeam}
                      title={title}
                      tournament={tournament}
                      year={year}
                      roundLevel={roundLevel}
                      size="lg"
                    />
                  </div>
                )}
                {/* Tournament + round level stack, with the format (e.g. Policy)
                    under the round level; year/month/season is a sibling column
                    with views under it, before Aff. */}
                {(tournament || year || roundLabel || formatStyle !== undefined) && (
                  <div className="flex items-start gap-1.5">
                    <div className="flex flex-col items-start gap-0">
                      {tournament && (() => {
                        const cleanT = tournament.replace(/\d+/g, "").trim();
                        const logo = getTournamentLogo(cleanT);
                        const badge = getTournamentBadge(cleanT);
                        const control = (className: string, content: React.ReactNode) => (
                          <TournamentBracketControl
                            videoId={videoId}
                            tournament={tournament}
                            searchName={cleanT}
                            onSearch={handleBadgeClick}
                            className={className}
                          >
                            {content}
                          </TournamentBracketControl>
                        );
                        if (logo) {
                          if (typeof logo === "string") {
                            return control(
                              "text-sm font-bold backdrop-blur-md border px-2 py-1 rounded shadow-lg bg-transparent",
                              <>
                                <img src={logo} alt={tournament} className="h-5 w-auto" />
                                {badge && <TournamentNameBadge label={badge} />}
                              </>,
                            );
                          }
                          if (typeof logo === "function") {
                            const LogoComp = logo;
                            return control(
                              "text-sm font-bold backdrop-blur-md border px-2 py-1 rounded shadow-lg bg-transparent",
                              <>
                                <LogoComp className="h-5 w-auto" />
                                {badge && <TournamentNameBadge label={badge} />}
                              </>,
                            );
                          }
                          // StaticImageData from Next.js
                          return control(
                            "text-sm font-bold backdrop-blur-md border px-2 py-1 rounded shadow-lg bg-transparent",
                            <>
                              <img src={logo.src} alt={tournament} className="h-5 w-auto" />
                              {badge && <TournamentNameBadge label={badge} />}
                            </>,
                          );
                        }
                        return control(
                          cn(
                            "text-sm font-bold backdrop-blur-md border px-2 py-1 rounded [font-variant:small-caps] tracking-wider shadow-lg",
                            styleNumber && TOURNAMENT_COLORS[styleNumber]
                              ? TOURNAMENT_COLORS[styleNumber]
                              : "text-purple-300 bg-purple-900/80 border-purple-400/90",
                          ),
                          tournament,
                        );
                      })()}
                      {roundLabel && (
                        <div className="flex items-center gap-1">
                          {roundLabel === "Final" && <span className="text-sm">🏆</span>}
                          <span
                            className={cn(
                              "text-xs font-semibold px-1.5 py-0.5 rounded border backdrop-blur-md shadow-sm",
                              getRoundBadgeColor(roundLabel),
                            )}
                          >
                            {(() => {
                              const { top, name } = splitElimBadgeLabel(roundLabel)
                              return top ? (
                                <span className="flex flex-col items-center leading-tight">
                                  <span>{top}</span>
                                  <span>{name}</span>
                                </span>
                              ) : (
                                name
                              )
                            })()}
                          </span>
                        </div>
                      )}
                      {formatStyle !== undefined && (
                        <div className="mt-0.5" data-testid="watch-format-stack">
                          <FormatBadge style={formatStyle} />
                        </div>
                      )}
                    </div>
                    {year && (
                      <div className="flex flex-col items-center gap-1" data-testid="watch-season-views-stack">
                        <VideoDateBadge
                          date={date}
                          seasonYear={seasonYear}
                          style={formatStyle}
                          topics={videoLibraryMeta?.topics}
                        />
                        {viewsUnderSeason}
                      </div>
                    )}
                  </div>
                )}
                {/* No year badge: month + views still stack before Aff. */}
                {!year && (
                  <div className="flex flex-col items-start gap-1 text-xs text-muted-foreground">
                    {monthLabel && (
                      <span
                        title={formatVideoDate(date, "full")}
                        className={cn(
                          "text-[11px] font-semibold leading-none border px-1.5 py-0.5 rounded shadow-sm",
                          getMonthBadgeColor(date),
                        )}
                      >
                        {monthLabel}
                      </span>
                    )}
                    {viewsUnderSeason}
                  </div>
                )}
                {/* The two teams sit right after the stacked meta: aff blue, neg red,
                    the winner ringed in gold once the decision is revealed.
                    Each team's argument (the 1AC for aff, the 2NR for neg)
                    sits in small type right under its name; after Reveal,
                    so do the judges who voted that side (blue Aff / red Neg).
                    The same groups also list beside the Reveal Decision panel. */}
                {affTeam && (
                  <TeamWithArgument
                    argument={arg1AC}
                    side="aff"
                    judges={decisionRevealed ? judgesBySide.aff : undefined}
                  >
                    <TeamNameLink
                      team={affTeam}
                      ranking={affRanking}
                      onSearch={handleBadgeClick}
                      title={`Affirmative: ${affTeam} — team page`}
                      className={cn(
                        "text-sm font-bold backdrop-blur-md px-2 py-1 rounded",
                        TEAM_SIDE_SURFACE_CLASS.aff,
                        decisionRevealed && winnerAffWin === true
                          ? "border-2 border-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.6)]"
                          : "border border-blue-400/90 shadow-lg",
                      )}
                    >
                      <TeamCodeLabel label={affTeam} ranking={affRanking} side="aff" year={year} bare showRank />
                    </TeamNameLink>
                    {/* Season-ratings win % under the Aff box when Aff is favored. */}
                    {!isEmbed && <WatchPredictedWinPct side="aff" />}
                  </TeamWithArgument>
                )}
                {negTeam && (
                  <TeamWithArgument
                    argument={arg2NR}
                    side="neg"
                    judges={decisionRevealed ? judgesBySide.neg : undefined}
                  >
                    <TeamNameLink
                      team={negTeam}
                      ranking={negRanking}
                      onSearch={handleBadgeClick}
                      title={`Negative: ${negTeam} — team page`}
                      className={cn(
                        "text-sm font-bold backdrop-blur-md px-2 py-1 rounded",
                        TEAM_SIDE_SURFACE_CLASS.neg,
                        decisionRevealed && winnerAffWin === false
                          ? "border-2 border-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.6)]"
                          : "border border-red-400/90 shadow-lg",
                      )}
                    >
                      <TeamCodeLabel label={negTeam} ranking={negRanking} side="neg" year={year} bare showRank />
                    </TeamNameLink>
                    {/* Season-ratings win % under the Neg box when Neg is favored. */}
                    {!isEmbed && <WatchPredictedWinPct side="neg" />}
                  </TeamWithArgument>
                )}
                {/* Registers Details modal + predicted % for under Aff/Neg; no
                    separate team-name chip in the header row. */}
                {!isEmbed && <WatchTeamStats video={video} presentation="bar" />}
              </div>
              )}

              <WatchToolbar
                 backHref="/videos"
                 onBack={handlePopOut}
                 queue={queue}
                 isPipSupported={isPipSupported}
                 isPipActive={isPipActive}
                 isFullscreen={isFullscreen}
                 playlistControl={
                   <AddToPlaylistButton
                     videoId={videoId}
                     videoTitle={title}
                     isInQueue={isInQueue}
                     onAddToQueue={() => addToQueue(videoId, title, videoMeta)}
                     channelName={channel}
                     menuAlign="end"
                     nextVideo={{
                       onSelect: () => goToAdjacentVideo(adjacentVideos.next),
                       disabled: !adjacentVideos.next,
                     }}
                     previousVideo={{
                       onSelect: () => goToAdjacentVideo(adjacentVideos.previous),
                       disabled: !adjacentVideos.previous,
                     }}
                     renderTrigger={(toggle, { inPlaylist, open, menuId }) => (
                       <PlayerIconButton
                         size="md"
                         icon={inPlaylist ? ListChecks : ListPlus}
                         label={addToPlaylistLabel(inPlaylist)}
                         active={inPlaylist || open}
                         className={inPlaylist ? "text-amber-600 dark:text-amber-400 bg-transparent" : undefined}
                         aria-haspopup="menu"
                         aria-expanded={open}
                         aria-controls={open ? menuId : undefined}
                         onClick={toggle}
                       />
                     )}
                   />
                 }
                 isLinkCopied={isLinkCopied}
                 canCopyLink={canCopyLink}
                 copyFormat={copyFormat}
                 youtubeUrl={watchUrl(videoId)}
                 onRevealDecision={isRound ? revealDecision : undefined}
                 isDecisionRevealed={decisionRevealed}
                 extraControls={
                   <>
                     {extraControls}
                     {!isEmbed && <WatchMatchupDetailsButton />}
                     {speeches.length > 0 && (
                       <DebateFlowChartButton
                         videoId={videoId}
                         videoTitle={title}
                         speeches={speeches}
                         round={roundContext}
                       />
                     )}
                   </>
                 }
                 onPlayNext={playNextInQueue}
                 onTogglePip={handleTogglePip}
                 onToggleFullscreen={handleToggleFullscreen}
                 onCopyLink={handleCopyLink}
                 onCopyFormatChange={handleCopyFormatChange}
                 onOpenEmbedCode={() => setEmbedDialogOpen(true)}
                 onOpenMiniWindow={isEmbed ? undefined : handleOpenMiniWindow}
                 onPopOut={handlePopOut}
               />
            </div>
            </WatchMatchupBarProvider>

            {/* The decision sits above the player; format stacks under Top
                Pick and views stack under the season/month column. */}
            {isRound && decisionRevealed && (
              <WatchDecision
                affTeam={affTeam}
                negTeam={negTeam}
                storedAffWin={typeof affWin === "boolean" ? affWin : null}
                storedDecision={judgeDecision}
                decision={roundDecision.decision}
                loading={roundDecision.loading}
                votePanel={<WatchRoundVote videoId={videoId} affTeam={affTeam} negTeam={negTeam} />}
              />
            )}

            {/* Redo videos have no official ballot to reveal; the judging
                panel is the community vote. Lectures never get this. */}
            {isRedo && (
              <div className="flex flex-col gap-1 text-xs" data-testid="watch-decision">
                <span className="font-medium text-foreground">Judging</span>
                <WatchRoundVote videoId={videoId} affTeam={affTeam} negTeam={negTeam} />
              </div>
            )}

            <div
              ref={videoWrapperRef}
              className="relative w-full overflow-hidden rounded-lg bg-black"
              style={
                isPipActive
                  ? { position: "absolute", inset: 0, width: "100%", height: "100%" }
                  : { paddingTop: "56.25%" }
              }
            >
              {iframeSrc && (
                <iframe
                  key={reloadKey}
                  ref={setIframeRef}
                  src={iframeSrc}
                  title={title}
                  onLoad={() => startListening(iframeRef.current)}
                  className="absolute inset-0 w-full h-full"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              )}

              {playerError !== null && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/95 p-4 text-center">
                  <AlertCircle className="w-5 h-5 text-destructive" />
                  <p className="text-xs text-muted-foreground">{describePlayerError(playerError)}</p>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleRetry}
                      className="rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted transition-colors"
                    >
                      Retry
                    </button>
                    <a
                      href={watchUrl(videoId, currentTimeRef.current)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted transition-colors"
                    >
                      Watch on YouTube
                    </a>
                  </div>
                </div>
              )}
            </div>

            {/* Lectures put the shelf category, a single-line publish date,
                views and channel under the player — not the round season
                stack above it. */}
            {!isRound && (
              <div
                data-testid="watch-lecture-meta"
                className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"
              >
                {categoryLabel ? (
                  <span
                    data-testid="watch-lecture-category"
                    className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] uppercase tracking-wide bg-muted text-muted-foreground"
                  >
                    {categoryLabel}
                  </span>
                ) : null}
                {formatVideoDate(date, "full") ? (
                  <span
                    data-testid="watch-lecture-date"
                    className="whitespace-nowrap text-muted-foreground"
                  >
                    {formatVideoDate(date, "full")}
                  </span>
                ) : null}
                <span
                  data-testid="watch-lecture-views"
                  className="inline-flex items-center gap-1 text-muted-foreground"
                >
                  <ViewCount views={viewCount} icon={<Eye className="h-3.5 w-3.5" />} />
                </span>
                {channel.trim() !== "" ? (
                  <span data-testid="watch-lecture-channel" className="text-muted-foreground">
                    {channel}
                  </span>
                ) : null}
              </div>
            )}

            {speeches.length > 0 && (
              <>
                {!hasSidePanel && (
                  <div className="flex flex-wrap items-center justify-end gap-2">{roundPlaybackControls}</div>
                )}
                {/* The same modal labels the joined round MP3 (@debate-ai/timer's
                    RoundRecordingDialog); docked, so the player stays usable. */}
                <SpeechStartsDialog
                  open={startsDialogOpen}
                  onOpenChange={setStartsDialogOpen}
                  modal={false}
                  items={speechStartItems}
                  starts={speechStartSeconds}
                  durationSeconds={duration}
                  currentTime={currentTime}
                  onSeek={seekTo}
                  onChange={handleMarkStart}
                  detection={speechDetection}
                />
              </>
            )}

            {/* A "Your drills" card's rebuttal redo (`?redo=<drillId>`); nothing otherwise. */}
            {!isEmbed && (
              <WatchRebuttalRedo
                videoId={videoId}
                videoTitle={title}
                speeches={speeches}
                round={roundContext}
                roundTranscript={roundTranscript}
              />
            )}

            {/* The speeches, wide under the player: a set height, so every
                tab scrolls inside it instead of stretching the page. */}
            {hasSidePanel && (
              <div className="h-[560px] lg:h-[min(820px,calc(100vh-3rem))] flex flex-col min-h-0">
                <WatchSidePanel
                  sentences={sentences}
                  captionsLoading={transcriptLoading}
                  documents={documents}
                  links={links}
                  currentTime={currentTime}
                  onSeek={seekTo}
                  focusSpeech={focusSpeech}
                  videoId={videoId}
                  videoTitle={title}
                  speeches={speeches}
                  round={roundContext}
                  roundTranscript={roundTranscript}
                  onMarkStart={handleMarkStart}
                  markedKeys={markedKeys}
                  speechDetection={speechDetection}
                  playbackControls={roundPlaybackControls}
                  extraTabs={sideTabs}
                  routeHref={videoRouteHref(video)}
                />
              </div>
            )}

            {!isEmbed && <WatchStackPlaylist current={video} stack={stack} />}

            {/* Rounds still hide the upload title/description under the player
                (the header already names the tournament and teams). Lectures
                show category / date / views / channel in the meta row above
                instead. The title stays as the page's screen-reader heading;
                the description stays on the video record for search and the
                cards. */}
            <h1 className="sr-only">{pageTitle}</h1>

            {/* The discussion, under the video's own metadata and above
                everything else on the page. YouTube puts it here for a reason:
                a viewer has just finished (or scrubbed past) the round, and
                the questions that round raised are what they want to say
                something about. A comment thread higher up would compete with
                the player; below "Related videos" it would compete with the
                next video, and nobody scrolls that far. */}
            {!isEmbed && (
              <div className="border-t border-border pt-5">
                <CommentSection resourceType="video" resourceId={videoId} hideHeading />
              </div>
            )}
          </div>
        </div>

        {/* Above the related videos, and it drives them: a search replaces
            the list under the player with the library's matches, without
            leaving the page, so the video above keeps playing while the
            reader picks — and queues — what comes next. Clearing it brings
            the related videos back. Hidden in embed mode. */}
        {!isEmbed && (
          <>
            <WatchSearchBox
              onSearch={setRelatedQuery}
              onClear={() => setRelatedQuery("")}
              activeQuery={relatedQuery}
              className="max-w-2xl"
            />

            {(relatedQuery || related.length > 0 || relatedFeed.isLoading || relatedFeed.categories.length > 0) && (
              <section className="space-y-3">
                {relatedQuery ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                      {`Results for “${relatedQuery}”`}
                    </h2>
                    {searchFeed.isLoading && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" aria-label="Searching" />
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <RelatedVideoCategoryTabs
                      categories={relatedFeed.categories}
                      active={relatedFeed.category}
                      onChange={(next) => {
                        if (next === relatedFeed.category) return
                        relatedFeed.setCategory(next)
                      }}
                    />
                    {relatedFeed.isLoading && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" aria-label="Loading related videos" />
                    )}
                  </div>
                )}
                {/* Rows rather than the card grid: a related list is a handful of
                    videos to pick the next one from, and rows put their dates and
                    view counts in one sortable column each — the grid's cards
                    spread the same fields across a wall of thumbnails. Opening
                    sorted newest-first, since nothing ranks this list otherwise;
                    the Date header flips it, and the other columns re-sort it.
                    The queue rides alongside: this is the page where videos get
                    lined up, and the floating player that normally shows "Up
                    next" is stood down while it is open. Scrolling the list
                    asks `/api/videos/related` for the next page so the set
                    keeps growing past the first twelve. */}
                <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start">
                  {listedVideos.length > 0 ? (
                    <div className="space-y-3">
                      <VideoListRows
                        videos={listedVideos}
                        videoContainerRef={viewState.videoContainerRef}
                        onHideVideo={viewActions.hideVideo}
                        onUnhideVideo={viewActions.unhideVideo}
                        hiddenVideos={viewState.hiddenVideos}
                        grouped={false}
                        defaultSort={{ column: "date", direction: "desc" }}
                        onSearch={setRelatedQuery}
                      />
                      {!relatedQuery && (
                        <div
                          ref={relatedLoadMoreRef}
                          data-related-load-more=""
                          className="flex h-10 items-center justify-center text-xs text-muted-foreground"
                          aria-hidden={relatedFeed.isLoadingMore ? undefined : true}
                        >
                          {relatedFeed.isLoadingMore ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-label="Loading more related videos" />
                          ) : null}
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="rounded-md border border-dashed border-border px-4 py-6 text-sm text-muted-foreground">
                      {relatedQuery
                        ? searchFeed.isLoading
                          ? "Searching…"
                          : searchFeed.errorMessage || `No videos match “${relatedQuery}”.`
                        : relatedFeed.isLoading
                          ? "Loading related videos…"
                          : "No related videos in this category."}
                    </p>
                  )}
                  <WatchQueuePanel className="lg:sticky lg:top-6" />
                </div>
              </section>
            )}
          </>
        )}
      </div>
  )

  return (
    <>
      <GetEmbedCodeDialog
        open={embedDialogOpen}
        onOpenChange={setEmbedDialogOpen}
        embedSrc={embedSrc}
        title={pageTitle}
      />
      {isEmbed ? (
        page
      ) : (
        <LecturesSidebarShell
          dockSlot={dockSlot}
          accountSlot={accountSlot}
          railAccountSlot={railAccountSlot}
          counts={quickLinkCounts}
        >
          {page}
        </LecturesSidebarShell>
      )}
    </>
  )
}
