/**
 * @file journal-paper-card.tsx
 * @description One Volume 1 paper card on the About Journal page
 * (`content/docs/journal/index.mdx`). Same look as a fumadocs `<Card href>`,
 * but the shell is an `<article>`, not an `<a>`: the title is the paper link,
 * and the citation can keep a DOI `<a>` plus the copy `<button>` without
 * nesting interactive elements inside a link. Nested `<a>`/`<button>` inside
 * fumadocs' linked card made the browser rewrite the SSR DOM (HTML5 parsing
 * closes the outer link early), which threw React #418 on `/journal`.
 *
 * Registered in `mdx-components.tsx`. Sit these inside `<Cards>` the same way
 * as `<Card>`.
 */
import type { ReactNode } from "react"

export function JournalPaperCard({
  title,
  description,
  href,
  children,
}: {
  title: string
  description: string
  href: string
  children?: ReactNode
}) {
  return (
    <article
      data-journal-paper-card=""
      className="not-prose flex flex-col rounded-xl border bg-fd-card p-4 text-fd-card-foreground transition-colors @max-lg:col-span-full hover:bg-fd-accent/80"
    >
      <h3 className="mb-1 text-sm font-medium">
        <a href={href} className="text-fd-card-foreground no-underline hover:underline">
          {title}
        </a>
      </h3>
      <p className="my-0! text-sm text-fd-muted-foreground">{description}</p>
      {children ? (
        <div className="text-sm text-fd-muted-foreground prose-no-margin empty:hidden">{children}</div>
      ) : null}
    </article>
  )
}
