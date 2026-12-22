/**
 * @fileoverview Mount hook that auto-saves account rounds after they change
 * (see `createRoundAutoSaver` and `useAccountAutoSave`).
 */

"use client"

import type { Round } from "../types/flow"
import { createRoundAutoSaver } from "./roundAutoSave"
import { useAccountAutoSave } from "./useAccountAutoSave"

const createSaver = () => createRoundAutoSaver()

export function useRoundAutoSave(rounds: readonly Round[]): void {
  useAccountAutoSave(rounds, createSaver)
}
