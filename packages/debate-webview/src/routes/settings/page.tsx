import { Suspense } from "react"
import { DebateEditorSettingsPanel } from "../../components/settings/debate-editor/DebateEditorSettingsPanel"

/**
 * The Debate Editor's settings, and nothing else.
 *
 * This page used to be this app's own account form — debate style, font
 * size, colour theme and light/dark, then favourite tools, tool-data sync
 * and word-limit presets — with the editor's General / Appearance /
 * Accessibility rows behind a second tab. The editor's settings are the page
 * now: its whole tab set, in `DebateEditorSettingsPanel`'s embedded panel
 * (`EDITOR_SETTINGS_TABS`, in `lib/editor-preferences.ts`, is the one list of
 * which categories that is, and the allow-list the account mirror validates
 * against).
 *
 * The research agent's settings are tabs of the same sidebar, under a
 * "Research agent" heading after the editor's (`researchSettingsPages`, which
 * is `research-agent-ui`'s own list of sections). They used to be pages of
 * their own under `/settings/research`, which now redirect here.
 *
 * "Storage on this device" (`DeviceStorageSettings`) explains where offline
 * data lives — IndexedDB, plus the browser extension's unlimited storage when
 * it is installed — rather than `localStorage`.
 *
 * Ebb Flow's own settings are not here: the flow editor opens them with
 * `Cmd/Ctrl+,` inside a flow, which is where they apply.
 *
 * The page is the panel, edge to edge: no padding around it, and its sidebar
 * runs the full height of the viewport (the Settings title sits at its top).
 *
 * It is exactly one viewport high, so the document never scrolls: the pane
 * scrolls inside itself when its rows are taller than the screen. Below `md`
 * the fixed dock bar takes the bottom of the screen, and the page keeps clear
 * of it with its own bottom padding (`AppShell` leaves its own off for this
 * route, `managesOwnDockClearance`). Up to 640px wide the sidebar stacks above
 * the pane and the page grows with its content instead.
 */
export default function SettingsPage() {
  return (
    <div className="h-dvh bg-background pb-[calc(88px+env(safe-area-inset-bottom))] max-[640px]:h-auto max-[640px]:min-h-dvh md:pb-0">
      {/* The panel reads its tab from useSearchParams(), which fails the
          production render with a 500 without a Suspense boundary above it. */}
      <Suspense>
        <DebateEditorSettingsPanel />
      </Suspense>
    </div>
  )
}
