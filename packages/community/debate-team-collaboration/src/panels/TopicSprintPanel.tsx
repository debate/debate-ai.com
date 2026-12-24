/**
 * @fileoverview Team collaboration mode — UI over `lib/team-collaboration-mode.ts`
 * with sprint notes read from and written to `state/sprintNotes.ts`.
 *
 * One topic sprint in a single view: the quest board, the routing for the
 * topic's gaps, per-contributor progress and the shared note wall.
 *
 * Also subscribes to the browser's `storage` event via `state/live-update.ts`'s
 * `isTopicSprintLiveUpdateStorageEvent`, so a quest, contribution, tracked
 * argument, coverage-report entry, contributor-availability change, routed/
 * completed task, or sprint note recorded in another tab refreshes this
 * panel's board/routing/progress/notes without a manual reload — closing the
 * "Every other localStorage-backed panel in this repo still has no
 * cross-tab live-update mechanism" Known gap noted in `shared-flow-sync.md`,
 * for this panel.
 *
 * An optional `linkedSessionId` (the page's `?sprintSession=<id>`, see
 * `buildSprintSessionOpenHref` in `state/sprintSessions.ts`) lands on one
 * scheduled session: when it belongs to another topic the panel asks the host
 * to switch (`onShowTopic`, once per id), a past session opens the past list,
 * and the row is outlined, marked `aria-current` and scrolled into view once —
 * also when it only arrives with the account merge. An id not on this device
 * gets a `role="status"` note. The id is a plain prop so this package stays
 * free of `next/navigation`.
 *
 * When the account refuses or never gets a cancelled session's delete, an
 * alert in **Scheduled sessions** says so, with **Try again** and **Dismiss**.
 */

"use client";

import type React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Users2 } from "lucide-react";

import {
  EmptyState,
  LabeledField,
  MeterBar,
  PanelRow,
  PanelSection,
  PanelShell,
  Pill,
  StatGrid,
  StatTile,
  SummaryText,
  type PanelTone,
} from "@debate-ai/research-evidence/src/ui/panels/panel-shell";
import { useStoreSnapshot } from "../ui/panels/use-store-snapshot";
import { Button } from "@debate-ai/research-evidence/src/ui/primitives/button";
import { Input } from "@debate-ai/research-evidence/src/ui/primitives/input";
import { Label } from "@debate-ai/research-evidence/src/ui/primitives/label";
import { RadioGroup, RadioGroupItem } from "@debate-ai/research-evidence/src/ui/primitives/radio-group";
import { Textarea } from "@debate-ai/research-evidence/src/ui/primitives/textarea";

import {
  buildTopicSprint,
  buildTopicSprintSummaryText,
  buildSprintRetrospective,
  buildSprintRetrospectiveText,
  clampWhiteboardCoordinate,
  createSprintNote,
  createSprintSession,
  createWhiteboardNote,
  getOpenFollowUps,
  getPastSprintSessions,
  getSessionsForTopic,
  getUpcomingSprintSessions,
  getWhiteboardNotesForTopic,
  nextWhiteboardNoteColor,
  nextWhiteboardNotePosition,
  sprintRetrospectiveFilename,
  WHITEBOARD_NOTE_COLORS,
  type SprintNote,
  type SprintNoteStatus,
  type WhiteboardNote,
  type WhiteboardNoteColor,
} from "../lib/team-collaboration-mode";
import type { QuestContribution, QuestTemplate } from "../lib/daily-quests";
import type { ContributorAvailability } from "@debate-ai/research-evidence/src/lib/research-task-routing";
import type { TrackedTopicAssignment } from "../lib/research-progress";
import type { TopicCoverageReport } from "@debate-ai/research-evidence/src/lib/topic-coverage";
import {
  assignPersistedSprintNote,
  deleteSprintNote,
  listSprintNotes,
  saveSprintNote,
  subscribeSprintNotes,
  updatePersistedSprintNoteStatus,
} from "../state/sprintNotes";
import { useSprintSessionsSync } from "../hooks/useSprintSessionsSync";
import {
  deleteWhiteboardNote,
  listWhiteboardNotes,
  saveWhiteboardNote,
  updatePersistedWhiteboardNotePosition,
} from "../state/sprintWhiteboard";
import {
  readPersistedTopicSprintInputs,
  type PersistedTopicSprintInputs,
} from "../state/topicSprints";
import { getUtcDayKey } from "@debate-ai/research-evidence/src/lib/daily-best-card";
import { isTopicSprintLiveUpdateStorageEvent } from "@debate-ai/research-evidence/src/state/live-update";

/** Everything a topic sprint needs before any persisted store has been read (first render/SSR). */
const EMPTY_SPRINT_INPUTS: PersistedTopicSprintInputs = {
  quests: [],
  contributions: [],
  coverageReport: { tracked: [], untracked: [] },
  contributors: [],
  assignments: [],
  notes: [],
};

const STATUS_TONE: Record<SprintNoteStatus, PanelTone> = {
  open: "info",
  covered: "positive",
  "needs-follow-up": "warning",
};

const STATUSES: SprintNoteStatus[] = ["open", "covered", "needs-follow-up"];

/** Tailwind classes per `WhiteboardNoteColor`, theme-aware via opacity rather than solid fills. */
const WHITEBOARD_NOTE_COLOR_CLASSES: Record<WhiteboardNoteColor, string> = {
  yellow: "bg-yellow-500/15 border-yellow-500/40",
  pink: "bg-pink-500/15 border-pink-500/40",
  blue: "bg-blue-500/15 border-blue-500/40",
  green: "bg-emerald-500/15 border-emerald-500/40",
  purple: "bg-purple-500/15 border-purple-500/40",
};

/**
 * A sticky note's width (`w-40`) and the least of its height kept on show. The
 * board clips what hangs over its edge, so a note stored near the right or
 * bottom edge, or placed on a wider screen, is drawn back inside it.
 */
const NOTE_WIDTH = "10rem";
const NOTE_MIN_VISIBLE_HEIGHT = "6rem";

/** An in-progress sticky note drag; positions are percentages of the board. */
interface NoteDrag {
  id: string;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  moved: boolean;
}

/** Renders a "YYYY-MM-DD" day key as a human-readable UTC calendar date, e.g. "Thu, Sep 10, 2026". */
function formatSprintSessionDay(dayKey: string): string {
  return new Date(`${dayKey}T00:00:00Z`).toLocaleDateString(undefined, {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** Props for {@link TopicSprintPanel}. */
export interface TopicSprintPanelProps {
  /** Topic the sprint is scoped to. */
  topic: string;
  /** Quests offered during the sprint. Defaults to every persisted quest template. */
  quests?: QuestTemplate[];
  /** Contributions counted toward the quests. Defaults to every persisted, timestamped contribution. */
  contributions?: QuestContribution[];
  /** Coverage report for the topic. Defaults to the topic's persisted coverage report. */
  coverageReport?: TopicCoverageReport;
  /** Assignments tracked for the progress board. Defaults to the topic's persisted assignments. */
  assignments?: TrackedTopicAssignment[];
  /** Contributors available for routing. Defaults to persisted profiles. */
  contributors?: ContributorAvailability[];
  /** Notes to show. Defaults to the persisted sprint notes for this topic. */
  notes?: SprintNote[];
  /** Author attributed to notes added here. */
  authorId?: string;
  /** "Now" in epoch ms. */
  now?: number;
  /** Extra classes for the panel. */
  className?: string;
  /** A scheduled session to land on (`?sprintSession=<id>`); blank or missing lands nowhere. */
  linkedSessionId?: string | null;
  /** Switches the host's topic, so a linked session scheduled under another topic can be shown. */
  onShowTopic?: (topic: string) => void;
}

/**
 * A single topic sprint: quests, routing, progress and notes.
 *
 * @param props - See {@link TopicSprintPanelProps}.
 * @returns The topic sprint panel.
 */
export function TopicSprintPanel({
  topic,
  quests,
  contributions,
  coverageReport,
  assignments,
  contributors,
  notes,
  authorId = "me",
  now = Date.now(),
  className,
  linkedSessionId,
  onShowTopic,
}: TopicSprintPanelProps) {
  const { data: persistedNotes, refresh } = useStoreSnapshot<SprintNote[]>(listSprintNotes, []);
  const {
    sessions: persistedSessions,
    synced: sessionsSynced,
    loaded: sessionsLoaded,
    scheduleSession,
    cancelSession,
    failedDeleteCount,
    retryFailedDeletes,
    dismissFailedDeletes,
    refreshSessions,
  } = useSprintSessionsSync();
  const { data: persistedWhiteboardNotes, refresh: refreshWhiteboard } = useStoreSnapshot<WhiteboardNote[]>(
    listWhiteboardNotes,
    [],
  );
  const editable = notes === undefined;
  // The host's contributor id field can be emptied; a note still needs an author.
  const noteAuthorId = authorId.trim() || "me";
  // Sprint Notes edits the same notes and can be on the same page.
  useEffect(() => subscribeSprintNotes(refresh), [refresh]);

  const [noteText, setNoteText] = useState("");
  const [assignTo, setAssignTo] = useState("");
  const [sessionTitle, setSessionTitle] = useState("");
  const [sessionDayKey, setSessionDayKey] = useState("");
  const [showPastSessions, setShowPastSessions] = useState(false);
  const [whiteboardNoteText, setWhiteboardNoteText] = useState("");
  const [whiteboardNoteColor, setWhiteboardNoteColor] = useState<WhiteboardNoteColor>(
    WHITEBOARD_NOTE_COLORS[0],
  );

  // `quests`/`contributions`/`coverageReport`/`assignments`/`contributors` are
  // topic-scoped, so — unlike the mount-only `useStoreSnapshot` reads above —
  // they're re-read whenever `topic` changes, not just once on mount.
  const [persistedInputs, setPersistedInputs] = useState<PersistedTopicSprintInputs>(EMPTY_SPRINT_INPUTS);
  useEffect(() => {
    setPersistedInputs(readPersistedTopicSprintInputs(topic));
  }, [topic]);

  /**
   * Live-update every persisted input when another browser tab adds a quest,
   * submits a contribution, tracks an argument or coverage-report entry,
   * changes contributor availability, routes/completes a task, or logs a
   * sprint note. A `storage` event never fires in the tab that made the
   * write, only in other tabs. Depends on `topic` so a change to it
   * re-registers the listener with a fresh closure rather than re-reading a
   * stale topic's inputs.
   */
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (!isTopicSprintLiveUpdateStorageEvent(event)) return;
      setPersistedInputs(readPersistedTopicSprintInputs(topic));
      refresh();
      refreshSessions();
      refreshWhiteboard();
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [topic, refresh, refreshSessions, refreshWhiteboard]);

  const sprint = useMemo(
    () =>
      buildTopicSprint({
        topic,
        quests: quests ?? persistedInputs.quests,
        contributions: contributions ?? persistedInputs.contributions,
        now,
        coverageReport: coverageReport ?? persistedInputs.coverageReport,
        contributors: contributors ?? persistedInputs.contributors,
        assignments: assignments ?? persistedInputs.assignments,
        notes: notes ?? persistedNotes,
      }),
    [
      topic,
      quests,
      contributions,
      now,
      coverageReport,
      contributors,
      assignments,
      persistedInputs,
      notes,
      persistedNotes,
    ],
  );

  const followUps = useMemo(() => getOpenFollowUps(sprint.notes), [sprint.notes]);
  const questsComplete = sprint.questBoard.filter((quest) => quest.isComplete).length;
  const retrospective = useMemo(() => buildSprintRetrospective(sprint), [sprint]);

  /** Mirrors `ResearchProgressPanel.tsx`'s anchor+Blob download pattern. */
  const downloadRetrospective = () => {
    const text = buildSprintRetrospectiveText(retrospective);
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = url;
    link.download = sprintRetrospectiveFilename(topic);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const addNote = () => {
    if (!noteText.trim()) return;
    saveSprintNote(
      createSprintNote({
        id: `note-${Date.now()}`,
        topic,
        authorId: noteAuthorId,
        text: noteText.trim(),
        createdAt: now,
        ...(assignTo.trim() ? { assignedToId: assignTo.trim() } : {}),
      }),
    );
    setNoteText("");
    refresh();
  };

  // These change the stored note by id rather than saving the rendered copy,
  // which could undo an edit made since, or bring back a removed note.
  const setStatus = (id: string, status: SprintNoteStatus) => {
    updatePersistedSprintNoteStatus(id, status, Date.now());
    refresh();
  };

  const unassign = (id: string) => {
    assignPersistedSprintNote(id, null, Date.now());
    refresh();
  };

  const sessionsForTopic = useMemo(
    () => getSessionsForTopic(persistedSessions, topic),
    [persistedSessions, topic],
  );
  const todayKey = useMemo(() => getUtcDayKey(now), [now]);
  const upcomingSessions = useMemo(
    () => getUpcomingSprintSessions(sessionsForTopic, todayKey),
    [sessionsForTopic, todayKey],
  );
  const pastSessions = useMemo(
    () => getPastSprintSessions(sessionsForTopic, todayKey),
    [sessionsForTopic, todayKey],
  );

  const linkedId = linkedSessionId?.trim() || null;
  const linkedSession = linkedId ? persistedSessions.find((session) => session.id === linkedId) : undefined;
  const linkedOtherTopic = linkedSession !== undefined && linkedSession.topic !== topic;
  const linkedIsPast = linkedSession !== undefined && linkedSession.scheduledDayKey < todayKey;
  const linkedMissing = linkedId !== null && sessionsLoaded && linkedSession === undefined;
  const linkedRowRef = useRef<HTMLDivElement | null>(null);
  const topicSwitchedFor = useRef<string | null>(null);
  const pastOpenedFor = useRef<string | null>(null);
  const scrolledTo = useRef<string | null>(null);

  // Switch to the linked session's topic once per id, so typing another topic
  // afterwards isn't undone.
  useEffect(() => {
    if (!linkedSession || !linkedOtherTopic || !onShowTopic || topicSwitchedFor.current === linkedSession.id) return;
    topicSwitchedFor.current = linkedSession.id;
    onShowTopic(linkedSession.topic);
  }, [linkedSession, linkedOtherTopic, onShowTopic]);

  // Open the past sessions once per id; the user can still hide them again.
  useEffect(() => {
    if (!linkedSession || linkedOtherTopic || !linkedIsPast || pastOpenedFor.current === linkedSession.id) return;
    pastOpenedFor.current = linkedSession.id;
    setShowPastSessions(true);
  }, [linkedSession, linkedOtherTopic, linkedIsPast]);

  const linkedShown = linkedSession !== undefined && !linkedOtherTopic && (!linkedIsPast || showPastSessions);
  useEffect(() => {
    if (!linkedShown || !linkedId || scrolledTo.current === linkedId) return;
    const node = linkedRowRef.current;
    if (!node) return;
    scrolledTo.current = linkedId;
    node.scrollIntoView?.({ block: "center" });
  }, [linkedShown, linkedId]);

  /** Outline, `aria-current` and the scroll ref for the linked session's row. */
  const linkedRowProps = (id: string) =>
    id === linkedId
      ? { ref: linkedRowRef, "aria-current": "true" as const, className: "rounded-lg ring-2 ring-primary" }
      : {};

  const addSession = () => {
    if (!sessionTitle.trim() || !sessionDayKey) return;
    scheduleSession(
      createSprintSession({
        id: `session-${Date.now()}`,
        topic,
        title: sessionTitle.trim(),
        scheduledDayKey: sessionDayKey,
        createdAt: now,
      }),
    );
    setSessionTitle("");
    setSessionDayKey("");
  };

  const removeSession = (id: string) => {
    cancelSession(id);
  };

  const whiteboardNotesForTopic = useMemo(
    () => getWhiteboardNotesForTopic(persistedWhiteboardNotes, topic),
    [persistedWhiteboardNotes, topic],
  );

  const addWhiteboardNote = () => {
    if (!whiteboardNoteText.trim()) return;
    const position = nextWhiteboardNotePosition(whiteboardNotesForTopic);
    saveWhiteboardNote(
      createWhiteboardNote({
        id: `whiteboard-note-${Date.now()}`,
        topic,
        authorId: noteAuthorId,
        text: whiteboardNoteText.trim(),
        color: whiteboardNoteColor,
        createdAt: now,
        x: position.x,
        y: position.y,
      }),
    );
    setWhiteboardNoteText("");
    setWhiteboardNoteColor(nextWhiteboardNoteColor(whiteboardNotesForTopic.length + 1));
    refreshWhiteboard();
  };

  const removeWhiteboardNote = (id: string) => {
    deleteWhiteboardNote(id);
    refreshWhiteboard();
  };

  // Freeform whiteboard dragging: `dragRef` tracks the drag without waiting
  // for a render, `draggingNote` holds the live x/y to draw. The position is
  // saved on pointerup only, and only if the note moved. Notes are
  // `select-none`: pressing on selected text starts the browser's own text
  // drag, which cancels the pointer.
  const boardRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<NoteDrag | null>(null);
  const [draggingNote, setDraggingNote] = useState<{ id: string; x: number; y: number } | null>(null);

  const handleNotePointerDown = (event: React.PointerEvent<HTMLDivElement>, note: WhiteboardNote) => {
    if (!editable || event.button !== 0) return;
    // Capturing the pointer sends its click to the note, so a press on
    // Remove must not start a drag or the button never gets the click.
    if ((event.target as Element).closest("button")) return;
    const current = dragRef.current;
    // A second finger doesn't take over a drag, unless the dragged note is gone.
    if (current && current.pointerId !== event.pointerId && whiteboardNotesForTopic.some((n) => n.id === current.id)) {
      return;
    }
    const board = boardRef.current?.getBoundingClientRect();
    if (!board || board.width === 0 || board.height === 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    // Start from where the note is drawn, which can differ from its stored position.
    const rect = event.currentTarget.getBoundingClientRect();
    const x = clampWhiteboardCoordinate(((rect.left - board.left) / board.width) * 100);
    const y = clampWhiteboardCoordinate(((rect.top - board.top) / board.height) * 100);
    dragRef.current = {
      id: note.id,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startX: x,
      startY: y,
      x,
      y,
      moved: false,
    };
  };

  const handleNotePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const board = boardRef.current?.getBoundingClientRect();
    if (!drag || drag.pointerId !== event.pointerId || !board || board.width === 0 || board.height === 0) return;
    if (event.clientX === drag.startClientX && event.clientY === drag.startClientY && !drag.moved) return;
    // Keep the whole note on the board, so it can always be picked up again.
    const note = event.currentTarget.getBoundingClientRect();
    const place = (start: number, delta: number, noteSize: number, boardSize: number) => {
      const max = Math.max(0, ((boardSize - noteSize) / boardSize) * 100);
      return Math.min(max, clampWhiteboardCoordinate(start + (delta / boardSize) * 100));
    };
    drag.x = place(drag.startX, event.clientX - drag.startClientX, note.width, board.width);
    drag.y = place(drag.startY, event.clientY - drag.startClientY, note.height, board.height);
    drag.moved = true;
    setDraggingNote({ id: drag.id, x: drag.x, y: drag.y });
  };

  const endNoteDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDraggingNote(null);
    if (!drag.moved) return;
    updatePersistedWhiteboardNotePosition(drag.id, drag.x, drag.y);
    refreshWhiteboard();
  };

  /** The browser took the pointer away (a system gesture, say): put the note back. */
  const cancelNoteDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDraggingNote(null);
  };

  return (
    <PanelShell
      title={`Topic Sprint — ${topic}`}
      description="Quests, routing, progress and shared notes for one topic."
      icon={<Users2 className="h-4 w-4" />}
      className={className}
      data-testid="topic-sprint-panel"
    >
      <StatGrid columns={4}>
        <StatTile
          label="Quests complete"
          value={`${questsComplete}/${sprint.questBoard.length}`}
          tone={
            sprint.questBoard.length > 0 && questsComplete === sprint.questBoard.length
              ? "positive"
              : "info"
          }
        />
        <StatTile label="Assigned" value={sprint.routing.assignments.length} />
        <StatTile
          label="Unassigned"
          value={sprint.routing.unassignedTasks.length}
          tone={sprint.routing.unassignedTasks.length > 0 ? "warning" : "neutral"}
        />
        <StatTile
          label="Open follow-ups"
          value={followUps.length}
          tone={followUps.length > 0 ? "warning" : "positive"}
        />
      </StatGrid>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <PanelSection title="Quest board">
          {sprint.questBoard.length === 0 ? (
            <EmptyState title="No quests in this sprint" />
          ) : (
            <div className="flex flex-col gap-2">
              {sprint.questBoard.map((quest) => (
                <MeterBar
                  key={quest.questId}
                  value={quest.completedCount}
                  max={quest.targetCount}
                  tone={quest.isComplete ? "positive" : "info"}
                  label={quest.description}
                  caption={`${quest.completedCount} / ${quest.targetCount}`}
                />
              ))}
            </div>
          )}
        </PanelSection>

        <PanelSection title="Progress board">
          {sprint.progressBoard.length === 0 ? (
            <EmptyState title="No tracked progress" />
          ) : (
            <div className="flex flex-col gap-2">
              {sprint.progressBoard.map((progress) => (
                <MeterBar
                  key={progress.contributorId}
                  value={progress.totalCompletedTasks}
                  max={progress.totalAssignedTasks}
                  tone={progress.overallCompletionRate === 1 ? "positive" : "info"}
                  label={progress.contributorId}
                  caption={`${progress.totalCompletedTasks} / ${progress.totalAssignedTasks}`}
                />
              ))}
            </div>
          )}
        </PanelSection>
      </div>

      <PanelSection title="Sprint notes">
        {sprint.notes.length === 0 ? (
          <EmptyState title="No notes yet" message={editable ? "Add the first note below." : undefined} />
        ) : (
          <div className="flex flex-col gap-2">
            {sprint.notes.map((note) => (
              <PanelRow
                key={note.id}
                title={note.text}
                subtitle={`${note.authorId}${note.assignedToId ? ` → ${note.assignedToId}` : ""}`}
                trailing={<Pill tone={STATUS_TONE[note.status]}>{note.status}</Pill>}
              >
                {editable ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {STATUSES.map((status) => (
                      <Button
                        key={status}
                        variant="ghost"
                        size="sm"
                        disabled={note.status === status}
                        onClick={() => setStatus(note.id, status)}
                      >
                        {status}
                      </Button>
                    ))}
                    {note.assignedToId ? (
                      <Button variant="ghost" size="sm" onClick={() => unassign(note.id)}>
                        Unassign
                      </Button>
                    ) : null}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        deleteSprintNote(note.id);
                        refresh();
                      }}
                    >
                      Remove
                    </Button>
                  </div>
                ) : null}
              </PanelRow>
            ))}
          </div>
        )}

        {editable ? (
          <div className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[2fr_1fr_auto]">
            <LabeledField label="New note">
              <Textarea rows={2} value={noteText} onChange={(e) => setNoteText(e.target.value)} />
            </LabeledField>
            <LabeledField label="Assign to (optional)">
              <Input value={assignTo} onChange={(e) => setAssignTo(e.target.value)} />
            </LabeledField>
            <Button size="sm" onClick={addNote} disabled={!noteText.trim()}>
              Add note
            </Button>
          </div>
        ) : null}
      </PanelSection>

      <PanelSection title="Shared whiteboard">
        {whiteboardNotesForTopic.length === 0 ? (
          <EmptyState
            title="No sticky notes yet"
            message={editable ? "Add the first brainstorming note below." : undefined}
          />
        ) : (
          <>
            {editable ? (
              <p className="text-xs text-muted-foreground">Drag a sticky note to reposition it on the board.</p>
            ) : null}
            <div
              ref={boardRef}
              className="relative h-96 w-full overflow-hidden rounded-md border border-dashed border-muted-foreground/30 bg-muted/10"
              data-testid="whiteboard-note-board"
            >
            {whiteboardNotesForTopic.map((note) => {
              const position = draggingNote && draggingNote.id === note.id ? draggingNote : note;
              return (
                <div
                  key={note.id}
                  data-testid={`whiteboard-note-${note.id}`}
                  className={`absolute flex w-40 flex-col gap-1.5 rounded-md border p-2.5 text-sm shadow-sm ${WHITEBOARD_NOTE_COLOR_CLASSES[note.color]} ${editable ? "cursor-grab touch-none select-none active:cursor-grabbing" : ""} ${draggingNote?.id === note.id ? "z-10" : ""}`}
                  style={{
                    left: `min(${position.x}%, max(0px, 100% - ${NOTE_WIDTH}))`,
                    top: `min(${position.y}%, max(0px, 100% - ${NOTE_MIN_VISIBLE_HEIGHT}))`,
                  }}
                  onPointerDown={(event) => handleNotePointerDown(event, note)}
                  onPointerMove={handleNotePointerMove}
                  onPointerUp={endNoteDrag}
                  onPointerCancel={cancelNoteDrag}
                >
                  <p className="whitespace-pre-wrap break-words">{note.text}</p>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs text-muted-foreground">{note.authorId}</span>
                    {editable ? (
                      <Button variant="ghost" size="sm" onClick={() => removeWhiteboardNote(note.id)}>
                        Remove
                      </Button>
                    ) : null}
                  </div>
                </div>
              );
            })}
            </div>
          </>
        )}

        {editable ? (
          <div className="flex flex-col gap-2">
            <LabeledField label="New sticky note">
              <Textarea
                rows={2}
                value={whiteboardNoteText}
                onChange={(e) => setWhiteboardNoteText(e.target.value)}
              />
            </LabeledField>
            <div className="space-y-1.5">
              <Label>Color</Label>
              <RadioGroup
                value={whiteboardNoteColor}
                onValueChange={(value) => setWhiteboardNoteColor(value as WhiteboardNoteColor)}
                className="flex flex-wrap items-center gap-3"
              >
                {WHITEBOARD_NOTE_COLORS.map((color) => (
                  <div key={color} className="flex items-center gap-1.5">
                    <RadioGroupItem value={color} id={`whiteboard-note-color-${color}`} />
                    <Label htmlFor={`whiteboard-note-color-${color}`} className="font-normal capitalize">
                      {color}
                    </Label>
                  </div>
                ))}
              </RadioGroup>
            </div>
            <Button size="sm" onClick={addWhiteboardNote} disabled={!whiteboardNoteText.trim()}>
              Add sticky note
            </Button>
          </div>
        ) : null}
      </PanelSection>

      <PanelSection
        title="Scheduled sessions"
        description={
          sessionsSynced ? "Synced to your account." : "Sign in to sync sessions across your devices."
        }
      >
        {linkedMissing ? (
          <p role="status" className="border-border text-muted-foreground rounded-md border border-dashed p-3 text-sm">
            That session isn't on this device. It may have been cancelled, or not synced yet.
          </p>
        ) : linkedOtherTopic && !onShowTopic ? (
          <p role="status" className="border-border text-muted-foreground rounded-md border border-dashed p-3 text-sm">
            That session is scheduled under the topic “{linkedSession?.topic}”. Switch to that topic to see it.
          </p>
        ) : null}
        {failedDeleteCount > 0 ? (
          <div
            role="alert"
            className="border-destructive/40 bg-destructive/5 text-destructive flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
          >
            <span>
              {failedDeleteCount === 1
                ? "1 session you removed couldn't be deleted from your account."
                : `${failedDeleteCount} sessions you removed couldn't be deleted from your account.`}{" "}
              We&apos;ll try again the next time you open this page.
            </span>
            <span className="flex gap-1">
              <Button variant="outline" size="sm" onClick={retryFailedDeletes}>
                Try again
              </Button>
              <Button variant="ghost" size="sm" onClick={dismissFailedDeletes}>
                Dismiss
              </Button>
            </span>
          </div>
        ) : null}
        {upcomingSessions.length === 0 ? (
          <EmptyState title="No upcoming sessions" message="Schedule the next one below." />
        ) : (
          <div className="flex flex-col gap-2">
            {upcomingSessions.map((session) => (
              <div key={session.id} data-sprint-session-id={session.id} {...linkedRowProps(session.id)}>
                <PanelRow
                  title={session.title}
                  subtitle={formatSprintSessionDay(session.scheduledDayKey)}
                  trailing={
                    session.scheduledDayKey === todayKey ? <Pill tone="info">Today</Pill> : undefined
                  }
                >
                  <Button variant="ghost" size="sm" onClick={() => removeSession(session.id)}>
                    Cancel
                  </Button>
                </PanelRow>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[2fr_1fr_auto]">
          <LabeledField label="New session">
            <Input value={sessionTitle} onChange={(e) => setSessionTitle(e.target.value)} />
          </LabeledField>
          <LabeledField label="Date">
            <Input type="date" value={sessionDayKey} onChange={(e) => setSessionDayKey(e.target.value)} />
          </LabeledField>
          <Button size="sm" onClick={addSession} disabled={!sessionTitle.trim() || !sessionDayKey}>
            Schedule
          </Button>
        </div>

        {pastSessions.length > 0 ? (
          <div className="flex flex-col gap-2">
            <Button variant="ghost" size="sm" onClick={() => setShowPastSessions((v) => !v)}>
              {showPastSessions ? "Hide" : "Show"} past sessions ({pastSessions.length})
            </Button>
            {showPastSessions ? (
              <div className="flex flex-col gap-2">
                {pastSessions.map((session) => (
                  <div key={session.id} data-sprint-session-id={session.id} {...linkedRowProps(session.id)}>
                    <PanelRow
                      title={session.title}
                      subtitle={formatSprintSessionDay(session.scheduledDayKey)}
                    >
                      <Button variant="ghost" size="sm" onClick={() => removeSession(session.id)}>
                        Remove
                      </Button>
                    </PanelRow>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </PanelSection>

      <PanelSection
        title="End-of-sprint retrospective"
        actions={
          <Button size="sm" variant="outline" onClick={downloadRetrospective}>
            Download retrospective
          </Button>
        }
      >
        <StatGrid columns={4}>
          <StatTile
            label="Quests complete"
            value={`${retrospective.questsCompleted}/${retrospective.questsTotal}`}
          />
          <StatTile label="Tasks completed" value={retrospective.tasksCompletedByTeam} />
          <StatTile
            label="Tasks unassigned"
            value={retrospective.tasksUnassigned}
            tone={retrospective.tasksUnassigned > 0 ? "warning" : "neutral"}
          />
          <StatTile
            label="Notes covered"
            value={`${retrospective.notesCovered}/${retrospective.notesTotal}`}
            tone={
              retrospective.notesTotal > 0 && retrospective.notesCovered === retrospective.notesTotal
                ? "positive"
                : "neutral"
            }
          />
        </StatGrid>
        {retrospective.carriedOverFollowUps.length === 0 ? (
          <EmptyState title="Nothing carrying into the next sprint" />
        ) : (
          <div className="flex flex-col gap-1.5">
            <p className="text-xs font-medium text-muted-foreground">Carrying into the next sprint</p>
            {retrospective.carriedOverFollowUps.map((note) => (
              <PanelRow key={note.id} title={note.text} subtitle={note.authorId} />
            ))}
          </div>
        )}
      </PanelSection>

      <SummaryText label="Plain-text summary" text={buildTopicSprintSummaryText(sprint)} />
    </PanelShell>
  );
}
