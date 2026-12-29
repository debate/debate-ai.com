/**
 * @fileoverview Custom hook managing form state and submission logic for the Round Editor dialog.
 */

"use client";


import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { Flow, Box, Round } from "../../types/flow";
import { generateRoundTitle, generateRoundSlug } from "../../types/flow";
import { useFlowStore } from "../../state/store";
import { settings } from "../../state/settings";
import {
  sendRoundInvites,
  computeAddedInviteEmails,
  describeInviteFailure,
  type RoundInviteRequest,
} from "../../round/round-invite-client";
import {
  debateStyles,
  debateStyleMap,
} from "@debate-ai/timer/src/formats/debate-format-times";
import { liveRegistrationForRound } from "../../round/live-broadcast";
import { dispatchLiveRegistration } from "../../round/live-registration";
import { setBulkItem } from "@debate-ai/research-evidence/src/account-sync/bulk-storage";

/** Return type of the {@link useRoundEditorForm} hook. */
export interface RoundEditorFormState {
  // Tournament
  tournamentName: string;
  setTournamentName: (v: string) => void;
  roundLevel: string;
  setRoundLevel: (v: string) => void;
  debateStyleIndex: number;
  setDebateStyleIndex: (v: number) => void;

  // Debaters
  affDebater1: string;
  setAffDebater1: (v: string) => void;
  affDebater2: string;
  setAffDebater2: (v: string) => void;
  negDebater1: string;
  setNegDebater1: (v: string) => void;
  negDebater2: string;
  setNegDebater2: (v: string) => void;
  affSchool: string;
  setAffSchool: (v: string) => void;
  negSchool: string;
  setNegSchool: (v: string) => void;

  // Judges
  judgeEmails: string[];
  setJudgeEmails: (v: string[]) => void;
  spectatorEmails: string[];
  setSpectatorEmails: (v: string[]) => void;

  // Settings
  isPrivate: boolean;
  setIsPrivate: (v: boolean) => void;
  /** Broadcast the speeches as a live audio stream in the video library. */
  liveStream: boolean;
  setLiveStream: (v: boolean) => void;
  winner: "aff" | "neg" | "none";
  setWinner: (v: "aff" | "neg" | "none") => void;

  /** Flows belonging to the round being edited (empty when creating a new round). */
  roundFlows: Flow[];
  /** Selects a flow tab and closes the dialog. */
  selectRoundFlow: (flow: Flow) => void;

  /** Submit handler – validates and creates/updates the round. */
  handleSubmit: () => void;
}

/** Long enough to read who was missed and press **Try again**; the default is 4 s. */
const INVITE_PROBLEM_TOAST_MS = 15_000;

/**
 * Fires the "Create Round & Invite" half of round creation (see TODO.md's
 * "Create New Round — registered-user autocomplete + invite notifications"
 * Completed entry), and also the invite dispatch for newly-added judges/
 * spectators/debaters when editing an already-created round (see
 * `computeAddedInviteEmails`). Fire-and-forget: `sendRoundInvites` never
 * throws, and a failed dispatch shouldn't block navigation/closing the
 * dialog, so the outcome is toasted: who was reached, who couldn't be, and —
 * when a request or some of its recipients failed — **Try again**, which
 * resends to those people only. Quiet when there was nobody to invite (every
 * field was blank or the creator's own email).
 */
function dispatchRoundInvites(request: RoundInviteRequest) {
  if (!request.emails.some((email) => email.trim())) return;
  const retry = (emails: string[]) => ({
    duration: INVITE_PROBLEM_TOAST_MS,
    action: { label: "Try again", onClick: () => dispatchRoundInvites({ ...request, emails }) },
  });
  void sendRoundInvites(request).then((result) => {
    if (!result.ok) {
      toast.error(describeInviteFailure(result.reason), retry(request.emails));
      return;
    }
    const { notified, emailed, skipped, failed } = result;
    const parts: string[] = [];
    if (notified.length > 0) parts.push(`Notified ${notified.length} registered ${notified.length === 1 ? "user" : "users"}`);
    if (emailed.length > 0) parts.push(`emailed ${emailed.length} ${emailed.length === 1 ? "invite" : "invites"}`);
    if (parts.length > 0) toast.success(parts.join(", "));
    if (failed.length > 0) toast.error(`Couldn't invite ${failed.join(", ")}.`, retry(failed));
    if (skipped.length > 0) {
      toast.error(`Couldn't email an invite to ${skipped.join(", ")}. Send them the round's link instead.`, {
        duration: INVITE_PROBLEM_TOAST_MS,
      });
    }
  });
}

/**
 * Manages all state and logic for the round editor form.
 *
 * @param open - Whether the dialog is currently open
 * @param onOpenChange - Callback to toggle the dialog
 * @param roundId - If provided, the form operates in edit mode for this round
 * @returns All form state, setters, and the submit handler
 */
export function useRoundEditorForm(
  open: boolean,
  onOpenChange: (open: boolean) => void,
  roundId?: number,
): RoundEditorFormState {
  // --------------------------------------------------------------------------
  // Form state
  // --------------------------------------------------------------------------
  const [tournamentName, setTournamentName] = useState("");
  const [roundLevel, setRoundLevel] = useState("Prelim 1");
  const [debateStyleIndex, setDebateStyleIndex] = useState(0);

  const [affDebater1, setAffDebater1] = useState("");
  const [affDebater2, setAffDebater2] = useState("");
  const [negDebater1, setNegDebater1] = useState("");
  const [negDebater2, setNegDebater2] = useState("");
  const [affSchool, setAffSchool] = useState("");
  const [negSchool, setNegSchool] = useState("");

  const [judgeEmails, setJudgeEmails] = useState<string[]>([""]);
  const [spectatorEmails, setSpectatorEmails] = useState<string[]>([]);
  const [isPrivate, setIsPrivate] = useState(false);
  const [liveStream, setLiveStream] = useState(false);
  const [winner, setWinner] = useState<"aff" | "neg" | "none">("none");

  const { createRound, updateRound, flows, setFlows, rounds, setSelected } = useFlowStore();
  const router = useRouter();

  /** Flows belonging to the round being edited. */
  const roundFlows = roundId
    ? flows.filter((f) => rounds.find((r) => r.id === roundId)?.flowIds.includes(f.id))
    : [];

  /** Selects a flow tab and closes the dialog. */
  function selectRoundFlow(flow: Flow) {
    const flowIndex = flows.findIndex((f) => f.id === flow.id);
    if (flowIndex !== -1) {
      setSelected(flowIndex);
      onOpenChange(false);
    }
  }

  const handleSetRoundLevel = (level: string) => {
    setRoundLevel(level);
    if (!roundId) {
      if (!level.startsWith("Prelim")) {
        setJudgeEmails((prev) => {
          if (prev.length < 3) {
            const next = [...prev];
            while (next.length < 3) next.push("");
            return next;
          }
          return prev;
        });
      } else {
        setJudgeEmails((prev) => {
          if (prev.length === 3 && prev[1] === "" && prev[2] === "") {
            return [prev[0]];
          }
          return prev;
        });
      }
    }
  };

  // --------------------------------------------------------------------------
  // Effects
  // --------------------------------------------------------------------------

  /** Load existing round data when editing, or reset the form when closed. */
  useEffect(() => {
    if (roundId && open) {
      const round = rounds.find((r) => r.id === roundId);
      if (round) {
        setTournamentName(round.tournamentName);
        setRoundLevel(round.roundLevel);
        setAffDebater1(round.debaters.aff[0]);
        setAffDebater2(round.debaters.aff[1]);
        setNegDebater1(round.debaters.neg[0]);
        setNegDebater2(round.debaters.neg[1]);
        setAffSchool(round.schools?.aff[0] || "");
        setNegSchool(round.schools?.neg[0] || "");
        setJudgeEmails(round.judges.length > 0 ? round.judges : [""]);
        setSpectatorEmails(round.spectators || []);
        setIsPrivate(round.isPrivate || false);
        setLiveStream(round.liveStream || false);
        setWinner(round.winner || "none");
      }
    } else if (!open) {
      resetForm();
    }
  }, [roundId, open, rounds]);

  /** Initialize debate style and fetch tournament suggestions on open. */
  useEffect(() => {
    if (open) {
      const debateStyleSetting = settings.data.debateStyle;
      setDebateStyleIndex(debateStyleSetting.value as number);

    }
  }, [open]);



  // --------------------------------------------------------------------------
  // Helpers
  // --------------------------------------------------------------------------

  /** Reset every field to its default value. */
  function resetForm() {
    setTournamentName("");
    setRoundLevel("Prelim 1");
    const debateStyleSetting = settings.data.debateStyle;
    setDebateStyleIndex(debateStyleSetting.value as number);
    setAffDebater1("");
    setAffDebater2("");
    setNegDebater1("");
    setNegDebater2("");
    setAffSchool("");
    setNegSchool("");
    setJudgeEmails([""]);
    setSpectatorEmails([]);
    setIsPrivate(false);
    setLiveStream(false);
    setWinner("none");
  }

  /**
   * Validate an email address format.
   *
   * @param email - The email string to check
   * @returns `true` when the email is valid **or** empty
   */
  function validateEmail(email: string): boolean {
    if (!email) return true;
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  // --------------------------------------------------------------------------
  // Submission
  // --------------------------------------------------------------------------

  /**
   * Validate the form and either update an existing round or create a new one
   * with generated flows.
   */
  function handleSubmit() {
    if (!tournamentName.trim()) {
      alert("Please enter a tournament name");
      return;
    }
    if (!roundLevel.trim()) {
      alert("Please select a round level");
      return;
    }
    if (!affDebater1 || !negDebater1) {
      alert("Please enter emails for at least one debater per side");
      return;
    }
    if (!judgeEmails[0]?.trim()) {
      alert("Please enter at least one judge email");
      return;
    }

    const emails = [
      affDebater1,
      affDebater2,
      negDebater1,
      negDebater2,
      ...judgeEmails,
    ];
    for (const email of emails) {
      if (email && !validateEmail(email)) {
        alert(`Invalid email format: ${email}`);
        return;
      }
    }

    const judges = judgeEmails.filter((j) => j.trim());

    // -- Update existing round --
    if (roundId) {
      const previousRound = rounds.find((r) => r.id === roundId);
      const spectators = spectatorEmails.filter((s) => s.trim());
      const hasLiveStreamed = liveStream || !!previousRound?.liveStream || !!previousRound?.hasLiveStreamed;

      updateRound(roundId, {
        tournamentName,
        roundLevel,
        debaters: {
          aff: [affDebater1, affDebater2],
          neg: [negDebater1, negDebater2],
        },
        schools: { aff: [affSchool, affSchool], neg: [negSchool, negSchool] },
        judges,
        spectators,
        isPrivate,
        liveStream,
        ...(hasLiveStreamed ? { hasLiveStreamed } : {}),
        winner: winner === "none" ? undefined : winner,
      });

      // Switching Live stream on — or off again — tells the server, so the
      // stream appears in (or leaves) the video library and invitees' browsers
      // know to broadcast. A round streamed earlier is sent on every save: its
      // replay is still up, and an earlier change may not have arrived. A round
      // that was never live has nothing to switch off.
      if (previousRound && hasLiveStreamed) {
        const registration = liveRegistrationForRound(
          {
            ...previousRound,
            tournamentName,
            roundLevel,
            debaters: { aff: [affDebater1, affDebater2], neg: [negDebater1, negDebater2] },
            schools: { aff: [affSchool, affSchool], neg: [negSchool, negSchool] },
            judges,
            spectators,
            isPrivate,
          },
          liveStream,
        );
        if (registration) dispatchLiveRegistration(registration);
      }

      if (previousRound) {
        const addedEmails = computeAddedInviteEmails(
          [
            ...previousRound.debaters.aff,
            ...previousRound.debaters.neg,
            ...previousRound.judges,
            ...(previousRound.spectators ?? []),
          ],
          [affDebater1, affDebater2, negDebater1, negDebater2, ...judges, ...spectators],
        );
        if (addedEmails.length > 0) {
          dispatchRoundInvites({
            emails: addedEmails,
            tournamentName,
            roundLevel,
            slug: previousRound.slug ?? "",
          });
        }
      }

      onOpenChange(false);
      return;
    }

    // -- Create new round with flows --
    const styleKey = debateStyleMap[debateStyleIndex];
    const styleConfig = debateStyles[styleKey];

    settings.setValue("debateStyle", debateStyleIndex);
    settings.saveToLocalStorage();

    const newFlows: Flow[] = [];
    const newFlowIds: number[] = [];

    const primaryFlow = styleConfig.primary;
    const columns = primaryFlow.columns;
    const firstColumn = columns.slice(0, 1);

    firstColumn.forEach((speechName: string, index: number) => {
      const flowId = Date.now() + index;
      const newFlow: Flow = {
        id: flowId,
        content: `${tournamentName} - ${roundLevel} - ${speechName}`,
        level: 0,
        columns,
        invert: primaryFlow.invert,
        focus: false,
        index: flows.length + index,
        lastFocus: [],
        children: (() => {
          const rows: Box[] = [];
          if (!primaryFlow.starterBoxes) {
            for (let r = 0; r < 100; r++) {
              const rootBox: Box = {
                content: "",
                children: [],
                index: r,
                level: 1,
                focus: false,
                empty: columns.length > 1,
              };
              rows.push(rootBox);
              let currentBox = rootBox;
              for (let c = 1; c < columns.length; c++) {
                const childBox: Box = {
                  content: "",
                  children: [],
                  index: 0,
                  level: c + 1,
                  focus: false,
                  empty: c < columns.length - 1,
                };
                currentBox.children.push(childBox);
                currentBox = childBox;
              }
            }
            return rows;
          }
          return primaryFlow.starterBoxes.map(
            (content: string, idx: number) => ({
              content,
              children: [],
              index: idx,
              level: 1,
              focus: false,
            }),
          );
        })(),
        speechDocs: {},
        archived: false,
        speechNumber: index + 1,
      };
      newFlows.push(newFlow);
      newFlowIds.push(flowId);
    });

    const roundData = {
      tournamentName,
      roundLevel,
      debaters: {
        aff: [affDebater1, affDebater2] as [string, string],
        neg: [negDebater1, negDebater2] as [string, string],
      },
      schools: { aff: [affSchool, affSchool] as [string, string], neg: [negSchool, negSchool] as [string, string] },
      judges,
      spectators: spectatorEmails.filter((s) => s.trim()),
      flowIds: newFlowIds,
      status: "active" as const,
      isPrivate,
      liveStream,
      ...(liveStream ? { hasLiveStreamed: true } : {}),
    };

    const title = generateRoundTitle(roundData);
    const slug = generateRoundSlug(roundData);

    const round = createRound({
      ...roundData,
      title,
      slug,
    });

    if (liveStream) {
      const registration = liveRegistrationForRound({ ...roundData, title, slug }, true);
      // Nothing is public yet if this fails, and the broadcaster registers the stream again itself.
      if (registration) dispatchLiveRegistration(registration, { quiet: true });
    }

    const archivedFlows = flows.map((f) => ({ ...f, archived: true }));
    const updatedFlows = newFlows.map((flow) => ({
      ...flow,
      roundId: round.id,
    }));
    const finalFlows = [...archivedFlows, ...updatedFlows];
    setFlows(finalFlows);
    // Open the new round's first flow; `selected` still points at an archived one.
    setSelected(archivedFlows.length);
    setBulkItem("flows", JSON.stringify(finalFlows));

    dispatchRoundInvites({
      emails: [affDebater1, affDebater2, negDebater1, negDebater2, ...judges, ...roundData.spectators],
      tournamentName,
      roundLevel,
      slug,
    });

    // Navigate to the round's URL
    if (slug) {
      router.push(`/debate/${slug}`);
    }

    resetForm();
    onOpenChange(false);
  }

  return {
    tournamentName,
    setTournamentName,
    roundLevel,
    setRoundLevel: handleSetRoundLevel,
    debateStyleIndex,
    setDebateStyleIndex,
    affDebater1,
    setAffDebater1,
    affDebater2,
    setAffDebater2,
    negDebater1,
    setNegDebater1,
    negDebater2,
    setNegDebater2,
    affSchool,
    setAffSchool,
    negSchool,
    setNegSchool,
    judgeEmails,
    setJudgeEmails,
    spectatorEmails,
    setSpectatorEmails,
    isPrivate,
    setIsPrivate,
    liveStream,
    setLiveStream,
    winner,
    setWinner,
    roundFlows,
    selectRoundFlow,
    handleSubmit,
  };
}
