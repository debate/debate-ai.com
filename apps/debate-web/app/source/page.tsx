import type { Metadata } from "next"
import Link from "next/link"
import { listFeaturedSourceLinks } from "@/lib/search/source-browse"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Sources | Debate AI",
  description:
    "Browse Shared Cites evidence by outlet (New York Times, Slate) or by source type (books, journals, news).",
  alternates: { canonical: "/source" },
  openGraph: {
    title: "Sources | Debate AI",
    description:
      "Browse Shared Cites evidence by outlet (New York Times, Slate) or by source type (books, journals, news).",
    url: "/source",
    type: "website",
  },
}

export default function SourceIndexPage() {
  const links = listFeaturedSourceLinks()
  const types = links.filter((link) => link.kind === "type")
  const outlets = links.filter((link) => link.kind === "outlet")

  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-4xl font-semibold">Sources</h1>
      <p className="mt-3 text-muted-foreground">
        Browse the most-read Shared Cites cards by publication outlet or by source type. Cards are
        classified from their stored source URL and citation text.
      </p>

      <section className="mt-8" aria-labelledby="source-types-heading">
        <h2 id="source-types-heading" className="text-lg font-medium">
          By type
        </h2>
        <ul className="mt-3 grid gap-2 sm:grid-cols-3">
          {types.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                className="block rounded-md border border-border px-4 py-3 text-sm font-medium hover:bg-accent"
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-8" aria-labelledby="source-outlets-heading">
        <h2 id="source-outlets-heading" className="text-lg font-medium">
          Featured outlets
        </h2>
        <ul className="mt-3 divide-y rounded-lg border">
          {outlets.map((link) => (
            <li key={link.href}>
              <Link href={link.href} className="block px-4 py-3 text-sm font-medium hover:bg-accent">
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <p className="mt-8 text-sm text-muted-foreground">
        Also try{" "}
        <Link href="/research/cards" className="underline">
          Shared Cites search
        </Link>{" "}
        with <code>?source=nytimes</code> or <code>?sourceType=journals</code>.
      </p>
    </main>
  )
}
