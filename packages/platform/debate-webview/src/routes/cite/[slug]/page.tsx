import { Suspense } from "react"
import { SearchInterface } from "@debate-ai/research-evidence"

/**
 * Cite permalink (`/cite/Brooks23nytimes`).
 *
 * Mounts the same CARDS search workspace as `/research/cards`. The search
 * hook reads the slug from the path, searches for the author, and selects the
 * best matching card — so a shared cite link opens that card directly.
 * Chrome matches that workspace: the icon rail stays, and the wide app
 * sidebar stays hidden beside the cite-search results column.
 */
export default function CiteCardPage() {
  return (
    <div className="h-dvh flex flex-col overflow-hidden pt-14 lg:pt-0 pb-20 lg:pb-0">
      <div className="min-h-0 min-w-0 flex-1">
        <Suspense>
          <SearchInterface />
        </Suspense>
      </div>
    </div>
  )
}
