import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Badge } from "@debate-ai/webview/ui/primitives/badge"
import { buildCardsSearchHref } from "@debate-ai/research-evidence/src/lib/search-query"
import { absoluteUrl } from "@/lib/seo/site-url"
import { loadSourceBrowsePage } from "@/lib/search/source-browse"
import { isD1Overloaded } from "@/lib/database/errors"

/** Live D1 reads; same force-dynamic stance as `/authors`. */
export const dynamic = "force-dynamic"

interface PageProps {
  params: Promise<{ slug: string }>
}

function decodeSlug(slug: string): string {
  try {
    return decodeURIComponent(slug)
  } catch {
    return slug
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const slug = decodeSlug((await params).slug)
  let page
  try {
    page = await loadSourceBrowsePage(slug)
  } catch (error) {
    if (isD1Overloaded(error)) return { title: "Sources", robots: { index: false, follow: false } }
    throw error
  }
  if (!page) return { title: "Source not found", robots: { index: false, follow: false } }

  const { target, total } = page
  const title = `${target.label}: ${total} top ${total === 1 ? "card" : "cards"} | Debate AI`
  const description = `${target.description} Browse the most-read Shared Cites evidence from this source.`
  const path = `/source/${target.slug}`
  return {
    title,
    description: description.slice(0, 300),
    alternates: { canonical: path },
    openGraph: { title, description: description.slice(0, 300), url: path, type: "website" },
  }
}

export default async function SourceBrowsePage({ params }: PageProps) {
  const slug = decodeSlug((await params).slug)
  let page
  try {
    page = await loadSourceBrowsePage(slug)
  } catch (error) {
    if (!isD1Overloaded(error)) throw error
    return (
      <main className="mx-auto max-w-3xl px-4 py-12">
        <h1 className="text-4xl font-semibold">Sources</h1>
        <p className="mt-4 text-muted-foreground">This source list is busy right now. Try again in a few seconds.</p>
      </main>
    )
  }
  if (!page) notFound()

  const { target, cards, journals, total } = page
  const openInSearchHref =
    target.kind === "type"
      ? buildCardsSearchHref({ sourceType: target.sourceType })
      : buildCardsSearchHref({ source: target.slug })

  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <nav className="text-sm text-muted-foreground" aria-label="Breadcrumb">
        <Link href="/source" className="underline">
          Sources
        </Link>
        <span aria-hidden="true"> / </span>
        <span>{target.label}</span>
      </nav>

      <header className="mt-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-4xl font-semibold">{target.label}</h1>
          <Badge variant="outline">{target.sourceType}</Badge>
        </div>
        <p className="mt-2 text-muted-foreground">{target.description}</p>
        <p className="mt-2 text-sm text-muted-foreground">
          Showing {total.toLocaleString("en-US")} top {total === 1 ? "card" : "cards"} by reads.{" "}
          <Link href={openInSearchHref} className="underline">
            Open in Shared Cites
          </Link>
        </p>
      </header>

      {journals.length > 0 ? (
        <section className="mt-8" aria-labelledby="top-journals-heading">
          <h2 id="top-journals-heading" className="text-lg font-medium">
            Top journals
          </h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {journals.map((journal) => (
              <li key={journal.slug}>
                <Link
                  href={journal.href}
                  className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-accent"
                >
                  <span>{journal.label}</span>
                  <span className="text-muted-foreground">{journal.cardCount}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-8" aria-labelledby="top-cards-heading">
        <h2 id="top-cards-heading" className="text-lg font-medium">
          Top cards
        </h2>
        {cards.length === 0 ? (
          <p className="mt-4 text-muted-foreground">
            No cards in Shared Cites match this source yet. Try another outlet or{" "}
            <Link href="/research/cards" className="underline">
              browse all cards
            </Link>
            .
          </p>
        ) : (
          <ol className="mt-4 divide-y rounded-lg border">
            {cards.map((card, index) => (
              <li key={card.id} className="flex items-start gap-4 p-4">
                <span className="w-6 shrink-0 text-sm text-muted-foreground">{index + 1}</span>
                <div className="min-w-0 flex-1">
                  <Link href={card.cardsSearchHref} className="font-medium hover:underline">
                    {card.tag || card.citeShort || "Untitled card"}
                  </Link>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {[card.citeShort || card.cite, card.year ? `'${card.year.slice(-2)}` : "", card.readCount ? `${card.readCount}×` : ""]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {card.summary ? (
                    <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{card.summary}</p>
                  ) : null}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {card.sourceType ? <Badge variant="secondary">{card.sourceType}</Badge> : null}
                    {card.sourceOutlet ? (
                      <Badge variant="outline">
                        <Link href={`/source/${encodeURIComponent(card.sourceOutlet)}`}>{card.sourceOutlet}</Link>
                      </Badge>
                    ) : null}
                    {card.sourceUrl ? (
                      <a
                        href={card.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-sm underline text-muted-foreground"
                      >
                        Source link
                      </a>
                    ) : null}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <p className="mt-8 text-sm text-muted-foreground">
        Permalink: <code>{absoluteUrl(`/source/${target.slug}`)}</code>
      </p>
    </main>
  )
}
