/**
 * @fileoverview Sidebar for flow navigation and controls
 * @module components/debate/flow/layout/FlowPageSidebar
 */

import type React from "react"
import { Plus, Clock, Users, Workflow, FileText, Timer } from "lucide-react"
import { Button } from "../ui/primitives/button"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../ui/primitives/tooltip"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../ui/primitives/collapsible"
import type { EbbFlowToolAction } from "@debate-ai/flow-ebb"
import { EbbFlowToolsMenu } from "./EbbFlowToolsMenu"
import { FlowToolsMenu } from "./FlowToolsMenu"
import { LiveRoundGroup } from "./LiveRoundGroup"
import { WebcamRoomPanel } from "../webcam/WebcamRoomPanel"
import { RoundTimerPanel } from "./RoundTimerPanel"
import { OpenTabsGroup } from "./OpenTabsGroup"
import { RemoteSpeechDocHeadings } from "./RemoteSpeechDocHeadings"
import { RemoteTimerDisplay } from "./RemoteTimerDisplay"
import { SidebarSectionsMenu } from "./SidebarSectionsMenu"
import { useSidebarSections } from "../hooks/useSidebarSections"
import { selectSidebarRound } from "../utils/sidebar-round"
import type { Flow, Round } from "../types/flow"
import type { SpeechTimerEntry } from "../hooks/useTimerState"
import type { TimerState, SpeechTimerState, DebateStyle } from "@debate-ai/timer/src/types"
import type { RemoteSpeechDocHeadings as RemoteSpeechDocHeadingsType } from "../hooks/useSpeechDocHeadings"
import type { RemoteTimerState } from "../hooks/useTimerSync"

/** Props for the FlowPageSidebar component. */
interface FlowPageSidebarProps {
  /** Full list of flows to display as tabs. */
  flows: Flow[]
  /** Index of the currently selected flow. */
  selected: number
  /** All rounds available for the current session; the one matching the
   *  active flow's `roundId` is the round whose timers the sidebar shows. */
  rounds: Round[]
  /** The currently active flow, or null if none is selected. */
  currentFlow: Flow | null
  /** Whether the sidebar is being rendered on a mobile device. */
  isMobile: boolean
  /** Handler called when the user selects a flow tab. */
  onSelectFlow: (index: number) => void
  /** Handler called when the user adds a new flow. */
  onAddFlow: () => void
  /** Handler called when the user renames a flow. */
  onRenameFlow: (index: number, newName: string) => void
  /** Handler called when the user archives a flow. */
  onArchiveFlow: (index: number) => void
  /** Handler called when the user deletes a flow. */
  onDeleteFlow: (index: number) => void
  /** Handler called when the user opens the flow history dialog. */
  onOpenHistory: () => void
  /** Handler called when the user opens the round editor for a given round. */
  onEditRound: (roundId?: number) => void
  /** Whether the pinned ebb Flow tab is the active document. */
  ebbActive: boolean
  /** Handler called when the user selects the pinned ebb Flow tab. */
  onSelectEbb: () => void
  /** Handler called when an "ebb Flow tools" menu item is chosen — switches
   *  to the ebb tab (if it isn't active already) and queues the action for
   *  it to run once mounted. */
  onEbbToolAction: (action: EbbFlowToolAction) => void
  /** Optional handler called when the mobile menu overlay should be dismissed. */
  onCloseMobileMenu?: () => void
  /** Timer state props, passed through to the live round group and its per-speech timers. */
  timerState: {
    debateStyle: DebateStyle
    speechState: SpeechTimerState
    setSpeechState: React.Dispatch<React.SetStateAction<SpeechTimerState>>
    prepState: TimerState | null
    setPrepState: React.Dispatch<React.SetStateAction<TimerState | null>>
    prepSecondaryState: TimerState | null
    setPrepSecondaryState: React.Dispatch<React.SetStateAction<TimerState | null>>
    getSpeechTimerState: (speechName: string) => SpeechTimerEntry
    setSpeechTimerState: (speechName: string, updates: Partial<SpeechTimerEntry>) => void
  }
  /** Name of the speech currently open in the main content area — the only
   *  one whose full timer/controls bar is shown in the live round group. */
  selectedSpeech: string
  /** Callback to reset prep timers to their defaults. */
  onResetPrepTimers?: () => void
  /** Whether backward speech navigation is available. */
  canNavigatePrev?: boolean
  /** Whether forward speech navigation is available. */
  canNavigateNext?: boolean
  /** Handler called when the user navigates to the previous speech. */
  onNavigatePrev?: () => void
  /** Handler called when the user navigates to the next speech. */
  onNavigateNext?: () => void
  /** Selected microphone device ID, shared with the global speech controls topbar. */
  micDeviceId?: string
  /** Callback when the microphone device changes. */
  onMicDeviceChange?: (deviceId: string | undefined) => void
  /** Whether recording is enabled, shared with the global speech controls topbar. */
  recordingEnabled?: boolean
  /** Callback when the recording-enabled flag changes. */
  onRecordingEnabledChange?: (enabled: boolean) => void
  /** Remote speech document headings received from other room participants. */
  receivedHeadings?: RemoteSpeechDocHeadingsType[]
  /** Remote timer states received from other room participants. */
  remoteTimers?: RemoteTimerState[]
  /** The selected speech's view controls, shown in the round group above its speeches. */
  speechViewControls?: React.ReactNode
  /** Makes a speech the active one when it's clicked in the round group. */
  onSelectSpeech?: (speechName: string) => void
  /** The viewer's email(s), so the round group can highlight their speeches. */
  viewerEmails?: readonly (string | null | undefined)[]
  /** The viewer's display name, so the Cameras room can find their seat on the invite. */
  viewerName?: string | null
  /**
   * The "My Personal Documents" section, drawn last (below Open tabs) while its
   * "Sidebar sections" toggle is on. Supplied by the host app: the tree is the
   * research cards sidebar's own (`@debate-ai/reason-docs`), which this package
   * can't import without a package cycle. Omitted, the section draws nothing.
   */
  personalFilesPanel?: React.ReactNode
}

/**
 * Sidebar panel containing quick action buttons, the selected round's group
 * — its prep timers and the timer/controls bar for the speech in view, the
 * app's only round-timer surface now that the dock has no Timer button — the
 * collapsible circular Timer (which pops out), the Cameras room, and a
 * collapsible list of open tabs, then the host's personal files tree last.
 * The "Sidebar sections" menu in the
 * quick-action row shows or hides each of those (saved per device).
 *
 * @param props - Component props.
 * @param props.flows - Array of all flows; sorted internally (active first, then archived).
 * @param props.selected - Index of the currently active flow, used to highlight the matching tab.
 * @param props.rounds - Every round in the session; searched for the selected round (the active flow's), falling back to the live one.
 * @param props.currentFlow - Active flow; used to determine whether Edit Round is available.
 * @param props.isMobile - When true, selecting a flow also closes the mobile menu overlay.
 * @param props.onSelectFlow - Callback invoked with the flow index when a tab is clicked.
 * @param props.onAddFlow - Callback invoked when the Add Flow button is clicked.
 * @param props.onRenameFlow - Callback invoked with the flow index and new name when a tab is renamed.
 * @param props.onArchiveFlow - Callback invoked with the flow index when a tab is archived.
 * @param props.onDeleteFlow - Callback invoked with the flow index when a tab is deleted.
 * @param props.onOpenHistory - Callback invoked when the Flow History button is clicked.
 * @param props.onEditRound - Callback invoked with the round ID when the Edit Round button is clicked.
 * @param props.onCloseMobileMenu - Optional callback to close the mobile menu after a flow is selected.
 * @returns A sidebar with quick actions, a live round group, and open tabs.
 */
export function FlowPageSidebar({
  flows,
  selected,
  rounds,
  currentFlow,
  isMobile,
  onSelectFlow,
  onAddFlow,
  onRenameFlow,
  onArchiveFlow,
  onDeleteFlow,
  onOpenHistory,
  onEditRound,
  ebbActive,
  onSelectEbb,
  onEbbToolAction,
  onCloseMobileMenu,
  timerState,
  selectedSpeech,
  onResetPrepTimers,
  canNavigatePrev,
  canNavigateNext,
  onNavigatePrev,
  onNavigateNext,
  micDeviceId,
  onMicDeviceChange,
  recordingEnabled,
  onRecordingEnabledChange,
  receivedHeadings = [],
  remoteTimers = [],
  speechViewControls,
  onSelectSpeech,
  viewerEmails,
  viewerName,
  personalFilesPanel,
}: FlowPageSidebarProps) {
  /**
   * Select a flow tab and close the mobile menu when applicable.
   *
   * @param index - Index of the selected flow.
   */
  const handleSelectFlow = (index: number) => {
    onSelectFlow(index)
    if (isMobile && onCloseMobileMenu) {
      onCloseMobileMenu()
    }
  }

  /**
   * Select the pinned ebb Flow tab and close the mobile menu when applicable.
   */
  const handleSelectEbb = () => {
    onSelectEbb()
    if (isMobile && onCloseMobileMenu) {
      onCloseMobileMenu()
    }
  }

  // The round whose timers the sidebar shows: the one the active flow tab
  // belongs to, falling back to the live round — see `selectSidebarRound`.
  const selectedRound = selectSidebarRound(rounds, currentFlow)
  const { sections, setSection, resetSections } = useSidebarSections()

  return (
    <div className="mt-[50px]  bg-[var(--background)] w-full h-full md:h-[var(--main-height)] rounded-[var(--border-radius)] p-[var(--padding)] flex flex-col box-border">
      {/* Quick action buttons */}
      <div className="h-auto pb-[var(--padding)] grid grid-cols-5 gap-0.5">
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onOpenHistory}>
                <Clock className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <p>Flow History</p>
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => onEditRound(currentFlow?.roundId)}
              >
                <Users className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <p>{currentFlow?.roundId ? "Edit Round" : "New Round"}</p>
            </TooltipContent>
          </Tooltip>

          <FlowToolsMenu currentFlow={currentFlow} />
          <EbbFlowToolsMenu onAction={onEbbToolAction} />
          <SidebarSectionsMenu
            sections={sections}
            onChange={setSection}
            onReset={resetSections}
            currentSpeechName={selectedSpeech}
          />
        </TooltipProvider>
      </div>

      {selectedRound && sections.speeches && (
        <LiveRoundGroup
          round={selectedRound}
          isLive={selectedRound.status === "active"}
          isMobile={isMobile}
          debateStyle={timerState.debateStyle}
          getSpeechTimerState={timerState.getSpeechTimerState}
          setSpeechTimerState={timerState.setSpeechTimerState}
          setSpeechState={timerState.setSpeechState}
          prepState={timerState.prepState}
          setPrepState={timerState.setPrepState}
          prepSecondaryState={timerState.prepSecondaryState}
          setPrepSecondaryState={timerState.setPrepSecondaryState}
          selectedSpeech={selectedSpeech}
          onResetPrepTimers={onResetPrepTimers}
          canNavigatePrev={canNavigatePrev}
          canNavigateNext={canNavigateNext}
          onNavigatePrev={onNavigatePrev}
          onNavigateNext={onNavigateNext}
          micDeviceId={micDeviceId}
          onMicDeviceChange={onMicDeviceChange}
          recordingEnabled={recordingEnabled}
          onRecordingEnabledChange={onRecordingEnabledChange}
          viewControls={speechViewControls}
          onSelectSpeech={onSelectSpeech}
          viewerEmails={viewerEmails}
        />
      )}

      {/* The circular progress timer, with a pop-out. */}
      {selectedRound && sections.timer && (
        <RoundTimerPanel
          debateStyle={timerState.debateStyle}
          selectedSpeech={selectedSpeech}
          getSpeechTimerState={timerState.getSpeechTimerState}
          setSpeechTimerState={timerState.setSpeechTimerState}
          prepState={timerState.prepState}
          setPrepState={timerState.setPrepState}
          prepSecondaryState={timerState.prepSecondaryState}
          setPrepSecondaryState={timerState.setPrepSecondaryState}
        />
      )}

      {/* Webcams for the round's speeches — a small P2P video room. */}
      {selectedRound && sections.cameras && <WebcamRoomPanel round={selectedRound} viewerEmails={viewerEmails} viewerName={viewerName} />}

      {/* Remote Speech Document Headings */}
      {sections.shared && (receivedHeadings.length > 0 || remoteTimers.length > 0) && (
        <div className="border-t border-border pt-3 mt-3 space-y-3">
          {receivedHeadings.length > 0 && (
            <Collapsible className="w-full">
              <CollapsibleTrigger className="w-full justify-start gap-2 px-2 py-1.5 text-sm font-medium hover:bg-accent rounded transition-colors">
                <FileText className="h-4 w-4" />
                <span>Shared Speech Doc Headings</span>
                <span className="ml-auto text-xs px-1.5 py-0.5 bg-muted rounded">
                  {receivedHeadings.length}
                </span>
              </CollapsibleTrigger>
              <CollapsibleContent className="pt-2">
                <RemoteSpeechDocHeadings headings={receivedHeadings} />
              </CollapsibleContent>
            </Collapsible>
          )}

          {remoteTimers.length > 0 && (
            <Collapsible className="w-full">
              <CollapsibleTrigger className="w-full justify-start gap-2 px-2 py-1.5 text-sm font-medium hover:bg-accent rounded transition-colors">
                <Timer className="h-4 w-4" />
                <span>Remote Timers</span>
                <span className="ml-auto text-xs px-1.5 py-0.5 bg-muted rounded">
                  {remoteTimers.length}
                </span>
              </CollapsibleTrigger>
              <CollapsibleContent className="pt-2">
                <RemoteTimerDisplay timers={remoteTimers} currentSpeechName={selectedSpeech} />
              </CollapsibleContent>
            </Collapsible>
          )}
        </div>
      )}

      {sections.tabs && (
        <OpenTabsGroup
          flows={flows}
          selected={selected}
          onSelectFlow={handleSelectFlow}
          onAddFlow={onAddFlow}
          onRenameFlow={onRenameFlow}
          onArchiveFlow={onArchiveFlow}
          onDeleteFlow={onDeleteFlow}
          ebbActive={ebbActive}
          onSelectEbb={handleSelectEbb}
        />
      )}

      {/* Last on purpose: the files tree is the one section that can grow tall. */}
      {sections.files && personalFilesPanel && (
        <div className="border-t border-border pt-3 mt-3 shrink-0" data-testid="sidebar-personal-files">
          {personalFilesPanel}
        </div>
      )}
    </div>
  )
}
