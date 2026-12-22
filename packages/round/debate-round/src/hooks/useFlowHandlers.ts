/**
 * @fileoverview Handlers for flow page interactions
 * @module components/debate/flow/hooks/useFlowHandlers
 */

import { useCallback } from "react";
import type { Flow } from "../types/flow";
import { newFlow } from "../utils/flow-utils";
import { settings } from "../state/settings";
import { setBulkItem } from "@debate-ai/research-evidence/src/account-sync/bulk-storage";

/**
 * The index to select once `flows[deletedIndex]` is gone. Deleting another
 * flow keeps the open one open (its index shifts down when the deleted flow
 * came first). Deleting the open flow opens the nearest flow with a tab: the
 * next un-archived one, else the previous, else whatever is adjacent.
 */
export function selectedAfterDelete(flows: readonly Flow[], deletedIndex: number, selected: number): number {
  if (deletedIndex !== selected) return deletedIndex < selected ? selected - 1 : selected;
  const next = flows.findIndex((f, i) => i > deletedIndex && !f.archived);
  if (next !== -1) return next - 1;
  for (let i = deletedIndex - 1; i >= 0; i--) if (!flows[i].archived) return i;
  return Math.max(0, Math.min(deletedIndex, flows.length - 2));
}

/**
 * Hook that provides memoized handlers for creating, deleting, and selecting flows.
 *
 * @param flows - Current flows array
 * @param setFlows - State setter for the flows array
 * @param selected - Index of the open flow in `flows`
 * @param setSelected - Callback to open a flow by its index in the flows array (not its id)
 * @returns Object containing `addFlow`, `deleteFlow`, and `selectSpeech` handlers
 */
export function useFlowHandlers(
  flows: Flow[],
  setFlows: (flows: Flow[]) => void,
  selected: number,
  setSelected: (index: number) => void,
) {
  /**
   * Create a new flow using the current debate style setting and append it to the list.
   * Automatically selects the newly created flow and persists the updated list.
   */
  const addFlow = useCallback(() => {
    const debateStyleIndex = settings.data.debateStyle.value as number;
    const flow = newFlow(flows.length, "primary", false, debateStyleIndex);

    if (!flow) {
      console.error("Failed to create new flow");
      return;
    }

    const updatedFlows = [...flows, flow];
    setFlows(updatedFlows);
    setSelected(flows.length);
    setBulkItem("flows", JSON.stringify(updatedFlows));
  }, [flows, setFlows, setSelected]);

  /**
   * Remove the flow with the given id, keeping a flow open if any is left
   * (see {@link selectedAfterDelete}).
   * Persists the updated list to on-device storage.
   *
   * @param id - The id of the flow to delete
   */
  const deleteFlow = useCallback(
    (id: number) => {
      const idx = flows.findIndex((f) => f.id === id);
      if (idx === -1) return;

      const updatedFlows = flows.filter((_, i) => i !== idx);
      setFlows(updatedFlows);
      // After setFlows: the store reads the flow at the new index.
      const nextSelected = selectedAfterDelete(flows, idx, selected);
      if (updatedFlows.length > 0 && nextSelected !== selected) setSelected(nextSelected);
      setBulkItem("flows", JSON.stringify(updatedFlows));
    },
    [flows, selected, setFlows, setSelected],
  );

  /**
   * Set the given speech as the active selection and open the speech panel.
   *
   * @param speech - Name of the speech document to open
   * @param setSpeechPanelOpen - State setter to control speech panel visibility
   * @param setSelectedSpeech - State setter to update the selected speech name
   */
  const selectSpeech = useCallback(
    (
      speech: string,
      setSpeechPanelOpen: (open: boolean) => void,
      setSelectedSpeech: (speech: string) => void,
    ) => {
      setSelectedSpeech(speech);
      setSpeechPanelOpen(true);
    },
    [],
  );

  return {
    addFlow,
    deleteFlow,
    selectSpeech,
  };
}
