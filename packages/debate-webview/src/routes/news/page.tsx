import { Suspense } from "react"
import { NewsAndForums, type NewsAndForumsSectionId } from "../../components/news/NewsAndForums"
import { RecordToolVisit } from "../../components/tools/favorites/RecordToolVisit"

/**
 * `/news` — News & Forums: the News Stream and the forums, one tab each.
 * Outside Next the old `/practice/forums` route mounts this too, opening on
 * the Forums tab (the Next app redirects it to `?section=forums` instead).
 *
 * Intentionally omits the shared tool chrome (back link, Docs, "Research
 * collaboration" eyebrow, page title) so the News / Forums tabs and feed
 * are the first thing on the page — same pattern as `/rank`.
 */
export function NewsAndForumsPage({ initialSection }: { initialSection?: NewsAndForumsSectionId }) {
  return (
    <div className="min-h-screen bg-background p-3 pb-24 sm:p-6 sm:pb-24">
      <div className="mx-auto flex max-w-7xl flex-col gap-4">
        <RecordToolVisit href="/news" />
        <Suspense>
          <NewsAndForums initialSection={initialSection} />
        </Suspense>
      </div>
    </div>
  )
}

export default function NewsPage() {
  return <NewsAndForumsPage />
}
