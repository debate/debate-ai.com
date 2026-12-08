import { Suspense } from "react"
import { ReasonEditorScreen } from "@debate-ai/reason-docs/editor/ReasonEditorScreen"

/**
 * Native REASON editor route — the @debate-ai/editor (TipTap/Debate Editor) shell
 * wired to per-user document persistence (/api/doc/documents). Reachable
 * from the Settings menu alongside the existing /doc iframe.
 *
 * No file named in the URL: the screen opens the reader's first document, and
 * `ReasonDocsRouteSync` then names it in the address bar as `?doc=<file
 * name>`. The path spelling of that same name, `/reason-editor/<file name>`,
 * is served by `[slug]/page.tsx` and resolves through the same lookup.
 *
 * The screen itself lives in `ReasonEditorScreen` (`components/reason-editor`)
 * so it stays a single implementation.
 *
 * `ReasonEditorScreen` (and its route-sync / share children) read the address
 * bar with `useSearchParams()`, which fails the production render with a 500
 * unless a Suspense boundary sits above them — the same CSR-bailout pattern
 * as `/login`, `/settings`, and `/import/docx`.
 */
export default function ReasonEditorPage() {
  return (
    <Suspense fallback={null}>
      <ReasonEditorScreen />
    </Suspense>
  )
}
