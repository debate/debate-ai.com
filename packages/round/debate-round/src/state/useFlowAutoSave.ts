/**
 * @fileoverview Mount hook that auto-saves account flows after they change
 * (see `createFlowAutoSaver` and `useAccountAutoSave`).
 */

"use client"

import type { Flow } from "../types/flow"
import { createFlowAutoSaver } from "./flowAutoSave"
import { useAccountAutoSave } from "./useAccountAutoSave"

const createSaver = () => createFlowAutoSaver()

export function useFlowAutoSave(flows: readonly Flow[]): void {
  useAccountAutoSave(flows, createSaver)
}
