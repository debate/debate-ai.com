/**
 * @fileoverview Mount hook that restores the saved-to-account markers, trying
 * again while the account can't be reached (see
 * `keepRestoringAccountBaselines`). Safe to call from several components.
 */

"use client"

import { useEffect } from "react"
import { keepRestoringAccountBaselines } from "./restoreAccountBaselines"

export function useRestoreAccountBaselines(): void {
  useEffect(() => keepRestoringAccountBaselines(), [])
}
