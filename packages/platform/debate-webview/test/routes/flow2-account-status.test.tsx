// @vitest-environment jsdom
/** @fileoverview `/flow2` tells flow2 which saved rounds have reached the account. */

import { act } from "react"
import { createRoot } from "react-dom/client"
import { expect, it } from "vite-plus/test"
import { saveRound, newRound } from "@debate-ai/flow2"
import { markToolRecordsSynced } from "@debate-ai/research-evidence/src/account-sync/tool-record-auto-sync"
import { markToolRecordCollectionPulled } from "@debate-ai/research-evidence/src/account-sync/tool-record-pull-state"
import Flow2Route from "../../src/routes/flow2/page"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it("marks a synced round and one the account doesn't have yet", () => {
  const save = (proTeam: string) => saveRound({ ...newRound("Resolved: test", "NSDA"), proTeam })!.round.savedId!
  const synced = save("Lincoln")
  markToolRecordCollectionPulled("flow2SavedRounds", true)
  markToolRecordsSynced("flow2SavedRounds")
  save("Roosevelt")
  window.history.replaceState(null, "", `/flow2?saved=${synced}`)

  const host = document.createElement("div")
  document.body.appendChild(host)
  const root = createRoot(host)
  act(() => root.render(<Flow2Route />))
  const rows = [...host.querySelectorAll(".f2-saved-row")].map((row) => row.textContent ?? "")
  expect(rows.find((text) => text.includes("Lincoln"))).toContain("✓ in your account")
  expect(rows.find((text) => text.includes("Roosevelt"))).toContain("not in your account yet")
  act(() => root.unmount())
})
