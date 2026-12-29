/**
 * @fileoverview Component for managing and playing speech recordings stored in local storage.
 */

"use client"


import { useEffect, useState, type ReactNode, type RefObject, useRef } from "react"
import { createPortal } from "react-dom"
import { Trash2, RefreshCw, MoreVertical, Clock, Upload, Mic, Check, MicOff, Users, Gauge, Captions, Video, Merge } from "lucide-react"
import {
    AudioPlayerButton,
    AudioPlayerProgress,
    AudioPlayerProvider,
    AudioPlayerTime,
    AudioPlayerDuration,
    useAudioPlayer,
} from "./audio-player"
import { Button } from "../ui/primitives/button"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
    DropdownMenuSeparator,
    DropdownMenuLabel,
    DropdownMenuSub,
    DropdownMenuSubTrigger,
    DropdownMenuSubContent,
} from "../ui/primitives/dropdown-menu"
import { cn } from "../ui/lib/utils"
import { useAudioDevices } from "./mic-selector"
import { getUserMedia } from "./media-devices"
import { LiveWaveform } from "./live-waveform"
import { clearSpokenTranscript, speechRecordingKey } from "./spoken-words-store"
import { SpeechCaptionsTicker } from "./SpeechCaptionsTicker"
import { RECORD_VIDEO_EVENT, readRecordVideo, writeRecordVideo } from "./media-store"
import { useCaptionsOn } from "./captions-preference"
import { RoundRecordingDialog } from "./RoundRecordingDialog"
import type { SpeechDocLoader } from "./SpeechDocPlaybackDialog"
import type { SpeechStartItem } from "./round-recording"


interface StoredRecording {
    key: string
    speechName: string
    speechLabel: string
    recordedAt: string
    audio: string
    durationSeconds?: number
    /** The round this recording was stored under, when there was one. */
    roundId?: string
}

/**
 * Mock network call behind "Share with Opponents", mirroring
 * `debate-round`'s `useSpeechHandlers.ts#shareSpeech` (the equivalent mock
 * for sharing a speech's text document) — no real email-sending backend
 * exists for either feature yet, so this only simulates the round trip.
 */
export async function shareRecording(emails: string[], speechName: string, audioDataUrl: string) {
    // Simulate network delay
    await new Promise((resolve) => setTimeout(resolve, 500))

    return { success: true, message: `Shared with ${emails.length} participant${emails.length === 1 ? "" : "s"}` }
}

/**
 * Save an uploaded audio file as a speech's recording, exactly as a live
 * recording is saved, and announce it with `debate-recording-saved`. Rejects
 * with a readable message when the file isn't audio. With `roundId`, it is
 * saved as that round's, and another round's recording of the speech is
 * kept aside (`speech-recording-store.ts`) rather than replaced.
 */
export function saveSpeechAudioFile(file: File, speechName: string, speechLabel?: string, roundId?: string): Promise<void> {
    if (!file.type.startsWith("audio/")) return Promise.reject(new Error("Please select an audio file"))
    return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onerror = () => reject(new Error("Couldn't read that file."))
        reader.onload = async (e) => {
            const audioData = e.target?.result as string
            if (!audioData) return reject(new Error("Couldn't read that file."))

            const audio = new Audio(audioData)
            await new Promise((done) => {
                audio.onloadedmetadata = done
            })

            const recording: StoredSpeechRecording = {
                speechName,
                speechLabel: speechLabel || speechName,
                recordedAt: new Date().toISOString(),
                audio: audioData,
                durationSeconds: audio.duration,
                roundId: recordingOwner(roundId),
            }
            localStorage.setItem(speechRecordingKey(speechName, roundId), JSON.stringify(recording))
            window.dispatchEvent(new CustomEvent("debate-recording-saved"))
            resolve()
        }
        reader.readAsDataURL(file)
    })
}

/** Format seconds as m:ss, e.g. 312.4 → "5:12" */
function formatDuration(s: number): string {
    const m = Math.floor(s / 60)
    const sec = Math.floor(s % 60)
    return `${m}:${sec.toString().padStart(2, "0")}`
}

/** Shows inline progress scrubber only when audio is not playing (paused state). */
function InlineProgressWhenPaused({ className }: { className?: string }) {
    const player = useAudioPlayer()
    if (player.isPlaying) return <div className={className} />
    return <AudioPlayerProgress className={className} />
}

/** Player row component that has access to the audio player context */
function PlayerRow({
    track,
    rec,
    speechName,
    speechLabel,
    micDeviceId,
    onMicDeviceChange,
    recordingEnabled,
    onRecordingEnabledChange,
    onResetSpeechTime,
    onSwitchToCrossX,
    onResetPrepTimers,
    handleDelete,
    progressBarPortalRef,
    hideInlineMenu,
    uploadActions = [],
}: {
    track: { id: string; src: string }
    rec: StoredRecording
    speechName: string
    speechLabel?: string
    roundId?: string
    micDeviceId?: string
    onMicDeviceChange?: (deviceId: string) => void
    recordingEnabled?: boolean
    onRecordingEnabledChange?: (enabled: boolean) => void
    onResetSpeechTime?: () => void
    onSwitchToCrossX?: () => void
    onResetPrepTimers?: () => void
    handleDelete: (key: string) => void
    progressBarPortalRef?: RefObject<HTMLDivElement | null>
    uploadActions?: SpeechMenuAction[]
    hideInlineMenu?: boolean
}) {
    const player = useAudioPlayer()
    // Synced to the account (`recorderCaptions`), and follows another tab or device.
    const [captionsOn, setCaptionsOn] = useCaptionsOn()
    const toggleCaptions = () => setCaptionsOn(!captionsOn)

    return (
        <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2 rounded-md bg-muted/50 px-2.5 py-2 text-xs group">
                {/* Play / Pause */}
                <AudioPlayerButton
                    item={track}
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 flex-shrink-0"
                />

                {/* Times - Two rows: current time on top, total duration below */}
                <div className="flex flex-col items-center justify-center text-[10px] tabular-nums min-w-max leading-tight">
                    <AudioPlayerTime className="text-[10px] tabular-nums text-foreground font-medium" />
                    <div className="text-muted-foreground">
                        {rec.durationSeconds != null ? (
                            <span>{formatDuration(rec.durationSeconds)}</span>
                        ) : (
                            <AudioPlayerDuration className="text-[10px] tabular-nums" />
                        )}
                    </div>
                </div>

                {/* Scrubber — hidden when portaled to top bar */}
                {!progressBarPortalRef && (
                    <AudioPlayerProgress className="flex-1 h-5" />
                )}
                {progressBarPortalRef && (
                    <InlineProgressWhenPaused className="flex-1 h-5" />
                )}

                {/* Captions ticker toggle */}
                <Button
                    variant={captionsOn ? "default" : "ghost"}
                    size="icon"
                    className="h-7 w-7 flex-shrink-0"
                    onClick={toggleCaptions}
                    aria-pressed={captionsOn}
                    title={captionsOn ? "Hide captions" : "Show captions"}
                >
                    <Captions className="h-4 w-4" />
                </Button>

                {/* Menu with Mic Selector, Reset, Cross-X, Upload, Delete, Playback Speed */}
                {!hideInlineMenu && (
                     <SpeechRecordingMenu
                          speechName={speechName}
                          speechLabel={speechLabel}
                          roundId={roundId}
                          micDeviceId={micDeviceId}
                         onMicDeviceChange={onMicDeviceChange}
                         recordingEnabled={recordingEnabled}
                         onRecordingEnabledChange={onRecordingEnabledChange}
                         onResetSpeechTime={onResetSpeechTime}
                         onSwitchToCrossX={onSwitchToCrossX}
                         onResetPrepTimers={onResetPrepTimers}
                         onDeleteRecording={handleDelete}
                         recordingKey={rec.key}
                         inHeader={false}
                         playbackRate={player.playbackRate}
                         onPlaybackRateChange={player.setPlaybackRate}
                         speeds={[0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]}
                         uploadActions={uploadActions ?? []}
                     />
                )}
            </div>
             {captionsOn && (
                 <SpeechCaptionsTicker speechName={speechName} track={track} durationSeconds={rec.durationSeconds} roundId={roundId} />
             )}
        </div>
    )
}

/** Renders the seekable progress bar into an external container via portal when playing. */
function PortaledProgress({
    portalRef,
    onPlayingChange,
}: {
    portalRef: RefObject<HTMLDivElement | null>
    onPlayingChange?: (playing: boolean) => void
}) {
    const player = useAudioPlayer()
    useEffect(() => {
        onPlayingChange?.(player.isPlaying)
    }, [player.isPlaying, onPlayingChange])

    if (!player.isPlaying || !portalRef.current) return null
    return createPortal(
        <AudioPlayerProgress className="absolute inset-0 w-full h-full [&_[data-slot=slider-thumb]]:opacity-100 [&_[data-slot=slider-thumb]>div]:size-2.5" />,
        portalRef.current,
    )
}

/** An extra item a host adds to the top of the speech menu (e.g. an AI tool for this speech). */
export interface SpeechMenuAction {
    key: string
    label: string
    icon?: ReactNode
    onSelect: () => void
}

interface SpeechRecordingMenuProps {
    /** Name of the speech for upload/delete operations */
    speechName: string
    /** Display label for the speech */
    speechLabel?: string
    /**
     * The round the speech belongs to — recordings are saved and read under
     * it (`debate-recording-{roundId}:{speech}`), so another round's audio
     * stays out. Omitted when no round is attached.
     */
    roundId?: string
    /** Selected microphone device ID */
    micDeviceId?: string
    /** Callback when microphone device changes */
    onMicDeviceChange?: (deviceId: string) => void
    /** Whether recording is enabled */
    recordingEnabled?: boolean
    /** Callback when recording enabled state changes */
    onRecordingEnabledChange?: (enabled: boolean) => void
    /** Callback to reset the speech timer */
    onResetSpeechTime?: () => void
    /** Callback to switch timer to Cross-X (3 min) */
    onSwitchToCrossX?: () => void
    /** Callback to reset prep timers to their defaults */
    onResetPrepTimers?: () => void
    /** Callback to delete a recording */
    onDeleteRecording?: (key: string) => void
    /** The recording key if deleting from player context */
    recordingKey?: string
    /** Whether this is rendered in the header (vs in player) */
    inHeader?: boolean
    /** Custom button variant/styling */
    buttonClassName?: string
    /** Available playback speeds */
    speeds?: readonly number[]
    /** Current playback rate */
    playbackRate?: number
    /** Callback when playback rate changes */
    onPlaybackRateChange?: (rate: number) => void
    /**
     * Emails to notify via "Share with Opponents" — the caller's own round
     * participants (debaters/judges/spectators), resolved outside this
     * package since `debate-timer` doesn't know about `debate-round`'s
     * `Round` type. Defaults to `[]` for a caller with no round context.
     */
    participantEmails?: string[]
    /**
     * Visible text beside a mic icon on the trigger (e.g. "Mic & recording")
     * instead of the bare ellipsis — used where the menu sits on its own row
     * under a speech in the round sidebar.
     */
    triggerLabel?: string
    /** Host-supplied items shown first in the menu, above the recording controls. */
    actions?: SpeechMenuAction[]
    /** Host-supplied items shown right under "Upload Speech Audio" (e.g. "Select YouTube Start"). */
    uploadActions?: SpeechMenuAction[]
    /**
     * The round this speech belongs to — adds "Join round recording", which
     * joins every recorded speech of the round into one MP3
     * (`RoundRecordingDialog`). Omitted outside a round.
     */
    roundRecording?: { roundId: string; items: SpeechStartItem[]; loadSpeechDoc?: SpeechDocLoader }
    /** The round this speech's recording belongs to, for reading/deleting its recording only. */
    roundId?: string
}

interface SpeechRecordingPlayerProps {
    /** Name of the currently selected speech — used as localStorage key suffix */
    speechName: string
    /** The round shown; only its recording of the speech plays. Omit when no round is attached. */
    roundId?: string
    /** Full display label (e.g. "1AC — johnsmith") */
    speechLabel?: string
    className?: string
    /** Ref to an external container where the seekable progress bar is portaled when playing. */
    progressBarPortalRef?: RefObject<HTMLDivElement | null>
    /** Callback fired when audio playing state changes. */
    onPlayingChange?: (playing: boolean) => void
    /** Callback to reset the speech timer. */
    onResetSpeechTime?: () => void
    /** Callback to switch timer to Cross-X (3 min). */
    onSwitchToCrossX?: () => void
    /** Callback to reset prep timers to their defaults. */
    onResetPrepTimers?: () => void
    /** Selected microphone device ID */
    micDeviceId?: string
    /** Callback when microphone device changes */
    onMicDeviceChange?: (deviceId: string) => void
    /** Whether recording is enabled */
    recordingEnabled?: boolean
    /** Callback when recording enabled state changes */
    onRecordingEnabledChange?: (enabled: boolean) => void
    /** Host-supplied items shown right under "Upload Speech Audio" (e.g. "Select YouTube Start"). */
    uploadActions?: SpeechMenuAction[]
    /** Whether to hide the inline menu button in player rows */
    hideInlineMenu?: boolean
}

/**
 * Load the single recording for a given speech: this round's entry
 * (`debate-recording-{roundId}:{speech}`) when there is one, else the
 * unscoped entry a recording that names no round keeps.
 */
function loadRecordings(speechName: string, roundId?: string): StoredRecording[] {
    if (roundId) {
        const key = speechRecordingKey(speechName, roundId)
        const raw = localStorage.getItem(key)
        if (raw) return parseRecording(raw, key, roundId)
    }
    const key = speechRecordingKey(speechName)
    const raw = localStorage.getItem(key)
    return raw ? parseRecording(raw, key) : []
}

function parseRecording(raw: string, key: string, roundId?: string): StoredRecording[] {
    try {
        const parsed = JSON.parse(raw) as Omit<StoredRecording, "key">
        return [{ ...parsed, key, speechLabel: parsed.speechLabel ?? parsed.speechName, ...(roundId ? { roundId } : {}) }]
    } catch {
        return []
    }
}

/**
 * Menu button for speech recording controls (mic selector, timer controls, upload, delete).
 * Can be used in the player row or in the header bar.
 */
export function SpeechRecordingMenu({
    speechName,
    speechLabel,
    micDeviceId,
    onMicDeviceChange,
    recordingEnabled = true,
    onRecordingEnabledChange,
    onResetSpeechTime,
    onSwitchToCrossX,
    onResetPrepTimers,
    onDeleteRecording,
    recordingKey,
    inHeader = false,
    buttonClassName,
    speeds = [0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1],
    playbackRate = 1,
    onPlaybackRateChange,
    participantEmails = [],
    triggerLabel,
    actions = [],
    uploadActions = [],
    roundRecording,
    roundId,
}: SpeechRecordingMenuProps) {
    const fileInputRef = useRef<HTMLInputElement>(null)
    const [joinOpen, setJoinOpen] = useState(false)
    const [recordVideo, setRecordVideo] = useState(false)
    useEffect(() => {
        const sync = () => setRecordVideo(readRecordVideo())
        sync()
        window.addEventListener(RECORD_VIDEO_EVENT, sync)
        return () => window.removeEventListener(RECORD_VIDEO_EVENT, sync)
    }, [])
    const { devices, loading: loadingDevices, loadDevices } = useAudioDevices()
    const [previewStream, setPreviewStream] = useState<MediaStream | null>(null)
    const previewStreamRef = useRef<MediaStream | null>(null)
    const [menuOpen, setMenuOpen] = useState(false)

    const handleUploadAudio = () => {
        fileInputRef.current?.click()
    }

    const handleShareRecording = async () => {
        const [recording] = loadRecordings(speechName, roundId)
        if (!recording) {
            alert("Record this speech first, then share it with opponents.")
            return
        }

        try {
            const result = await shareRecording(participantEmails, speechName, recording.audio)
            alert(result.message)
        } catch (error) {
            console.error("Failed to share recording:", error)
            alert("Failed to share recording. Please try again.")
        }
    }

    const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0]
        event.target.value = ""
        if (!file) return
        void saveSpeechAudioFile(file, speechName, speechLabel, roundId).catch((error: Error) => alert(error.message))
    }

    const handleMenuOpenChange = async (open: boolean) => {
        setMenuOpen(open)

        if (open) {
            if (devices.length === 0) {
                await loadDevices()
            }

            const constraints: MediaStreamConstraints = {
                audio: micDeviceId ? { deviceId: { exact: micDeviceId } } : true,
            }
            try {
                const stream = await getUserMedia(constraints)
                previewStreamRef.current = stream
                setPreviewStream(stream)
            } catch {
                // Permission denied or error
            }
        } else {
            if (previewStreamRef.current) {
                previewStreamRef.current.getTracks().forEach((t) => t.stop())
                previewStreamRef.current = null
                setPreviewStream(null)
            }
        }
    }

    const handleMicDeviceSelect = (deviceId: string) => {
        onMicDeviceChange?.(deviceId)

        if (menuOpen && previewStreamRef.current) {
            previewStreamRef.current.getTracks().forEach((t) => t.stop())

            const constraints: MediaStreamConstraints = {
                audio: { deviceId: { exact: deviceId } },
            }
            getUserMedia(constraints)
                .then((stream) => {
                    previewStreamRef.current = stream
                    setPreviewStream(stream)
                })
                .catch(() => { /* error */ })
        }
    }

    const selectedDevice = devices.find((d) => d.deviceId === micDeviceId)
    const selectedLabel = selectedDevice?.label ?? (devices[0]?.label ?? "Microphone")

    return (
        <>
            <DropdownMenu open={menuOpen} onOpenChange={handleMenuOpenChange}>
                <DropdownMenuTrigger asChild>
                    {triggerLabel ? (
                        <Button
                            variant="ghost"
                            className={cn("h-6 shrink-0 gap-1 px-1.5 text-[11px] text-muted-foreground", buttonClassName)}
                        >
                            {recordingEnabled ? <Mic className="h-3 w-3" /> : <MicOff className="h-3 w-3" />}
                            <span className="truncate">{triggerLabel}</span>
                            <MoreVertical className="h-3 w-3" />
                        </Button>
                    ) : (
                        <Button
                            variant="ghost"
                            size="icon"
                            className={cn(
                                inHeader ? "h-6 w-6 shrink-0" : "h-5 w-5 flex-shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity",
                                buttonClassName
                            )}
                        >
                            <MoreVertical className={inHeader ? "h-3.5 w-3.5" : "h-3 w-3"} />
                        </Button>
                    )}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                    {actions.map((action) => (
                        <DropdownMenuItem key={action.key} onClick={action.onSelect}>
                            {action.icon}
                            {action.label}
                        </DropdownMenuItem>
                    ))}
                    {actions.length > 0 && <DropdownMenuSeparator />}

                    {/* Share with Opponents & Judge - First menu item */}
                    {recordingKey && (
                        <DropdownMenuItem onClick={() => { void handleShareRecording() }}>
                            <Users className="h-4 w-4 mr-2" />
                            Share with Opponents
                        </DropdownMenuItem>
                    )}

                    {/* Playback Speed submenu */}
                    {onPlaybackRateChange && (
                        <DropdownMenuSub>
                            <DropdownMenuSubTrigger>
                                <Gauge className="h-4 w-4 mr-2" />
                                Playback Speed
                            </DropdownMenuSubTrigger>
                            <DropdownMenuSubContent>
                                {speeds.map((speed) => (
                                    <DropdownMenuItem
                                        key={speed}
                                        onClick={() => onPlaybackRateChange(speed)}
                                        className={cn(
                                            "cursor-pointer",
                                            playbackRate === speed && "bg-accent"
                                        )}
                                    >
                                        <span className="flex-1 font-mono">
                                            {speed === 1 ? "Normal" : `${speed * 100}% Speed`}
                                        </span>
                                        {playbackRate === speed && <Check className="h-4 w-4 ml-2" />}
                                    </DropdownMenuItem>
                                ))}
                            </DropdownMenuSubContent>
                        </DropdownMenuSub>
                    )}

                    {/* Recording toggle */}
                    {onRecordingEnabledChange && (
                        <DropdownMenuItem
                            onClick={() => onRecordingEnabledChange(!recordingEnabled)}
                            className={cn(
                                "cursor-pointer",
                                !recordingEnabled && "bg-accent"
                            )}
                        >
                            <MicOff className="h-4 w-4 mr-2" />
                            <span className="flex-1">Don't record audio</span>
                            {!recordingEnabled && <Check className="h-4 w-4 ml-2" />}
                        </DropdownMenuItem>
                    )}

                    {/* Webcam video alongside the audio (a per-browser setting) */}
                    <DropdownMenuItem
                        onClick={() => writeRecordVideo(!recordVideo)}
                        className={cn("cursor-pointer", recordVideo && "bg-accent")}
                    >
                        <Video className="h-4 w-4 mr-2" />
                        <span className="flex-1">Record webcam video</span>
                        {recordVideo && <Check className="h-4 w-4 ml-2" />}
                    </DropdownMenuItem>

                    {roundRecording && (
                        <DropdownMenuItem onClick={() => setJoinOpen(true)}>
                            <Merge className="h-4 w-4 mr-2" />
                            Join round recording…
                        </DropdownMenuItem>
                    )}

                    {/* Timer control actions */}
                    {onResetSpeechTime && (
                        <DropdownMenuItem onClick={onResetSpeechTime}>
                            <RefreshCw className="h-4 w-4 mr-2" />
                            Reset Speech Timer
                        </DropdownMenuItem>
                    )}

                    {onSwitchToCrossX && (
                        <DropdownMenuItem onClick={onSwitchToCrossX}>
                            <Clock className="h-4 w-4 mr-2" />
                            Set Timer Cross-X
                        </DropdownMenuItem>
                    )}

                    {onResetPrepTimers && (
                        <DropdownMenuItem onClick={onResetPrepTimers}>
                            <RefreshCw className="h-4 w-4 mr-2" />
                            Reset Prep Timers
                        </DropdownMenuItem>
                    )}

                    {/* Audio file actions */}
                    <DropdownMenuItem onClick={handleUploadAudio}>
                        <Upload className="h-4 w-4 mr-2" />
                        Upload Speech Audio
                    </DropdownMenuItem>
                    {uploadActions.map((action) => (
                        <DropdownMenuItem key={action.key} onClick={action.onSelect}>
                            {action.icon}
                            {action.label}
                        </DropdownMenuItem>
                    ))}
                    {onDeleteRecording && recordingKey && (
                        <DropdownMenuItem
                            onClick={() => {
                                if (window.confirm("Delete this recording? This cannot be undone.")) {
                                    onDeleteRecording(recordingKey)
                                }
                            }}
                            className="text-destructive focus:text-destructive"
                        >
                            <Trash2 className="h-4 w-4 mr-2" />
                            Delete Recording
                        </DropdownMenuItem>
                    )}

                    {/* Microphone selector section — at the bottom */}
                    <DropdownMenuLabel className="text-xs text-muted-foreground">
                        Microphone Input
                    </DropdownMenuLabel>

                    {/* Live waveform preview */}
                    {menuOpen && (
                        <div className="px-1.5 pt-1 pb-1.5">
                            <LiveWaveform
                                active={menuOpen}
                                stream={previewStream}
                                mode="scrolling"
                                height={28}
                                barWidth={2}
                                barGap={1}
                                barRadius={1}
                                sensitivity={1.5}
                                fadeEdges={true}
                                fadeWidth={16}
                                className="rounded bg-muted/50 w-full"
                            />
                        </div>
                    )}

                    {devices.length === 0 && !loadingDevices && (
                        <DropdownMenuItem disabled className="text-xs text-muted-foreground">
                            No microphones found
                        </DropdownMenuItem>
                    )}

                    {devices.map((device) => (
                        <DropdownMenuItem
                            key={device.deviceId}
                            onClick={() => handleMicDeviceSelect(device.deviceId)}
                            className={cn(
                                "text-xs cursor-pointer",
                                device.deviceId === micDeviceId && "font-medium bg-accent"
                            )}
                        >
                            <Mic className="h-3 w-3 mr-2 flex-shrink-0" />
                            <span className="truncate flex-1">{device.label}</span>
                            {device.deviceId === micDeviceId && (
                                <Check className="h-3 w-3 ml-2 flex-shrink-0" />
                            )}
                        </DropdownMenuItem>
                    ))}

                    <div className="px-2 py-1 text-[10px] text-muted-foreground">
                        Currently: {selectedLabel}
                    </div>
                </DropdownMenuContent>
            </DropdownMenu>

            {/* Hidden file input for audio upload */}
            <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                onChange={handleFileChange}
                className="hidden"
            />

            {roundRecording && (
                <RoundRecordingDialog
                    open={joinOpen}
                    onOpenChange={setJoinOpen}
                    roundId={roundRecording.roundId}
                    items={roundRecording.items}
                    loadSpeechDoc={roundRecording.loadSpeechDoc}
                />
            )}
        </>
    )
}

export function SpeechRecordingPlayer({
    speechName,
    roundId,
    speechLabel,
    className,
    progressBarPortalRef,
    onPlayingChange,
    onResetSpeechTime,
    onSwitchToCrossX,
    onResetPrepTimers,
    micDeviceId,
    onMicDeviceChange,
    recordingEnabled = true,
    onRecordingEnabledChange,
    hideInlineMenu = false,
    uploadActions,
}: SpeechRecordingPlayerProps) {
    const [recordings, setRecordings] = useState<StoredRecording[]>([])

    // Reload whenever the speech name or round changes
    useEffect(() => {
        setRecordings(loadRecordings(speechName, roundId))
    }, [speechName, roundId])

    // Track whether the timer is actively recording this speech right now
    const [isLiveRecording, setIsLiveRecording] = useState(false)

    useEffect(() => {
        const onStarted = (e: Event) => {
            const detail = (e as CustomEvent<{ speechName: string }>).detail
            if (detail.speechName === speechName) setIsLiveRecording(true)
        }
        const onSaved = () => {
            setIsLiveRecording(false)
            setRecordings(loadRecordings(speechName, roundId))
        }
        window.addEventListener("debate-recording-started", onStarted)
        window.addEventListener(RECORDING_SAVED_EVENT, onSaved)
        return () => {
            window.removeEventListener("debate-recording-started", onStarted)
            window.removeEventListener(RECORDING_SAVED_EVENT, onSaved)
        }
    }, [speechName, roundId])

    const handleDelete = (key: string) => {
        if (!window.confirm("Delete this recording? This cannot be undone.")) return
        localStorage.removeItem(key)
        const rec = recordings.find((r) => r.key === key)
        clearSpokenTranscript(speechName, rec?.roundId)
        setRecordings((prev) => prev.filter((r) => r.key !== key))
    }

    if (recordings.length === 0 && !isLiveRecording) return null

    return (
        <div className={cn("flex flex-col gap-1 w-full", className)}>
            {recordings.map((rec) => {
                const track = { id: rec.key, src: rec.audio }
                const label = rec.speechLabel || speechLabel || speechName
                return (
                    <AudioPlayerProvider key={rec.key} initialPlaybackRate={0.75}>
                        {/* Portal seekable progress to top bar when playing */}
                        {progressBarPortalRef && (
                            <PortaledProgress
                                portalRef={progressBarPortalRef}
                                onPlayingChange={onPlayingChange}
                            />
                        )}
                        <PlayerRow
                            track={track}
                            rec={rec}
                            speechName={speechName}
                            speechLabel={speechLabel}
                            roundId={roundId}
                            micDeviceId={micDeviceId}
                            onMicDeviceChange={onMicDeviceChange}
                            recordingEnabled={recordingEnabled}
                            onRecordingEnabledChange={onRecordingEnabledChange}
                            onResetSpeechTime={onResetSpeechTime}
                            onSwitchToCrossX={onSwitchToCrossX}
                            onResetPrepTimers={onResetPrepTimers}
                            handleDelete={handleDelete}
                            progressBarPortalRef={progressBarPortalRef}
                            hideInlineMenu={hideInlineMenu}
                            uploadActions={uploadActions ?? []}
                        />
                    </AudioPlayerProvider>
                )
            })}
        </div>
    )
}
