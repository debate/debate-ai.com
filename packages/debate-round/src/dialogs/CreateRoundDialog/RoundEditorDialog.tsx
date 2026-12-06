"use client"

/**
 * @fileoverview Round Editor Dialog — top-level component.
 *
 * A comprehensive dialog for creating and editing debate rounds. Delegates
 * form state to {@link useRoundEditorForm} and renders composable section
 * components for tournament info, debate style, teams, judges, and winner.
 *
 * @module components/debate/dialogs/round-editor/RoundEditorDialog
 */

import Image from "next/image"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../../ui/primitives/dialog"
import { Component as ShatterButton } from "../../ui/effects/shatter-button"
import { useRoundEditorForm } from "./useRoundEditorForm"
import { TournamentSection } from "./TournamentSection"
import { RoundFlowsSection } from "./RoundFlowsSection"
import { DebateStyleSection } from "./DebateStyleSection"
import { TeamSection } from "./TeamSection"
import { JudgesSection } from "./JudgesSection"
import { WinnerSection } from "./WinnerSection"
import { SpectatorsSection } from "./SpectatorsSection"
import { IconRounds } from "@debate-ai/icons/app-icons"
import { Lock, Radio } from "lucide-react"
import { Label } from "../../ui/primitives/label"
import { Switch } from "../../ui/primitives/switch"

/**
 * Props for the {@link RoundEditorDialog} component.
 */
interface RoundEditorDialogProps {
  /** Whether the dialog is open */
  open: boolean
  /** Callback to change dialog open state */
  onOpenChange: (open: boolean) => void
  /** Optional round ID for editing existing rounds; omit to create a new round */
  roundId?: number
}

/**
 * Dialog for creating or editing a debate round.
 *
 * When creating a new round the component generates initial flows based on
 * the selected debate style, archives existing flows, and persists everything
 * to localStorage.
 *
 * @param props - {@link RoundEditorDialogProps}
 * @returns The round editor dialog
 *
 * @example
 * ```tsx
 * // Creating a new round
 * <RoundEditorDialog open={isOpen} onOpenChange={setIsOpen} />
 *
 * // Editing an existing round
 * <RoundEditorDialog open={isOpen} onOpenChange={setIsOpen} roundId={123} />
 * ```
 */
export function RoundEditorDialog({ open, onOpenChange, roundId }: RoundEditorDialogProps) {
  const form = useRoundEditorForm(open, onOpenChange, roundId)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Image src={IconRounds} alt="Rounds" width={64} height={64} unoptimized />
            {roundId ? "Edit Round" : "Create New Round"}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-6">
          <TournamentSection
            tournamentName={form.tournamentName}
            setTournamentName={form.setTournamentName}
            roundLevel={form.roundLevel}
            setRoundLevel={form.setRoundLevel}
            debateStyleIndex={form.debateStyleIndex}
            setDebateStyleIndex={form.setDebateStyleIndex}
          />

          <TeamSection
            affDebater1={form.affDebater1}
            setAffDebater1={form.setAffDebater1}
            affDebater2={form.affDebater2}
            setAffDebater2={form.setAffDebater2}
            negDebater1={form.negDebater1}
            setNegDebater1={form.setNegDebater1}
            negDebater2={form.negDebater2}
            setNegDebater2={form.setNegDebater2}
            affSchool={form.affSchool}
            setAffSchool={form.setAffSchool}
            negSchool={form.negSchool}
            setNegSchool={form.setNegSchool}
            debateStyleIndex={form.debateStyleIndex}
            tournamentName={form.tournamentName}
          />

          <div className="grid grid-cols-2 gap-6 items-start">
            <JudgesSection
              judgeEmails={form.judgeEmails}
              setJudgeEmails={form.setJudgeEmails}
            />

            <div className="space-y-6">
              <SpectatorsSection
                spectatorEmails={form.spectatorEmails}
                setSpectatorEmails={form.setSpectatorEmails}
              />

              {/* Visibility Toggle */}
              <div className="flex items-center gap-2 pt-2 border-t border-border/50">
                <Label htmlFor="visibility-toggle" className="text-sm font-semibold">
                  {form.isPrivate ? "Private" : "Public"}
                </Label>
                <div className="ml-auto flex items-center gap-2">
                  <Lock className={`h-4 w-4 ${!form.isPrivate ? "text-primary" : "text-muted-foreground"}`} />
                  <Switch
                    id="visibility-toggle"
                    checked={form.isPrivate}
                    onCheckedChange={form.setIsPrivate}
                    className="data-[state=checked]:bg-primary !h-[1.15rem] !w-8"
                  />
                </div>
              </div>

              {/* Live stream: audio-only broadcast of the speeches */}
              <div className="flex items-start gap-2">
                <input
                  type="checkbox"
                  id="live-stream-toggle"
                  checked={form.liveStream}
                  onChange={(e) => form.setLiveStream(e.target.checked)}
                  className="mt-1 h-3.5 w-3.5 rounded border-border accent-primary cursor-pointer"
                />
                <div className="space-y-0.5">
                  <Label htmlFor="live-stream-toggle" className="text-sm font-semibold flex items-center gap-1.5 cursor-pointer">
                    <Radio className={`h-4 w-4 ${form.liveStream ? "text-red-500" : "text-muted-foreground"}`} />
                    Live stream
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Broadcast each speaker&apos;s voice during their speeches, like radio. Listeners tune in
                    from Videos{form.isPrivate ? " (private: invited people only)" : ""}, and the replay stays there.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {roundId && (
            <>
              <RoundFlowsSection flows={form.roundFlows} onSelectFlow={form.selectRoundFlow} />
              <WinnerSection
                winner={form.winner}
                setWinner={form.setWinner}
              />
            </>
          )}

          <div className="pt-4 pb-2">
            <ShatterButton
              onClick={form.handleSubmit}
              className="w-full text-lg"
              shatterColor={roundId ? "#3b82f6" : "#4f46e5"}
              shardCount={25}
            >
              {roundId ? "Update Round" : "Create Round & Invite"}
            </ShatterButton>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
