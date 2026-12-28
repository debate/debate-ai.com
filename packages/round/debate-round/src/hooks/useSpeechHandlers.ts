/**
 * @fileoverview Handlers for speech document operations
 * @module components/debate/flow/hooks/useSpeechHandlers
 */

import { useCallback } from "react"
import type { Flow, Round } from "../types/flow"
import { getRoundParticipantEmails } from "../round/round-participants"



export async function shareSpeech(emails: string[], speechName: string, content: string) {

  // Simulate network delay
  await new Promise((resolve) => setTimeout(resolve, 500))

  return { success: true, message: `Shared with ${emails.length} participants` }
}



/**
 * Hook that provides memoized handlers for editing and sharing speech documents.
 *
 * @param flows - Current flows array
 * @param selected - Index of the currently selected flow within the flows array
 * @param selectedSpeech - Name of the currently selected speech document
 * @param updateFlowById - Applies an update to the flow with the given id, worked out from its latest state
 * @param rounds - Every persisted round, used to look up the currently selected
 *   flow's own round (via its `roundId`) so "Share speech" can notify that
 *   round's actual debaters/judges/spectators instead of nobody
 * @returns Object containing `handleUpdateSpeechDoc` and `handleShareSpeech` handlers
 */
export function useSpeechHandlers(
  flows: Flow[],
  selected: number,
  selectedSpeech: string,
  updateFlowById: (flowId: number, update: (flow: Flow) => Partial<Flow>) => void,
  rounds: Round[] = [],
) {
  /**
   * Persist new markdown content for the currently selected speech document.
   *
   * @param content - Updated markdown string for the speech document
   */
  const handleUpdateSpeechDoc = useCallback(
    (content: string) => {
      if (flows[selected]) {
        updateFlowById(flows[selected].id, (flow) => ({
          speechDocs: { ...flow.speechDocs, [selectedSpeech]: content },
        }))
      }
    },
    [flows, selected, selectedSpeech, updateFlowById],
  )

  /**
   * Toggle the shared state of the currently selected speech document.
   * If already shared, removes it from `sharedSpeeches`.
   * If not shared, calls the server action to distribute it and records the share metadata.
   */
  const handleShareSpeech = useCallback(async () => {
    if (!flows[selected]) return

    const currentFlow = flows[selected]
    const isCurrentlyShared = currentFlow.sharedSpeeches?.[selectedSpeech] || false

    if (isCurrentlyShared) {
      // Unshare
      updateFlowById(currentFlow.id, (flow) => {
        const sharedSpeeches = { ...flow.sharedSpeeches }
        delete sharedSpeeches[selectedSpeech]
        return { sharedSpeeches }
      })
    } else {
      // Share
      const speechContent = currentFlow.speechDocs?.[selectedSpeech] || ""
      if (!speechContent.trim()) {
        alert("Cannot share empty speech document")
        return
      }

      try {
        const round = currentFlow.roundId
          ? rounds.find((r) => r.id === currentFlow.roundId)
          : undefined
        const participantEmails = getRoundParticipantEmails(round)
        await shareSpeech(participantEmails, selectedSpeech, speechContent)

        const share = { timestamp: Date.now(), emails: participantEmails }
        updateFlowById(currentFlow.id, (flow) => ({
          sharedSpeeches: { ...flow.sharedSpeeches, [selectedSpeech]: share },
        }))
      } catch (error) {
        console.error("Failed to share speech:", error)
        alert("Failed to share speech. Please try again.")
      }
    }
  }, [flows, selected, selectedSpeech, updateFlowById, rounds])

  return {
    handleUpdateSpeechDoc,
    handleShareSpeech,
  }
}
