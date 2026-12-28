"use client"

import { create } from "zustand"
import { setBulkItem } from "@debate-ai/research-evidence/src/account-sync/bulk-storage"
import { History } from "./history"
import { addFlowHistoryEntry, flowFromHistoryEntry, readFlowHistory, writeFlowHistory } from "./flowHistoryEntries"
import type { Flow, Round } from "../types/flow"

const historyMap = new Map<number, History>()

export interface FlowHistory {
  id: string
  flow: Flow
  timestamp: number
  label: string
}

interface FlowStore {
  flows: Flow[]
  selected: number
  activeMouse: boolean
  rounds: Round[]
  setFlows: (flows: Flow[]) => void
  /**
   * Merge `update`'s result into the flow with this id, worked out from the
   * flow as it is now. Safe to call late (a debounced edit, after an await):
   * flows added, removed or changed meanwhile are kept, and a flow that is
   * gone stays gone.
   */
  updateFlowById: (flowId: number, update: (flow: Flow) => Partial<Flow>) => void
  setSelected: (selected: number) => void
  setActiveMouse: (active: boolean) => void
  flowsChange: (saveToHistory?: boolean) => void
  getHistory: (flowId: number) => History
  saveToHistory: (flow: Flow) => void
  getFlowHistory: () => FlowHistory[]
  /** Restores a history entry as a new flow, selects it, and returns its index (null when the entry is gone). */
  loadFromHistory: (historyId: string) => number | null
  setRounds: (rounds: Round[]) => void
  createRound: (round: Omit<Round, "id" | "timestamp">) => Round
  updateRound: (id: number, updates: Partial<Round>) => void
  deleteRound: (id: number) => void
  getRounds: () => Round[]
}

export const useFlowStore = create<FlowStore>((set, get) => ({
  flows: [],
  selected: 0,
  activeMouse: true,
  rounds: [],
  setFlows: (flows) => set({ flows }),
  updateFlowById: (flowId, update) => {
    const { flows } = get()
    const index = flows.findIndex((f) => f.id === flowId)
    if (index === -1) return
    const next = [...flows]
    next[index] = { ...flows[index], ...update(flows[index]) }
    set({ flows: next })
  },
  setSelected: (selected) => {
    set({ selected })
    const flow = get().flows[selected]
    if (flow) {
      get().saveToHistory(flow)
    }
  },
  setActiveMouse: (activeMouse) => set({ activeMouse }),
  flowsChange: (saveToHistory = true) => {
    // Only save to history, don't trigger re-renders
    const current = get().flows[get().selected]
    if (current && saveToHistory) {
      get().saveToHistory(current)
    }
  },
  getHistory: (flowId: number) => {
    if (!historyMap.has(flowId)) {
      const flow = get().flows.find((f) => f.id === flowId)
      if (flow) {
        historyMap.set(flowId, new History(flow))
      }
    }
    return historyMap.get(flowId)!
  },
  saveToHistory: (flow: Flow) => {
    try {
      const history = readFlowHistory()
      const next = addFlowHistoryEntry(history, flow)
      if (next !== history) writeFlowHistory(next)
    } catch (error) {
      console.error("Failed to save to history:", error)
    }
  },
  getFlowHistory: () => {
    try {
      return readFlowHistory()
    } catch (error) {
      console.error("Failed to load history:", error)
      return []
    }
  },
  loadFromHistory: (historyId: string) => {
    const entry = get().getFlowHistory().find((h) => h.id === historyId)
    if (!entry) return null
    const flows = get().flows
    // Restored as a fresh, un-archived flow and opened right away.
    const newFlow = flowFromHistoryEntry(entry, flows.length)
    set({ flows: [...flows, newFlow], selected: flows.length })
    get().flowsChange(true)
    return flows.length
  },
  setRounds: (rounds) => {
    set({ rounds })
    // The IndexedDB-backed bulk store, not localStorage: rounds grow with use,
    // and a write there never fails back into the UI.
    setBulkItem("rounds", JSON.stringify(rounds))
  },
  createRound: (round) => {
    // Date.now() alone can collide when two rounds are created within the
    // same millisecond (e.g. importing/creating several in a tight loop) —
    // guard against that so updateRound/deleteRound never match more than
    // the one round they're meant to.
    const existingIds = new Set(get().rounds.map((r) => r.id))
    let id = Date.now()
    while (existingIds.has(id)) {
      id += 1
    }
    const newRound: Round = {
      ...round,
      id,
      timestamp: Date.now(),
    }
    const rounds = [...get().rounds, newRound]
    get().setRounds(rounds)
    return newRound
  },
  updateRound: (id, updates) => {
    const rounds = get().rounds.map((r) => (r.id === id ? { ...r, ...updates } : r))
    get().setRounds(rounds)
  },
  deleteRound: (id) => {
    const rounds = get().rounds.filter((r) => r.id !== id)
    get().setRounds(rounds)
  },
  /**
   * The in-memory rounds list. Prefer this over re-reading bulk storage: a
   * JSON.parse on every call allocated a fresh array (and new round objects)
   * per React render, which made `/debate` effects that key off `rounds`
   * re-fire constantly and contributed to the page freeze.
   */
  getRounds: () => get().rounds,
}))

export const clearHistory = (flowId: number) => {
  historyMap.delete(flowId)
}
