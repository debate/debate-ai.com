/**
 * @fileoverview Live group watch page: one YouTube player for the session,
 * host-driven playback, and a discussion thread beside it.
 *
 * @module panels/GroupWatchSession
 */

"use client"

import { useEffect, useRef, useState } from "react"
import { Button } from "@debate-ai/round/src/ui/primitives/button"
import { Input } from "@debate-ai/round/src/ui/primitives/input"
import {
  GROUP_LESSONS_PAGE_HREF,
  GROUP_WATCH_POLL_MS,
  expectedPlaybackPosition,
  shouldSeekToHost,
  type GroupWatchMember,
  type GroupWatchMessage,
  type GroupWatchSessionView,
} from "../lib/group-watch"
import {
  canRetryGroupWatch,
  endGroupWatchSession,
  getGroupWatchSession,
  joinGroupWatchSession,
  listGroupWatchMessages,
  postGroupWatchMessage,
  publishGroupWatchPlayback,
  startGroupWatchSession,
} from "../lib/group-watch-client"
import {
  YOUTUBE_PAUSED,
  YOUTUBE_PLAYING,
  groupWatchEmbedUrl,
  isYoutubePlayerMessage,
  listenToYoutubePlayer,
  parseYoutubeInfoMessage,
  pauseYoutube,
  playYoutube,
  seekYoutube,
} from "../lib/youtube-watch-sync"

export function GroupWatchSessionPage({ sessionId, joinCode }: { sessionId: string; joinCode?: string }) {
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const hostTimeRef = useRef(0)
  const hostPlayingRef = useRef(false)
  const [session, setSession] = useState<GroupWatchSessionView | null>(null)
  const [members, setMembers] = useState<GroupWatchMember[]>([])
  const [messages, setMessages] = useState<GroupWatchMessage[]>([])
  const [draft, setDraft] = useState("")
  const [error, setError] = useState<string | null>(null)
  /** Why opening the session failed; the next successful load clears it. */
  const [loadError, setLoadError] = useState<{ message: string; canRetry: boolean } | null>(null)
  const [opening, setOpening] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const [origin, setOrigin] = useState<string | null>(null)

  useEffect(() => {
    setOrigin(window.location.origin)
  }, [])

  useEffect(() => {
    let cancelled = false
    const boot = async () => {
      setOpening(true)
      try {
        await joinGroupWatchSession(sessionId, joinCode)
        const payload = await getGroupWatchSession(sessionId, joinCode)
        if (cancelled) return
        setSession(payload.session)
        setMembers(payload.members)
        const chat = await listGroupWatchMessages(sessionId, joinCode)
        if (cancelled) return
        setMessages(chat.messages)
        setLoadError(null)
      } catch (err) {
        if (cancelled) return
        setLoadError({
          message: err instanceof Error ? err.message : "Could not open this session.",
          canRetry: canRetryGroupWatch(err),
        })
      } finally {
        if (!cancelled) setOpening(false)
      }
    }
    void boot()
    return () => {
      cancelled = true
    }
  }, [sessionId, joinCode, attempt])

  useEffect(() => {
    if (!session || session.status === "ended") return
    const tick = async () => {
      try {
        const payload = await getGroupWatchSession(sessionId, joinCode)
        setSession(payload.session)
        setMembers(payload.members)
        const chat = await listGroupWatchMessages(sessionId, joinCode)
        setMessages(chat.messages)
        setLoadError(null)
      } catch {
        // Keep the last snapshot; the next poll retries.
      }
    }
    const id = window.setInterval(() => void tick(), GROUP_WATCH_POLL_MS)
    return () => window.clearInterval(id)
  }, [session?.id, session?.status, sessionId, joinCode])

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      // Only the session's own player may report time / state.
      if (!isYoutubePlayerMessage(event, iframeRef.current)) return
      const info = parseYoutubeInfoMessage(event.data)
      if (!info) return
      if (typeof info.currentTime === "number") hostTimeRef.current = info.currentTime
      if (info.playerState === YOUTUBE_PLAYING) hostPlayingRef.current = true
      if (info.playerState === YOUTUBE_PAUSED) hostPlayingRef.current = false
    }
    window.addEventListener("message", onMessage)
    return () => window.removeEventListener("message", onMessage)
  }, [])

  useEffect(() => {
    const iframe = iframeRef.current
    if (!iframe || !session) return
    listenToYoutubePlayer(iframe)
    if (session.isHost) {
      // The playback route answers 409 unless the session is live, so an
      // ended session must stop publishing instead of retrying every second.
      if (session.status !== "live") return
      const publish = () => {
        void publishGroupWatchPlayback(session.id, {
          playing: hostPlayingRef.current,
          positionSeconds: hostTimeRef.current,
        }).catch(() => {})
      }
      const id = window.setInterval(publish, GROUP_WATCH_POLL_MS)
      return () => window.clearInterval(id)
    }
    const follow = () => {
      const frame = iframeRef.current
      if (!frame) return
      const expected = expectedPlaybackPosition(session, Date.now())
      if (shouldSeekToHost(hostTimeRef.current, expected)) seekYoutube(frame, expected)
      if (session.playing) playYoutube(frame)
      else pauseYoutube(frame)
    }
    follow()
    const id = window.setInterval(follow, GROUP_WATCH_POLL_MS)
    return () => window.clearInterval(id)
  }, [session])

  /**
   * Runs a host control (start, play, pause, end) and shows its failure
   * instead of leaving an unhandled rejection: a failed start used to leave
   * the host on the "planned" card with no explanation.
   */
  const runHostAction = (action: () => Promise<{ session: GroupWatchSessionView } | void>, fallback: string) => {
    void action()
      .then((payload) => {
        if (payload) setSession(payload.session)
        setError(null)
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : fallback))
  }

  const send = async () => {
    if (!draft.trim()) return
    try {
      const { message } = await postGroupWatchMessage(sessionId, draft, joinCode)
      setMessages((prev) => [...prev, message])
      setDraft("")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send that message.")
    }
  }

  const loadNotice = loadError ? (
    <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
      <p className="text-destructive">{loadError.message}</p>
      {loadError.canRetry ? (
        <Button type="button" size="sm" variant="outline" disabled={opening} onClick={() => setAttempt((n) => n + 1)}>
          {opening ? "Trying…" : "Try again"}
        </Button>
      ) : null}
    </div>
  ) : null

  if (loadNotice && !session) {
    return (
      <div className="mx-auto max-w-3xl space-y-3 p-6">
        {loadNotice}
        <a className="text-sm underline" href={GROUP_LESSONS_PAGE_HREF}>
          Back to Group Lessons
        </a>
      </div>
    )
  }

  if (!session) {
    return <div className="p-6 text-sm text-muted-foreground">Opening the group lesson…</div>
  }

  const host = session.isHost
  const iframeSrc = origin ? groupWatchEmbedUrl(session.videoId, { controls: host, origin }) : undefined

  return (
    <div className="mx-auto grid max-w-6xl gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold">{session.title}</h1>
            <p className="text-sm text-muted-foreground">
              {session.videoTitle} · {session.videoKind} · {session.status}
            </p>
          </div>
          <a className="text-sm underline" href={GROUP_LESSONS_PAGE_HREF}>
            Group Lessons
          </a>
        </div>
        {session.status === "scheduled" ? (
          <div className="rounded-lg border border-border p-4 text-sm">
            This session is planned
            {session.scheduledDate ? ` for ${session.scheduledDate}` : ""}
            {session.scheduledTime ? ` at ${session.scheduledTime}` : ""}.
            {host ? (
              <div className="mt-3">
                <Button
                  type="button"
                  onClick={() =>
                    runHostAction(() => startGroupWatchSession(session.id), "Could not start this session.")
                  }
                >
                  Start watching together
                </Button>
              </div>
            ) : (
              <p className="mt-2 text-muted-foreground">The host will start playback when the team is ready.</p>
            )}
          </div>
        ) : null}
        {session.status !== "scheduled" ? (
          <div className="aspect-video overflow-hidden rounded-lg border border-border bg-black">
            {iframeSrc ? (
              <iframe
                ref={iframeRef}
                title={session.videoTitle}
                src={iframeSrc}
                className="h-full w-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                onLoad={() => {
                  if (iframeRef.current) listenToYoutubePlayer(iframeRef.current)
                }}
              />
            ) : null}
          </div>
        ) : null}
        {host && session.status === "live" ? (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              onClick={() => {
                if (iframeRef.current) playYoutube(iframeRef.current)
                hostPlayingRef.current = true
                runHostAction(
                  () =>
                    publishGroupWatchPlayback(session.id, { playing: true, positionSeconds: hostTimeRef.current }).then(
                      () => undefined,
                    ),
                  "Could not play for the team.",
                )
              }}
            >
              Play for the team
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (iframeRef.current) pauseYoutube(iframeRef.current)
                hostPlayingRef.current = false
                runHostAction(
                  () =>
                    publishGroupWatchPlayback(session.id, { playing: false, positionSeconds: hostTimeRef.current }).then(
                      () => undefined,
                    ),
                  "Could not pause for the team.",
                )
              }}
            >
              Pause for the team
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => runHostAction(() => endGroupWatchSession(session.id), "Could not end this session.")}
            >
              End session
            </Button>
          </div>
        ) : null}
        {!host && session.status === "live" ? (
          <p className="text-sm text-muted-foreground">Playback follows the host so the team stays together.</p>
        ) : null}
        {session.joinCode ? (
          <p className="text-xs text-muted-foreground">
            Session id {session.id} · join code {session.joinCode}
          </p>
        ) : null}
        {loadNotice}
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
      </div>
      <aside className="flex min-h-80 flex-col rounded-lg border border-border">
        <div className="border-b border-border px-3 py-2 text-sm font-medium">Discussion</div>
        <div className="px-3 py-2 text-xs text-muted-foreground">
          Watching: {members.map((member) => member.displayName).join(", ") || "just you"}
        </div>
        <div className="flex-1 space-y-2 overflow-auto px-3 py-2">
          {messages.map((message) => (
            <div key={message.id} className="text-sm">
              <span className="font-medium">{message.displayName}</span>
              <span className="text-muted-foreground"> · </span>
              {message.body}
            </div>
          ))}
          {messages.length === 0 && !loadError ? <p className="text-sm text-muted-foreground">No messages yet. Talk through the video here.</p> : null}
        </div>
        <form
          className="flex gap-2 border-t border-border p-2"
          onSubmit={(event) => {
            event.preventDefault()
            void send()
          }}
        >
          <Input
            aria-label="Discussion message"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Discuss this moment"
            disabled={session.status === "ended"}
          />
          <Button type="submit" disabled={session.status === "ended"}>
            Send
          </Button>
        </form>
      </aside>
    </div>
  )
}
