"use client"

/**
 * @fileoverview Main Debate Flow Page Component (Refactored)
 *
 * This is the primary component for the debate flow interface, now refactored
 * into a clean, modular architecture using custom hooks and layout components.
 */

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { usePathname } from "next/navigation"
import { toast } from "sonner"
import { EbbFlowEmbed, type EbbFlowToolAction } from "@debate-ai/flow-ebb"
import { useFlowStore } from "../state/store"
import { settings } from "../state/settings"
import type { Flow, Round } from "../types/flow"
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "../ui/primitives/resizable"
import { Sheet, SheetContent } from "../ui/primitives/sheet"

// Modular components
import { FlowPageSidebar } from "../layout/FlowPageSidebar"
import { FlowMainContent } from "../layout/FlowMainContent"
import { SpeechDocPanel } from "../layout/SpeechDocPanel"
import { SpeechControlsTopBar, SpeechViewControls } from "../layout/SpeechControlsTopBar"
import { DebateStartPanel } from "./DebateStartPanel"
import { DebatePageLoadingFallback } from "./DebatePageLoadingFallback"

// Dialogs
import { FlowHistoryDialog } from "../dialogs/FlowHistoryDialog"
import { RoundEditorDialog } from "../dialogs/CreateRoundDialog"

// Custom hooks
import { useDebateFlowState } from "../hooks/useDebateFlowState"
import {
  useInitialLoad,
  useFontSizeSettings,
  useFlowPersistence,
  useArgumentTreeAutoSync,
} from "../hooks/useFlowEffects"
import { useRoundAutoSave } from "../state/useRoundAutoSave"
import { useMobileDetection } from "../hooks/useMobileDetection"
import { useFlowHandlers } from "../hooks/useFlowHandlers"
import { useSpeechHandlers } from "../hooks/useSpeechHandlers"
import { useSplitModeHandlers } from "../hooks/useSplitModeHandlers"
import { useTimerState } from "../hooks/useTimerState"
import { useSpeechRecordingStatus } from "../hooks/useSpeechRecordingStatus"
import { speechRecordingKey } from "@debate-ai/timer/src/recorder/spoken-words-store"
import { useRoundFromSlug } from "../hooks/useRoundFromSlug"
import { useSyncUrlWithRound } from "../hooks/useSyncUrlWithRound"
import { useJumpToPrepNoteBox } from "../hooks/useJumpToPrepNoteBox"
import { useOpenRoundFromLink } from "../hooks/useOpenRoundFromLink"
import { useOpenFullDebateFromLink } from "../hooks/useOpenFullDebateFromLink"
import { useSpeechDocHeadings } from "../hooks/useSpeechDocHeadings"
import { useRoomTimerSync } from "../hooks/useRoomTimerSync"
import { ClarityRequestProvider, useClarityRequests } from "../hooks/useClarityRequests"
import { useLiveRoundBroadcast } from "../round/useLiveRoundBroadcast"
import { LiveOnAirBadge } from "../round/LiveOnAirBadge"
import { getRoundRecordingShareEmails } from "../round/round-recording-share"
import { roundRecordingFor } from "../round/round-recording-items"
import { loadRoundSpeechDoc } from "../round/round-speech-docs"
import { getMyTeamProfile } from "../state/myTeamProfile"
import { readPinnedDebateIds, togglePinnedDebate } from "../state/pinnedDebates"
import { readFlowHistory } from "../state/flowHistoryEntries"
import { hydrateBulkStorage } from "@debate-ai/research-evidence/src/account-sync/bulk-storage"
import { selectSidebarRound } from "../utils/sidebar-round"
import { roundWorkspaceActions } from "../utils/round-workspace-actions"
import {
  buildFeaturedRound,
  featuredRoundBySlug,
  featuredRoundStyleIndex,
  featuredSpeechDocsMissingMessage,
  findLocalFeaturedRound,
  loadFeaturedSpeechDocs,
  FEATURED_ROUNDS,
  type FeaturedRound,
} from "../round/featured-rounds"

/** Props for {@link DebateFlowPage}. */
export interface DebateFlowPageProps {
  /** Extra controls for the start screen's header. */
  startScreenActions?: ReactNode
  /** Extra controls for the open round/flow workspace's top bar. Shown only
   *  while a round or flow is open — not on the start screen or the ebb Flow
   *  tab (`roundWorkspaceActions`). */
  roundActions?: ReactNode
  /** The signed-in viewer's email, so the round sidebar can highlight the
   *  speeches they give. The "My Team" profile emails are checked too. */
  viewerEmail?: string | null
  /** The signed-in viewer's display name, matched against non-email entries on the round invite. */
  viewerName?: string | null
  /** The host's "My Personal Documents" tree, shown last in the round sidebar
   *  (toggled in its "Sidebar sections" menu). */
  personalFilesPanel?: ReactNode
  /**
   * A personal file opened from that tree, shown in the main column in place
   * of the flow. Debate Editor is a page-level singleton, so this replaces
   * the speech editors rather than sitting beside them. Omitted, the round
   * stays on the flow.
   */
  personalFileView?: ReactNode
  /** Called when the reader returns to the flow (picks a tab, a speech, ebb). */
  onPersonalFileClose?: () => void
  /**
   * Full-viewport UI shown until stored flows/rounds have hydrated (and while
   * a full-debate deep link is still opening). The web app passes its random
   * loading animation; when omitted, a simple spinner is used.
   */
  loadingFallback?: ReactNode
}

/**
 * Manages the entire debate flow experience with a modular, maintainable architecture:
 * - Custom hooks for state management and business logic
 * - Layout components for UI structure
 * - Control components for reusable UI elements
 *
 * @returns The full-screen debate flow page
 */
export function DebateFlowPage({
  startScreenActions,
  roundActions,
  viewerEmail,
  viewerName,
  personalFilesPanel,
  personalFileView,
  onPersonalFileClose,
  loadingFallback,
}: DebateFlowPageProps = {}) {
  // ============================================================================
  // Global State (Zustand)
  // ============================================================================
  const { flows, selected, rounds, setFlows, updateFlowById, setSelected, setRounds, getFlowHistory, loadFromHistory, createRound } =
    useFlowStore()

  // ============================================================================
  // Local State (Custom Hook)
  // ============================================================================
  const state = useDebateFlowState()

  // Whether the pinned "ebb Flow" sidebar entry is the active document —
  // ebb is a separate local-first editor, not one of the database-backed
  // `flows`, so it isn't tracked via `selected`.
  const [ebbActive, setEbbActive] = useState(false)

  // An "ebb Flow tools" menu choice (New flow / Open / Join / Settings / a
  // recent flow) made while the ebb tab wasn't the active one — queued here
  // and handed to `EbbFlowEmbed` once selecting the tab mounts it, then
  // cleared so it doesn't re-run on the next render.
  const [ebbPendingAction, setEbbPendingAction] = useState<EbbFlowToolAction | null>(null)

  // Debate Editor only ever has one live, editable speech at a time — in split
  // mode that's whichever panel the user last clicked into. Lifted to page
  // level (rather than owned inside FlowMainContent) so the sidebar's "round
  // times" group knows which speech's timer/controls bar to show.
  const [activeSplitSide, setActiveSplitSide] = useState<"left" | "right">("left")

  // Mic device and recording-enabled flag, shared between the live speech's
  // recorder (embedded in the sidebar's SpeechHeaderBar) and the global
  // SpeechControlsTopBar's recording menu, since they act on the same speech.
  const [micDeviceId, setMicDeviceId] = useState<string | undefined>()
  const [recordingEnabled, setRecordingEnabled] = useState(true)

  // ============================================================================
  // Start Screen Data (pinned + recent debates, read once the page mounts)
  // ============================================================================
  const [pinnedIds, setPinnedIds] = useState<number[]>([])
  const [recentHistory, setRecentHistory] = useState<ReturnType<typeof readFlowHistory>>([])

  /**
   * Load the pinned round ids and the auto-saved flow history that the start
   * screen renders. Read after mount rather than during the first render so
   * this stays client-only (pins are localStorage, the history is the
   * IndexedDB-backed bulk store, read again once it has loaded) and so a
   * second visit picks up whatever was pinned or worked on in the meantime.
   */
  useEffect(() => {
    let cancelled = false
    setPinnedIds(readPinnedDebateIds())
    setRecentHistory(readFlowHistory())
    void hydrateBulkStorage().then(() => {
      if (!cancelled) setRecentHistory(readFlowHistory())
    })
    return () => {
      cancelled = true
    }
  }, [])

  /**
   * Pin or unpin a round from the start screen's featured section.
   *
   * @param roundId - The round's local id.
   */
  const handleTogglePin = (roundId: number) => {
    setPinnedIds(togglePinnedDebate(roundId))
  }

  /**
   * Open a round from the start screen: bring that round's flows to the front
   * (archiving every other flow) and select its first one — the same action as
   * clicking a round in the history dialog, minus the dialog.
   *
   * @param round - The round to open.
   */
  const handleOpenRound = (round: Round) => {
    const newFlows = flows.map((f) => ({ ...f, archived: !round.flowIds.includes(f.id) }))
    const firstFlowIndex = newFlows.findIndex((f) => round.flowIds.includes(f.id))
    if (firstFlowIndex === -1) return
    setFlows(newFlows)
    setSelected(firstFlowIndex)
    onPersonalFileClose?.()
    setEbbActive(false)
  }

  // ============================================================================
  // Featured Rounds (built-in rounds whose speech docs are fetched on open)
  // ============================================================================
  const [loadingFeaturedKey, setLoadingFeaturedKey] = useState<string | null>(null)
  const [featuredError, setFeaturedError] = useState<string | null>(null)

  /**
   * Open a built-in featured round. The first time, its speech docs are
   * fetched from the public library and built into a local round in the
   * round's format; after that the same local round is reopened. Either way
   * the timers switch to the round's format.
   *
   * @param featured - The catalog entry to open.
   */
  const handleOpenFeatured = async (featured: FeaturedRound) => {
    if (loadingFeaturedKey) return
    settings.setValue("debateStyle", featuredRoundStyleIndex(featured))
    settings.saveToLocalStorage()

    const currentFlows = useFlowStore.getState().flows
    const existing = findLocalFeaturedRound(featured, useFlowStore.getState().rounds, currentFlows)
    if (existing) {
      handleOpenRound(existing)
      return
    }

    setFeaturedError(null)
    setLoadingFeaturedKey(featured.key)
    try {
      const { docs, missing } = await loadFeaturedSpeechDocs(featured)
      // Re-read: the store may have changed while the docs were loading.
      const latestFlows = useFlowStore.getState().flows
      const { flow, round: roundData } = buildFeaturedRound(featured, docs, latestFlows.length)
      const round = createRound(roundData)
      const nextFlows = [
        ...latestFlows.map((f) => ({ ...f, archived: true })),
        { ...flow, roundId: round.id },
      ]
      setFlows(nextFlows)
      setSelected(nextFlows.length - 1)
      setEbbActive(false)
      // Soft notice: the round is open, so toast instead of the start-screen alert.
      const notice = featuredSpeechDocsMissingMessage(featured, missing)
      if (notice) toast(notice)
    } catch (error) {
      setFeaturedError(error instanceof Error ? error.message : String(error))
    } finally {
      setLoadingFeaturedKey(null)
    }
  }


  /**
   * Restore one of the start screen's recent flows from the history log and
   * open it, leaving the pinned ebb Flow tab.
   *
   * @param historyId - The history entry's id.
   */
  const handleOpenRecentFlow = (historyId: string) => {
    if (loadFromHistory(historyId) == null) {
      // The entry was trimmed since the screen rendered — refresh the list.
      setRecentHistory(getFlowHistory())
      return
    }
    setEbbActive(false)
  }

  /**
   * Switch to the pinned ebb Flow tab and queue an "ebb Flow tools" action
   * for it to run once mounted — how every item in that dropdown is wired,
   * regardless of which tab was active when it was chosen.
   *
   * @param action - The tool action to run once the ebb tab is mounted.
   */
  const handleEbbToolAction = (action: EbbFlowToolAction) => {
    onPersonalFileClose?.()
    setEbbActive(true)
    setEbbPendingAction(action)
  }

  // ============================================================================
  // Timer State (lifted here so it survives mobile sidebar unmount)
  // ============================================================================
  const timerState = useTimerState()

  // ============================================================================
  // Side Effects
  // ============================================================================
  const storedFlowsLoaded = useInitialLoad(setFlows, setRounds)
  useFontSizeSettings()
  useFlowPersistence(flows)
  useRoundAutoSave(rounds)
  useArgumentTreeAutoSync(flows, selected)
  useMobileDetection(state.setIsMobile)
  useRoundFromSlug()
  useSyncUrlWithRound()
  useJumpToPrepNoteBox()
  useOpenRoundFromLink()
  const { loadingFullDebate } = useOpenFullDebateFromLink(storedFlowsLoaded)

  // A shared `/debate/<featured slug>` link builds the round for a reader who
  // has never opened it; `useRoundFromSlug` handles every later visit. Waits
  // for `useInitialLoad` (an async IndexedDB read) so the stored flows and
  // rounds are already in the store when this first runs.
  const pathname = usePathname()
  const featuredFromPathRef = useRef<string | null>(null)
  useEffect(() => {
    if (!storedFlowsLoaded) return
    const slug = pathname?.match(/^\/debate\/([^/]+\/[^/]+)$/)?.[1]
    const featured = slug ? featuredRoundBySlug(slug) : undefined
    if (!featured || featuredFromPathRef.current === featured.slug) return
    featuredFromPathRef.current = featured.slug
    const { rounds: storedRounds, flows: storedFlows } = useFlowStore.getState()
    if (!findLocalFeaturedRound(featured, storedRounds, storedFlows)) void handleOpenFeatured(featured)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, storedFlowsLoaded])

  // Update document title when active round changes
  useEffect(() => {
    const activeRound = rounds.find((r) => r.status === "active")
    if (activeRound?.title) {
      document.title = activeRound.title.toUpperCase()
    } else {
      document.title = "Debate FIAT"
    }
  }, [rounds])

  // ============================================================================
  // Handlers
  // ============================================================================
  const flowHandlers = useFlowHandlers(flows, setFlows, selected, setSelected)

  /**
   * Select a database-backed flow tab, leaving the pinned ebb Flow tab.
   *
   * @param index - Index of the flow to select
   */
  const handleSelectFlow = (index: number) => {
    onPersonalFileClose?.()
    setEbbActive(false)
    setSelected(index)
  }

  /**
   * Apply partial updates to a flow at the given index.
   *
   * @param index - Index of the flow to update in the flows array
   * @param updates - Partial flow properties to merge
   */
  const updateFlow = (index: number, updates: Partial<Flow>) => {
    const newFlows = [...flows]
    newFlows[index] = { ...newFlows[index], ...updates }
    setFlows(newFlows)
  }

  // ============================================================================
  // Room Sync State (for speech doc headings and timer sync)
  // ============================================================================
  const currentFlowForRoom = flows[selected] || null
  const roomId = currentFlowForRoom?.roundId ? `round-${currentFlowForRoom.roundId}` : null
  const { receivedHeadings, broadcastSpeechDocHeadings } = useSpeechDocHeadings(roomId ?? "", "speaker")
  // Play/pause/reset on any device reaches everyone in the round's room.
  const { remoteTimers, sendClarityRequest } = useRoomTimerSync(roomId, timerState)

  const speechHandlers = useSpeechHandlers(flows, selected, state.selectedSpeech, updateFlowById, rounds)

  // Wrap handleShareSpeech to also broadcast speech doc headings to the room
  const handleShareSpeechWithHeadings = async () => {
    const currentFlow = flows[selected]
    if (!currentFlow) return

    const speechContent = currentFlow.speechDocs?.[state.selectedSpeech] || ""
    if (!speechContent.trim()) {
      alert("Cannot share empty speech document")
      return
    }

    // Call the original handler
    await speechHandlers.handleShareSpeech()

    // Broadcast headings to the room if we're in a room
    if (roomId && speechContent.trim()) {
      broadcastSpeechDocHeadings(state.selectedSpeech, speechContent)
    }
  }

  const splitHandlers = useSplitModeHandlers(flows, selected, updateFlowById)

  // ============================================================================
  // Flow Management Handlers
  // ============================================================================

  /**
   * Create a new flow in the current debate style and open it, leaving the
   * ebb tab or an opened personal file.
   */
  const handleAddFlow = () => {
    onPersonalFileClose?.()
    setEbbActive(false)
    flowHandlers.addFlow()
  }

  /**
   * Rename a flow at the given index.
   *
   * @param index - Index of the flow to rename
   * @param newName - New display name for the flow
   */
  const handleRenameFlow = (index: number, newName: string) => {
    updateFlow(index, { content: newName })
  }

  /**
   * Toggle the archived state of a flow.
   *
   * @param index - Index of the flow to archive or unarchive
   */
  const handleArchiveFlow = (index: number) => {
    updateFlow(index, { archived: !flows[index].archived })
  }

  /**
   * Delete a flow by index, delegating to the flow handlers.
   *
   * @param index - Index of the flow to delete
   */
  const handleDeleteFlow = (index: number) => {
    flowHandlers.deleteFlow(flows[index].id)
  }

  // ============================================================================
  // Dialog Handlers
  // ============================================================================

  /**
   * Open the flow history dialog.
   */
  const handleOpenHistory = () => {
    state.setHistoryDialogOpen(true)
  }

  /**
   * Open the round editor dialog for the specified round.
   *
   * @param roundId - ID of the round to edit
   */
  const handleEditRound = (roundId?: number) => {
    state.setEditingRoundId(roundId)
    state.setRoundDialogOpen(true)
  }


  // ============================================================================
  // Speech Panel Handlers
  // ============================================================================

  /**
   * Open the speech document panel for the given speech name.
   *
   * @param speech - Name of the speech whose document should be shown
   */
  const handleOpenSpeechPanel = (speech: string) => {
    onPersonalFileClose?.()
    if (state.speechPanelOpen && state.selectedSpeech === speech) {
      state.setSpeechPanelOpen(false)
    } else {
      flowHandlers.selectSpeech(speech, state.setSpeechPanelOpen, state.setSelectedSpeech)
    }
  }

  /**
   * Close the speech document panel.
   */
  const handleCloseSpeechPanel = () => {
    state.setSpeechPanelOpen(false)
  }

  // ============================================================================
  // Split Mode Handlers
  // ============================================================================

  /**
   * Toggle between showing one active speech and both speeches side-by-side.
   */
  const handleToggleLayoutMode = () => {
    state.setSinglePaneMode(!state.singlePaneMode)
  }

  // ============================================================================
  // Computed Values
  // ============================================================================

  /** Currently selected flow, or null if none is selected. */
  const currentFlow = flows[selected] || null

  /** Round the currently open flow belongs to, if any. */
  const currentRound = currentFlow?.roundId ? rounds.find((r) => r.id === currentFlow.roundId) : undefined

  /** Markdown content of the currently open speech document. */
  const speechContent = currentFlow?.speechDocs?.[state.selectedSpeech] || ""

  /** Speech name displayed in the left split pane. */
  const leftSpeech = splitHandlers.getLeftSpeech()

  /** Speech name displayed in the right split pane. */
  const rightSpeech = splitHandlers.getRightSpeech()

  /** Content of the left split pane's speech document. */
  const leftContent = currentFlow?.speechDocs?.[leftSpeech] || ""

  /** Content of the right split pane's speech document. */
  const rightContent = currentFlow?.speechDocs?.[rightSpeech] || ""

  // The app dock's sidebar button (mobile) asks whichever route owns its
  // sidebar to open it; this workspace's is the Sheet below.
  const { isMobile, setMobileMenuOpen } = state
  useEffect(() => {
    if (!isMobile) return
    const open = () => setMobileMenuOpen(true)
    window.addEventListener("debate:open-sidebar", open)
    return () => window.removeEventListener("debate:open-sidebar", open)
  }, [isMobile, setMobileMenuOpen])

  // Both panes are only shown side-by-side on desktop, outside single-pane
  // mode — every other layout collapses to just the left speech, so that's
  // the one whose timer/controls bar belongs in the sidebar.
  const showBothPanes = state.splitMode && !state.isMobile && !state.singlePaneMode
  const selectedIsRight = showBothPanes && activeSplitSide === "right"

  /** Name of the speech whose timer/controls bar the sidebar shows. */
  const selectedSpeech = selectedIsRight ? rightSpeech : leftSpeech
  const selectedViewMode = selectedIsRight ? state.splitViewMode2 : state.splitViewMode1
  const selectedQuoteView = selectedIsRight ? state.splitQuoteView2 : state.splitQuoteView1
  const onSelectedViewModeChange = selectedIsRight ? state.setSplitViewMode2 : state.setSplitViewMode1
  const onSelectedQuoteViewToggle = selectedIsRight
    ? () => state.setSplitQuoteView2(!state.splitQuoteView2)
    : () => state.setSplitQuoteView1(!state.splitQuoteView1)

  // Recording status for the speech the global topbar's menu currently targets.
  const { hasRecording: selectedSpeechHasRecording, deleteRecording: deleteSelectedSpeechRecording } =
    useSpeechRecordingStatus(selectedSpeech, currentRound ? String(currentRound.id) : undefined)

  /** Round the sidebar shows a timer for — when set, the recording menu lives under its speech there. */
  const sidebarRound = selectSidebarRound(rounds, currentFlow)

  /** Whether the speech view controls sit in the round sidebar (desktop with a round) rather than the topbar. */
  const viewControlsInSidebar = !state.isMobile && !!sidebarRound

  /** The viewer's emails — signed-in account plus the locally saved "My Team" profile. */
  const [teamProfile] = useState(getMyTeamProfile)
  const viewerEmails = [viewerEmail, teamProfile.email1]

  /** The judge's "Tell the debater to be more clear" — null unless the viewer judges this round. */
  const requestClarity = useClarityRequests({
    inRoom: !!roomId,
    round: currentRound,
    viewerEmails,
    speeches: timerState.debateStyle.timerSpeeches,
    isSpeechTimerRunning: (speechName) => timerState.perSpeechTimerStates[speechName]?.state.name === "running",
    send: sendClarityRequest,
  })

  /** Live stream: broadcast this viewer's speeches when the round is live (Round Editor → Live stream). */
  const liveBroadcast = useLiveRoundBroadcast({
    round: currentRound,
    viewerEmails,
    viewerName,
    speeches: timerState.debateStyle.timerSpeeches,
  })

  /** Make a speech clicked in the sidebar's round group the active one. */
  const handleSelectSpeech = (speechName: string) => {
    onPersonalFileClose?.()
    const side = splitHandlers.showSpeech(speechName, showBothPanes)
    if (side) setActiveSplitSide(side)
  }

  const speechViewControls = (
    <SpeechViewControls
      speechName={selectedSpeech}
      viewMode={selectedViewMode}
      quoteView={selectedQuoteView}
      onViewModeChange={onSelectedViewModeChange}
      onQuoteViewToggle={onSelectedQuoteViewToggle}
      layoutMode={state.singlePaneMode ? "single" : "split"}
      onToggleLayoutMode={handleToggleLayoutMode}
      onOpenSpeechPanel={handleOpenSpeechPanel}
    />
  )

  /** Emails the global topbar's recording menu's "Share with Opponents" notifies. */
  const selectedSpeechShareEmails = getRoundRecordingShareEmails(currentRound)
  const roundRecording = useMemo(
    () => ({
      ...roundRecordingFor(currentRound, timerState.debateStyle.timerSpeeches),
      loadSpeechDoc: loadRoundSpeechDoc,
    }),
    [currentRound, timerState.debateStyle.timerSpeeches],
  )

  /** Reset the selected speech's timer to its default length. */
  const handleResetSpeechTime = () => {
    const entry = timerState.getSpeechTimerState(selectedSpeech)
    timerState.setSpeechTimerState(selectedSpeech, { time: entry.resetTime, state: { name: "paused" } })
  }

  /** Switch the selected speech's timer to a 3-minute Cross-X. */
  const handleSwitchToCrossX = () => {
    const crossXTime = 3 * 60 * 1000
    timerState.setSpeechTimerState(selectedSpeech, { time: crossXTime, resetTime: crossXTime, state: { name: "paused" } })
  }

  // Update document.title with timer countdown while a timer is running
  useEffect(() => {
    if (!timerState.activeTimer) {
      document.title = "Debate AI"
      return
    }

    const { label, totalTime, startTime } = timerState.activeTimer

    const update = () => {
      const elapsed = Date.now() - startTime
      const remaining = Math.max(0, totalTime - elapsed)
      const m = Math.floor(remaining / 60000)
      const s = Math.floor((remaining % 60000) / 1000)
      const timeStr = `${m}:${s.toString().padStart(2, "0")}`

      let title = `${timeStr} ${label}`

      const round = currentRound

      if (round) {
        const parts: string[] = []
        if (round.tournamentName || round.roundLevel) {
          parts.push([round.tournamentName, round.roundLevel].filter(Boolean).join(" "))
        }
        const formatTeam = (debaters: [string, string], schools?: [string, string]) => {
          const initials = debaters
            .filter(Boolean)
            .map((d) => {
              const tokens = d.trim().split(/\s+/)
              return tokens[tokens.length - 1]?.[0]?.toUpperCase() || ""
            })
            .join("")
          const school = schools?.[0] || ""
          return [school, initials].filter(Boolean).join(" ")
        }
        const affTeam = formatTeam(round.debaters.aff, round.schools?.aff)
        const negTeam = formatTeam(round.debaters.neg, round.schools?.neg)
        if (affTeam || negTeam) {
          parts.push(`${affTeam} v ${negTeam}`)
        }
        if (parts.length) {
          title += ` - ${parts.join(" - ")}`
        }
      }

      document.title = title
    }

    update()
    const id = setInterval(update, 1000)
    return () => {
      clearInterval(id)
      document.title = "Debate AI"
    }
  }, [timerState.activeTimer, currentFlow?.roundId, rounds])

  /** Reset both prep timers to the current debate style's default. */
  const handleResetPrepTimers = () => {
    const prepTime = timerState.debateStyle.prepTime
    if (prepTime) {
      timerState.setPrepState({
        resetTime: prepTime * 60 * 1000,
        time: prepTime * 60 * 1000,
        state: { name: "paused" },
      })
      timerState.setPrepSecondaryState({
        resetTime: prepTime * 60 * 1000,
        time: prepTime * 60 * 1000,
        state: { name: "paused" },
      })
    }
  }

  // Navigation between speeches — single-speech stepping on mobile/single-pane,
  // pair-at-a-time stepping when both split panels are shown side-by-side.
  const canNavigatePrev = splitHandlers.canNavigatePrev
  const canNavigateNext = state.isMobile || state.singlePaneMode ? splitHandlers.canNavigateNextSingle : splitHandlers.canNavigateNext
  const onNavigatePrev = state.isMobile || state.singlePaneMode ? splitHandlers.handlePreviousSingle : splitHandlers.handlePreviousSpeeches
  const onNavigateNext = state.isMobile || state.singlePaneMode ? splitHandlers.handleNextSingle : splitHandlers.handleNextSpeeches

  /**
   * Whether the start screen replaces the flow grid. Shown whenever the page
   * has no flow open — the first visit (nothing loaded from `flows` yet), and
   * any later landing where every flow was deleted.
   */
  const showStartScreen = !ebbActive && !currentFlow

  /**
   * The main content area containing the resizable flow and speech panels.
   * Rendered for both desktop and mobile layouts. When the pinned ebb Flow
   * tab is active, this area hosts ebb's own self-contained editor instead
   * — it owns its own document tree, grid, and dialogs, so none of the
   * flow-specific split/speech-panel machinery below applies to it.
   */
  const mainContentArea = personalFileView ? (
    <div className="h-full p-2" data-testid="fiat-personal-file">
      <div className="h-full w-full rounded-lg border border-border overflow-hidden">{personalFileView}</div>
    </div>
  ) : ebbActive ? (
    <div className="h-full p-2">
      <div className="h-full w-full rounded-lg border border-border overflow-hidden">
        <EbbFlowEmbed
          className="h-full w-full"
          pendingAction={ebbPendingAction}
          onPendingActionHandled={() => setEbbPendingAction(null)}
        />
      </div>
    </div>
  ) : showStartScreen ? (
    <div className="h-full p-2">
      <DebateStartPanel
        rounds={rounds}
        history={recentHistory}
        pinnedIds={pinnedIds}
        featuredRounds={FEATURED_ROUNDS}
        loadingFeaturedKey={loadingFeaturedKey}
        featuredError={featuredError}
        onOpenFeatured={(featured) => void handleOpenFeatured(featured)}
        onOpenRound={handleOpenRound}
        onOpenHistoryEntry={handleOpenRecentFlow}
        onTogglePin={handleTogglePin}
        onCreateFlow={handleAddFlow}
        onCreateRound={() => handleEditRound()}
        onOpenHistory={handleOpenHistory}
        headerActions={startScreenActions}
      />
    </div>
  ) : (
    <div className="h-full flex flex-col overflow-hidden p-2">
      {/* Resizable Panels */}
      <ResizablePanelGroup
        orientation="horizontal"
        className="flex-1 rounded-lg border border-border overflow-hidden"
      >
        {/* Main Flow/Split Panel */}
        <ResizablePanel defaultSize={state.speechPanelOpen ? 60 : 100} minSize={30}>
          <FlowMainContent
            currentFlow={currentFlow}
            splitMode={state.splitMode}
            isMobile={state.isMobile}
            singlePaneMode={state.singlePaneMode}
            leftSpeech={leftSpeech}
            rightSpeech={rightSpeech}
            splitWidth={state.splitWidth}
            leftContent={leftContent}
            rightContent={rightContent}
            onUpdateLeftSpeech={splitHandlers.handleUpdateLeftSpeech}
            onUpdateRightSpeech={splitHandlers.handleUpdateRightSpeech}
            activeSplitSide={activeSplitSide}
            onActiveSplitSideChange={setActiveSplitSide}
            onMouseDown={() => {
              const handleMouseMove = (e: MouseEvent) => {
                const container = (e.target as HTMLElement).closest(".split-container")
                if (!container) return
                const rect = container.getBoundingClientRect()
                const newWidth = ((e.clientX - rect.left) / rect.width) * 100
                state.setSplitWidth(Math.max(20, Math.min(80, newWidth)))
              }

              const handleMouseUp = () => {
                document.removeEventListener("mousemove", handleMouseMove)
                document.removeEventListener("mouseup", handleMouseUp)
              }

              document.addEventListener("mousemove", handleMouseMove)
              document.addEventListener("mouseup", handleMouseUp)
            }}
          />
        </ResizablePanel>

        {/* Speech Document Panel */}
        {state.speechPanelOpen && !state.splitMode && (
          <>
            <ResizableHandle withHandle />
            <ResizablePanel defaultSize={40} minSize={20}>
              <SpeechDocPanel
                selectedSpeech={state.selectedSpeech}
                viewMode={state.speechPanelViewMode}
                quoteView={state.speechPanelQuoteView}
                content={speechContent}
                currentFlow={currentFlow}
                onClose={handleCloseSpeechPanel}
                onUpdateContent={speechHandlers.handleUpdateSpeechDoc}
                onViewModeChange={state.setSpeechPanelViewMode}
                onQuoteViewToggle={() => state.setSpeechPanelQuoteView(!state.speechPanelQuoteView)}
                onShareSpeech={handleShareSpeechWithHeadings}
              />
            </ResizablePanel>
          </>
        )}
      </ResizablePanelGroup>
    </div>
  )

  // ============================================================================
  // Render
  // ============================================================================
  // Hold the start screen / flow grid until IndexedDB hydration finishes (and
  // while a `?affDoc=&negDoc=` full-debate open is still in flight) so the
  // page never flashes empty featured/history lists before real data lands.
  if (!storedFlowsLoaded || loadingFullDebate) {
    return loadingFallback ?? <DebatePageLoadingFallback />
  }

  return (
    <ClarityRequestProvider value={requestClarity}>
    <div className="h-screen w-full flex flex-col overflow-hidden">
      <LiveOnAirBadge state={liveBroadcast} />
      {/* Global speech controls — quote view, view mode, layout, recording
          menu, and open-speech-doc, formerly duplicated inside each speech's
          own header bar. */}
      <SpeechControlsTopBar
        speechName={selectedSpeech}
        viewMode={selectedViewMode}
        quoteView={selectedQuoteView}
        onViewModeChange={onSelectedViewModeChange}
        onQuoteViewToggle={onSelectedQuoteViewToggle}
        layoutMode={state.singlePaneMode ? "single" : "split"}
        onToggleLayoutMode={handleToggleLayoutMode}
        onOpenSpeechPanel={handleOpenSpeechPanel}
        micDeviceId={micDeviceId}
        onMicDeviceChange={setMicDeviceId}
        recordingEnabled={recordingEnabled}
        onRecordingEnabledChange={setRecordingEnabled}
        onResetSpeechTime={handleResetSpeechTime}
        onSwitchToCrossX={handleSwitchToCrossX}
        onResetPrepTimers={handleResetPrepTimers}
        hasRecording={selectedSpeechHasRecording}
        onDeleteRecording={deleteSelectedSpeechRecording}
        recordingKey={selectedSpeechHasRecording ? speechRecordingKey(selectedSpeech, currentRound ? String(currentRound.id) : undefined) : undefined}
        participantEmails={selectedSpeechShareEmails}
        roundRecording={roundRecording}
        showRecordingMenu={state.isMobile || !sidebarRound}
        showViewControls={!viewControlsInSidebar}
        leadingActions={roundWorkspaceActions(roundActions, { ebbActive, hasOpenFlow: Boolean(currentFlow) })}
      />
      {/* Main Layout */}
      <div className="flex-1 overflow-hidden">
        {!state.isMobile ? (
          <ResizablePanelGroup orientation="horizontal" className="h-full w-full">
            <ResizablePanel defaultSize={20} minSize={8}>
              <FlowPageSidebar
                flows={flows}
                selected={selected}
                rounds={rounds}
                currentFlow={currentFlow}
                isMobile={false}
                onSelectFlow={handleSelectFlow}
                onAddFlow={handleAddFlow}
                onRenameFlow={handleRenameFlow}
                onArchiveFlow={handleArchiveFlow}
                onDeleteFlow={handleDeleteFlow}
                onOpenHistory={handleOpenHistory}
                onEditRound={handleEditRound}
                ebbActive={ebbActive}
                onSelectEbb={() => {
                  onPersonalFileClose?.()
                  setEbbActive(true)
                }}
                onEbbToolAction={handleEbbToolAction}
                timerState={timerState}
                selectedSpeech={selectedSpeech}
                onResetPrepTimers={handleResetPrepTimers}
                canNavigatePrev={canNavigatePrev}
                canNavigateNext={canNavigateNext}
                onNavigatePrev={onNavigatePrev}
                onNavigateNext={onNavigateNext}
                micDeviceId={micDeviceId}
                onMicDeviceChange={setMicDeviceId}
                recordingEnabled={recordingEnabled}
                onRecordingEnabledChange={setRecordingEnabled}
                receivedHeadings={receivedHeadings}
                remoteTimers={remoteTimers}
                speechViewControls={speechViewControls}
                onSelectSpeech={handleSelectSpeech}
                viewerEmails={viewerEmails}
                viewerName={viewerName}
                personalFilesPanel={personalFilesPanel}
              />
            </ResizablePanel>
            <ResizableHandle withHandle />
            <ResizablePanel defaultSize={80}>
              {mainContentArea}
            </ResizablePanel>
          </ResizablePanelGroup>
        ) : (
          <>
            {/* Mobile Sidebar (Sheet) */}
            <Sheet open={state.mobileMenuOpen} onOpenChange={state.setMobileMenuOpen}>
              <SheetContent side="left" className="w-64 p-0">
                <FlowPageSidebar
                  flows={flows}
                  selected={selected}
                  rounds={rounds}
                  currentFlow={currentFlow}
                  isMobile={true}
                  onSelectFlow={handleSelectFlow}
                  onAddFlow={handleAddFlow}
                  onRenameFlow={handleRenameFlow}
                  onArchiveFlow={handleArchiveFlow}
                  onDeleteFlow={handleDeleteFlow}
                  onOpenHistory={handleOpenHistory}
                  onEditRound={handleEditRound}
                  ebbActive={ebbActive}
                  onSelectEbb={() => {
                    onPersonalFileClose?.()
                    setEbbActive(true)
                  }}
                  onEbbToolAction={handleEbbToolAction}
                  onCloseMobileMenu={() => state.setMobileMenuOpen(false)}
                  timerState={timerState}
                  selectedSpeech={selectedSpeech}
                  onResetPrepTimers={handleResetPrepTimers}
                  canNavigatePrev={canNavigatePrev}
                  canNavigateNext={canNavigateNext}
                  onNavigatePrev={onNavigatePrev}
                  onNavigateNext={onNavigateNext}
                  micDeviceId={micDeviceId}
                  onMicDeviceChange={setMicDeviceId}
                  recordingEnabled={recordingEnabled}
                  onRecordingEnabledChange={setRecordingEnabled}
                  receivedHeadings={receivedHeadings}
                  remoteTimers={remoteTimers}
                  onSelectSpeech={handleSelectSpeech}
                  viewerEmails={viewerEmails}
                  viewerName={viewerName}
                  personalFilesPanel={personalFilesPanel}
                />
              </SheetContent>
            </Sheet>
            {mainContentArea}
          </>
        )}
      </div>

      {/* Dialogs */}
      <FlowHistoryDialog
        open={state.historyDialogOpen}
        onOpenChange={state.setHistoryDialogOpen}
        onEditRound={handleEditRound}
        onCreateRound={() => handleEditRound()}
        onFlowOpened={() => {
          onPersonalFileClose?.()
          setEbbActive(false)
        }}
      />

      <RoundEditorDialog
        open={state.roundDialogOpen}
        onOpenChange={state.setRoundDialogOpen}
        roundId={state.editingRoundId}
      />
    </div>
    </ClarityRequestProvider>
  )
}
