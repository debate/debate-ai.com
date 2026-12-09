/**
 * @fileoverview Persistent video player with drag, resize, and playback state management.
 *
 * Opens docked in the app sidebar by default (lower left of the column, width
 * following the sidebar). A pop-out control — and dragging the title-bar
 * handle — lifts it into free-draggable mode over the page.
 */

"use client"

import React, { useEffect, useMemo, useRef, useState, useCallback, type ReactNode } from "react" // useState kept for PersistentVideoPlayer mounted state
import { createPortal } from "react-dom"
import { useRouter } from "next/navigation"
import { AlertCircle, GripVertical, PictureInPicture2, X } from "lucide-react"
import { useVideoPlayerStore, videoPlayerIframeRef, sendYouTubeCommand, watchPageHref } from "../../../state/videoPlayerStore"
import { savePlayerState, loadPlayerState, clearSavedPlayerState } from "../../../state/videoPlayerPersistence"
import { recordWatchProgress } from "../../../state/videoWatchHistory"
import { mayAutoplayInThisTab, useOneTabPlayback } from "../../../state/oneTabPlayback"
import { useDragResize } from "./useDragResize"
import { useDocumentPictureInPicture } from "./useDocumentPictureInPicture"
import { PlayerTitleBar } from "./PlayerTitleBar"
import { PlayerControls } from "./PlayerControls"
import { PlayerQueue } from "./PlayerQueue"
import { PlayerResizeHandles } from "./PlayerResizeHandles"
import { PlayerSubtitles } from "./PlayerSubtitles"
import {
  findPlayerSidebarDock,
  isPlayerSidebarDockAvailable,
  readPlayerDocked,
  writePlayerDocked,
} from "./player-sidebar-dock"
import { useTranscript } from "../transcript/useTranscript"
import { groupIntoSentences } from "../transcript/transcriptUtils"
import { buildEmbedUrl, describePlayerError, startListening, watchUrl, embedOrigin, isPlayerMessage, pipEmbedUrl } from "./youtubeEmbed"

interface VideoPlayerProps {
  /**
   * App-specific buttons for the control strip — e.g. the slow-the-spread
   * speed toggle. Kept out of the player itself so the widget stays generic;
   * see `SlowSpreadButton`.
   */
  extraControls?: ReactNode
}

function VideoPlayerUI({ extraControls }: VideoPlayerProps) {
  const {
    activeVideoId,
    activeVideoTitle,
    activeVideoMeta,
    isMinimized,
    isPlaying,
    autoplay,
    playbackRate,
    queue,
    startTime,
    theaterVideoId,
    popoutNext,
    watchPage,
    setActiveVideo,
    setPopoutNext,
    clearActiveVideo,
    setMinimized,
    setIsPlaying,
    setAutoplay,
    playNextInQueue,
    restoreVideo,
    setGetCurrentTimeRef,
  } = useVideoPlayerStore()

  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const videoWrapperRef = useRef<HTMLDivElement | null>(null)
  // Track whether the current video load still needs the playback rate applied
  const pendingPlaybackRate = useRef(false)

  const { isSupported: isPipSupported, isActive: isPipActive, pipWindow, toggle: togglePip, exit: exitPip } = useDocumentPictureInPicture(videoWrapperRef)

  const [showSubtitles, setShowSubtitles] = useState(false)
  const [subtitleTime, setSubtitleTime] = useState(0)
  // Error code reported by the YouTube IFrame API for the current load, if any
  const [playerError, setPlayerError] = useState<number | null>(null)
  // Bumped to force a fresh iframe when the user retries after an error
  const [reloadKey, setReloadKey] = useState(0)
  // Position to resume from after a reload the app causes itself (popping the
  // iframe in/out of the PiP window re-creates it, restarting playback at 0)
  const [resumeSeconds, setResumeSeconds] = useState<number | null>(null)
  // The origin of the main page, captured before entering PiP so the embed
  // can still identify itself after the iframe reloads in the PiP window.
  const [pipOrigin, setPipOrigin] = useState<string | null>(null)

  // Time tracking refs for persisting playback position
  const playStartedAtRef = useRef<number | null>(null) // Date.now() when video last started playing
  const timeOffsetRef = useRef<number>(0) // accumulated seconds before last play event
  // The video's length, as the embed reports it. Nothing in the library
  // stores a duration, and the watch history needs one to turn a position
  // into the percentage the grid shows.
  const durationRef = useRef<number>(0)

  const { position, isDragging, isResizing, playerWidth, startDrag, startResize, resetPlacement } =
    useDragResize(containerRef)

  // Sidebar dock: preferred by default; the live mount is watched so a
  // collapsed / mobile-hidden column falls back to floating without losing
  // the reader's preference.
  const [preferDocked, setPreferDocked] = useState(true)
  const [dockHost, setDockHost] = useState<HTMLElement | null>(null)
  useEffect(() => {
    setPreferDocked(readPlayerDocked())
  }, [])
  useEffect(() => {
    const sync = () => {
      const dock = findPlayerSidebarDock()
      setDockHost(isPlayerSidebarDockAvailable(dock) ? dock : null)
    }
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-collapsed", "class", "style", "hidden"],
    })
    window.addEventListener("resize", sync)
    return () => {
      observer.disconnect()
      window.removeEventListener("resize", sync)
    }
  }, [])
  const isEmbedded = preferDocked && dockHost !== null
  const canDock = dockHost !== null

  const undock = useCallback(() => {
    setPreferDocked(false)
    writePlayerDocked(false)
  }, [])

  const dock = useCallback(() => {
    setPreferDocked(true)
    writePlayerDocked(true)
    resetPlacement()
  }, [resetPlacement])

  const handleToggleDock = useCallback(() => {
    if (isEmbedded) undock()
    else dock()
  }, [isEmbedded, undock, dock])

  /** Dragging the title bar while docked pops out into free-draggable mode. */
  const handleTitleDragStart = useCallback(
    (clientX: number, clientY: number) => {
      if (isEmbedded) undock()
      startDrag(clientX, clientY)
    },
    [isEmbedded, undock, startDrag],
  )

  // Every video that plays is checked for a transcript, whether or not the
  // subtitles panel is open: that check is what decides whether the captions
  // control is offered at all. A video without usable captions simply doesn't
  // get the control — no error is surfaced for it.
  const { snippets: cues } = useTranscript(activeVideoId ?? "", Boolean(activeVideoId))

  // Cues are cut for on-screen display and break mid-clause; read as prose
  // instead by regrouping them into sentences.
  const sentences = useMemo(() => (cues ? groupIntoSentences(cues) : []), [cues])

  const setIframeRef = useCallback((el: HTMLIFrameElement | null) => {
    iframeRef.current = el
    videoPlayerIframeRef.current = el
  }, [])

  /** Return the current estimated playback time in seconds */
  const getCurrentTime = useCallback((): number => {
    if (playStartedAtRef.current !== null) {
      return timeOffsetRef.current + (Date.now() - playStartedAtRef.current) / 1000
    }
    return timeOffsetRef.current
  }, [])

  /** Persist current player state to localStorage */
  const persistState = useCallback(() => {
    const store = useVideoPlayerStore.getState()
    if (!store.activeVideoId) return
    savePlayerState({
      videoId: store.activeVideoId,
      title: store.activeVideoTitle ?? "",
      meta: store.activeVideoMeta,
      isMinimized: store.isMinimized,
      playbackRate: store.playbackRate,
      queue: store.queue,
      savedTime: getCurrentTime(),
    })
    // The same moment, in the account-synced history: the snapshot above is a
    // 24-hour resume cursor for this browser, this is the durable record of
    // having watched the video. `recordWatchProgress` throttles itself.
    recordWatchProgress({
      videoId: store.activeVideoId,
      positionSeconds: getCurrentTime(),
      durationSeconds: durationRef.current,
      title: store.activeVideoTitle ?? "",
      flush: true,
    })
  }, [getCurrentTime])

  // Register getCurrentTime function with the store so it can be used when switching videos
  useEffect(() => {
    setGetCurrentTimeRef(getCurrentTime)
    return () => setGetCurrentTimeRef(null)
  }, [getCurrentTime, setGetCurrentTimeRef])

  // Only one browser tab plays at a time: claim playback while this tab's
  // embed (the floating player, or a watch page's, which report through the
  // same store) is playing, and pause it when another tab starts.
  useOneTabPlayback(isPlaying, () => {
    sendYouTubeCommand("pauseVideo")
    setIsPlaying(false)
  })

  // On mount, restore player state from localStorage if no video is currently playing
  useEffect(() => {
    const store = useVideoPlayerStore.getState()
    if (!store.activeVideoId) {
      const saved = loadPlayerState()
      if (saved) {
        // Reset time tracking for the restored video
        timeOffsetRef.current = saved.savedTime
        playStartedAtRef.current = null
        restoreVideo(saved.videoId, saved.title, saved.meta, {
          isMinimized: saved.isMinimized,
          playbackRate: saved.playbackRate,
          queue: saved.queue,
          savedTime: saved.savedTime,
          // A tab opened while another one plays restores the video paused.
          autoplay: mayAutoplayInThisTab(),
        })
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []) // intentionally runs once on mount only

  // Reset time tracking when a new video is opened (not via restore)
  const prevVideoIdRef = useRef<string | null>(null)
  useEffect(() => {
    if (activeVideoId && activeVideoId !== prevVideoIdRef.current) {
      // If a new video was user-selected (startTime is 0), reset tracking
      if (prevVideoIdRef.current !== null || startTime === 0) {
        // Only reset if this isn't a fresh restore (startTime > 0 means restore)
        if (startTime === 0) {
          timeOffsetRef.current = 0
          playStartedAtRef.current = null
        }
      }
      prevVideoIdRef.current = activeVideoId
    }
  }, [activeVideoId, startTime])

  // A new video starts from a clean slate: no stale error, no resume offset,
  // and no length carried over from the video before it.
  useEffect(() => {
    setPlayerError(null)
    setResumeSeconds(null)
    durationRef.current = 0
  }, [activeVideoId])

  // A fresh embed always starts at 1x, so re-apply the chosen rate on first play
  useEffect(() => {
    if (activeVideoId) {
      pendingPlaybackRate.current = playbackRate !== 1
    }
  }, [activeVideoId, playbackRate])

  // Listen for YouTube IFrame API state change events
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
            // Playing or buffering — start tracking time
            if (playStartedAtRef.current === null) {
              playStartedAtRef.current = Date.now()
            }
            setIsPlaying(true)
            // Apply the chosen rate on the first playing event after a load
            if (pendingPlaybackRate.current) {
              pendingPlaybackRate.current = false
              sendYouTubeCommand("setPlaybackRate", [playbackRate])
            }
          } else if (data.info === 2 || data.info === 0) {
            // Paused or ended — accumulate elapsed time
            if (playStartedAtRef.current !== null) {
              timeOffsetRef.current += (Date.now() - playStartedAtRef.current) / 1000
              playStartedAtRef.current = null
            }
            setIsPlaying(false)
            // "Ended" is the only signal that says a video was watched *through*:
            // a user who skips the last minute of an hour-long round has still
            // finished it, and a position can never prove that on its own.
            if (data.info === 0) {
              const store = useVideoPlayerStore.getState()
              if (store.activeVideoId) {
                recordWatchProgress({
                  videoId: store.activeVideoId,
                  positionSeconds: durationRef.current || getCurrentTime(),
                  durationSeconds: durationRef.current,
                  title: store.activeVideoTitle ?? "",
                  completed: true,
                })
              }
              // When autoplay is on, queue up the next video in line
              if (store.autoplay && store.queue.length > 0) {
                playNextInQueue()
              }
            }
            persistState()
          }
        }
        // Older embeds report failures through infoDelivery rather than onError
        if (data.event === "infoDelivery" && data.info?.errorCode != null) {
          const code = Number(data.info.errorCode)
          if (!Number.isNaN(code)) setPlayerError(code)
        }
        // YouTube infoDelivery includes currentTime when available — use it for accuracy
        if (data.event === "infoDelivery" && data.info?.duration != null) {
          const duration = Number(data.info.duration)
          if (Number.isFinite(duration) && duration > 0) durationRef.current = duration
        }
        if (data.event === "infoDelivery" && data.info?.currentTime != null) {
          const yt = data.info.currentTime as number
          // Sync our tracking with YouTube's reported time
          timeOffsetRef.current = yt
          if (playStartedAtRef.current !== null) {
            playStartedAtRef.current = Date.now()
          }
          if (showSubtitles) setSubtitleTime(yt)
          // Throttled inside the store to one write every twenty seconds per
          // video, so this can safely ride the embed's own reporting rate.
          const store = useVideoPlayerStore.getState()
          if (store.activeVideoId) {
            recordWatchProgress({
              videoId: store.activeVideoId,
              positionSeconds: yt,
              durationSeconds: durationRef.current,
              title: store.activeVideoTitle ?? "",
            })
          }
        }
      } catch {
        // ignore non-JSON messages
      }
    }
    // Inside PiP the wrapper page posts to the PiP window, not this one
    const targets = pipWindow ? [window, pipWindow] : [window]
    targets.forEach((target) => target.addEventListener("message", handleMessage))
    return () => targets.forEach((target) => target.removeEventListener("message", handleMessage))
  }, [setIsPlaying, persistState, showSubtitles, playbackRate, getCurrentTime, pipWindow])

  // Re-send the "listening" handshake for a few seconds after every embed load.
  // `onLoad` alone is not enough: React's delegated events stop reaching the
  // iframe once it is moved into the PiP window, and YouTube ignores commands
  // until the handshake lands, so retry until the embed is ready.
  useEffect(() => {
    if (!activeVideoId) return
    let attempts = 0
    startListening(iframeRef.current)
    const interval = setInterval(() => {
      startListening(iframeRef.current)
      if (++attempts >= 12) clearInterval(interval)
    }, 400)
    return () => clearInterval(interval)
  }, [activeVideoId, reloadKey, resumeSeconds, isPipActive])

  // Periodically save state while playing (every 10 seconds)
  useEffect(() => {
    if (!isPlaying || !activeVideoId) return
    const interval = setInterval(persistState, 10_000)
    return () => clearInterval(interval)
  }, [isPlaying, activeVideoId, persistState])

  // Save state when the page is closed or hidden (mobile background)
  useEffect(() => {
    const handleBeforeUnload = () => persistState()
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") persistState()
    }
    window.addEventListener("beforeunload", handleBeforeUnload)
    document.addEventListener("visibilitychange", handleVisibilityChange)
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload)
      document.removeEventListener("visibilitychange", handleVisibilityChange)
    }
  }, [persistState])

  const handlePlayPause = useCallback(() => {
    sendYouTubeCommand(isPlaying ? "pauseVideo" : "playVideo")
    setIsPlaying(!isPlaying)
  }, [isPlaying, setIsPlaying])

  const handleToggleAutoplay = useCallback(() => {
    setAutoplay(!autoplay)
  }, [autoplay, setAutoplay])

  /**
   * Moving the iframe into (or out of) the PiP window re-creates it, so capture
   * where playback is first and hand it back to the fresh embed as `start`.
   * Also capture the page origin before entering PiP so the reloaded embed can
   * still identify itself to YouTube.
   */
  const handleTogglePip = useCallback(() => {
    setResumeSeconds(getCurrentTime())
    // The embed reloads either way; keep it playing if it was.
    if (isPlaying) setAutoplay(true)
    // Capture origin before the iframe moves to the PiP window (where origin becomes null)
    if (!isPipActive) {
      const origin = embedOrigin()
      if (origin) setPipOrigin(origin)
    }
    void togglePip()
  }, [getCurrentTime, togglePip, isPipActive, isPlaying, setAutoplay])

  /** Re-create the embed after an error, resuming from the tracked position. */
  const handleRetry = useCallback(() => {
    setPlayerError(null)
    setResumeSeconds(getCurrentTime())
    setReloadKey((key) => key + 1)
  }, [getCurrentTime])

  /** Register for player events; without the handshake YouTube posts nothing. */
  const handleIframeLoad = useCallback(() => {
    startListening(iframeRef.current)
  }, [])

  const handleClose = useCallback(() => {
    // User explicitly closed — clear saved state so it doesn't auto-restore
    exitPip()
    setPipOrigin(null)
    clearSavedPlayerState()
    clearActiveVideo()
  }, [clearActiveVideo, exitPip])

  const router = useRouter()

  /**
   * Back to the video's watch page, in-app. The position is saved first: the
   * watch page resumes from the video's saved timestamp, so the reader picks
   * up where the floating player was. Modified clicks (new tab, etc.) are
   * left to the browser.
   */
  const handleOpenWatchPage = useCallback(
    (event: React.MouseEvent<HTMLAnchorElement>) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      persistState()
      exitPip()
      router.push(event.currentTarget.getAttribute("href") ?? "/videos")
    },
    [persistState, exitPip, router],
  )

  const handleToggleSubtitles = useCallback(() => {
    setShowSubtitles((prev) => {
      const next = !prev
      if (next && isMinimized) setMinimized(false)
      return next
    })
  }, [isMinimized, setMinimized])

  const handleSubtitleSeek = useCallback((seconds: number) => {
    sendYouTubeCommand("seekTo", [seconds, true])
    sendYouTubeCommand("playVideo")
  }, [])

  // A video lined up from a watch page starts as soon as that page lets go of
  // playback. This runs on a committed render rather than inside
  // `setTheaterVideoId`: a move between two watch pages releases and
  // re-claims playback in one effect flush, and the lined-up video should
  // keep waiting through that rather than flash into the corner.
  useEffect(() => {
    if (theaterVideoId || !popoutNext) return
    setActiveVideo(popoutNext.videoId, popoutNext.title, popoutNext.meta)
  }, [theaterVideoId, popoutNext, setActiveVideo])

  // While a watch page plays, a lined-up video shows as a small card in the
  // popout's corner, so the reader can see what will pick up — and cancel it.
  // Always on `document.body` — never in the sidebar dock.
  if (theaterVideoId && popoutNext) {
    return createPortal(
      <div
        className="fixed bottom-20 right-4 md:bottom-6 z-[9999] w-72 shadow-2xl rounded-xl overflow-hidden border border-border bg-background"
        style={{ maxWidth: "calc(100vw - 2rem)" }}
        role="status"
        aria-label="Up next in popout player"
      >
        <div className="flex items-start gap-2 px-3 py-2 bg-muted/80 backdrop-blur-sm">
          <PictureInPicture2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Up next in popout</p>
            <p className="truncate text-sm font-medium" title={popoutNext.title}>{popoutNext.title}</p>
            <p className="text-xs text-muted-foreground">Plays when you leave this page</p>
          </div>
          <button
            type="button"
            onClick={() => setPopoutNext(null)}
            className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-foreground transition-colors"
            aria-label="Cancel popout video"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>,
      document.body,
    )
  }

  // The full-page watch player owns the embed while it is mounted, so the
  // floating widget renders nothing rather than mounting a second one that
  // would compete for playback and for picture-in-picture. Its hooks stay
  // mounted above this line: the YouTube `infoDelivery` messages the watch
  // page's embed posts are window-wide, so play state and the tracked
  // position keep flowing into the store and into `localStorage` while the
  // user is on that page.
  if (!activeVideoId || theaterVideoId) return null

  const startSeconds = resumeSeconds ?? startTime
  // In PiP the embed sits in an about:blank document that sends no referrer,
  // so YouTube answers error 153; the same-origin wrapper page supplies one.
  // From the extension both load the hosted site's `/youtube-player` route.
  const iframeSrc = isPipActive
    ? pipEmbedUrl(activeVideoId, { autoplay, startSeconds, origin: pipOrigin ?? undefined })
    : buildEmbedUrl(activeVideoId, { autoplay, controls: true, startSeconds })

  const positionStyle: React.CSSProperties =
    !isEmbedded && position ? { left: position.x, top: position.y, bottom: "auto", right: "auto" } : {}

  const widthStyle: React.CSSProperties =
    !isEmbedded && playerWidth && !isMinimized ? { width: playerWidth } : {}

  const shellClass = isEmbedded
    ? `w-full overflow-hidden border-t border-border bg-background transition-[height] duration-300 ${isMinimized ? "h-10" : ""}`
    : `fixed bottom-20 right-4 md:bottom-6 z-[9999] shadow-2xl rounded-xl overflow-hidden border border-border bg-background transition-[width,height] duration-300 ${isMinimized ? "w-64 h-10" : playerWidth ? "" : "w-[360px] sm:w-[400px]"}`

  const player = (
    <div
      ref={containerRef}
      className={shellClass}
      style={isEmbedded ? undefined : { maxWidth: "calc(100vw - 2rem)", ...positionStyle, ...widthStyle }}
      data-player-docked={isEmbedded || undefined}
    >
      {/* Title bar — drag handle (dragging while docked also pops out). */}
      <div
        className={`flex items-center justify-between px-3 py-2 bg-muted/80 backdrop-blur-sm gap-2 select-none touch-none ${isDragging ? "cursor-grabbing" : "cursor-grab"}`}
        onMouseDown={(e) => {
          if ((e.target as HTMLElement).closest("button,a")) return
          e.preventDefault()
          handleTitleDragStart(e.clientX, e.clientY)
        }}
        onTouchStart={(e) => {
          if ((e.target as HTMLElement).closest("button,a")) return
          handleTitleDragStart(e.touches[0].clientX, e.touches[0].clientY)
        }}
      >
        <GripVertical
          className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70"
          aria-hidden="true"
        />
        <PlayerTitleBar activeVideoMeta={activeVideoMeta} activeVideoTitle={activeVideoTitle} />
        <PlayerControls
          isPlaying={isPlaying}
          isMinimized={isMinimized}
          queue={queue}
          isPipSupported={isPipSupported}
          isPipActive={isPipActive}
          isSubtitlesOpen={showSubtitles}
          showSubtitles={sentences.length > 0}
          isDocked={isEmbedded}
          canDock={canDock}
          extraControls={extraControls}
          watchHref={watchPageHref(activeVideoId, watchPage)}
          onOpenWatchPage={handleOpenWatchPage}
          autoplay={autoplay}
          onPlayPause={handlePlayPause}
          onToggleAutoplay={handleToggleAutoplay}
          onPlayNext={playNextInQueue}
          onToggleMinimize={() => setMinimized(!isMinimized)}
          onTogglePip={handleTogglePip}
          onToggleSubtitles={handleToggleSubtitles}
          onToggleDock={handleToggleDock}
          onClose={handleClose}
        />
      </div>

      {/* Subtitles panel — shown above the video, enlarging the widget, synced to playback. */}
      {showSubtitles && !isMinimized && (
        <PlayerSubtitles sentences={sentences} currentTime={subtitleTime} onSeek={handleSubtitleSeek} />
      )}

      {/* iframe — hidden via CSS when minimized so playback is never interrupted. */}
      {/* While popped out, this node lives inside the PiP window, so it's always shown there regardless of isMinimized. */}
      <div
        ref={videoWrapperRef}
        className="relative w-full"
        style={
          isPipActive
            ? { position: "absolute", inset: 0, width: "100%", height: "100%" }
            : { paddingTop: "56.25%", display: isMinimized ? "none" : "block" }
        }
      >
        <iframe
          key={reloadKey}
          ref={setIframeRef}
          src={iframeSrc}
          title={activeVideoTitle ?? "Video"}
          onLoad={handleIframeLoad}
          className="absolute inset-0 w-full h-full"
          referrerPolicy="strict-origin-when-cross-origin"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />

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
                href={watchUrl(activeVideoId, getCurrentTime())}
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

      {!isMinimized && !isPipActive && <PlayerQueue queue={queue} />}
      {!isMinimized && !isEmbedded && <PlayerResizeHandles isResizing={isResizing} startResize={startResize} />}
    </div>
  )

  // Docked: portal into the sidebar mount so width tracks the column.
  // Floating: portal to body so stacking/overflow of the page never clips it.
  return createPortal(player, isEmbedded && dockHost ? dockHost : document.body)
}

/**
 * Client-only mount for the persistent player. Portals into the sidebar dock
 * or `document.body` from inside {@link VideoPlayerUI}.
 */
export function PersistentVideoPlayer({ extraControls }: VideoPlayerProps = {}) {
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  if (!mounted) return null

  return <VideoPlayerUI extraControls={extraControls} />
}
