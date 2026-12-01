import Link from "next/link"
import type { OrganizationPage, PostSummary } from "@/lib/organizations/blog-queries"

/** `March 4, 2027` — UTC so the server and the browser print the same day. */
export function formatPostDate(epochSeconds: number): string {
  return new Date(epochSeconds * 1000).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" })
}

/** The organization's logo, or its initials when it has none. */
export function OrgLogo({ name, logo, size = 64 }: { name: string; logo: string | null; size?: number }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join("")
  return logo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={logo} alt={`${name} logo`} width={size} height={size} className="shrink-0 rounded-lg border bg-background object-cover" style={{ width: size, height: size }} />
  ) : (
    <div
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-lg border bg-muted text-lg font-semibold text-muted-foreground"
      style={{ width: size, height: size }}
    >
      {initials || "?"}
    </div>
  )
}

/** The About section: name, logo, description, location, links and member count. */
export function OrgAbout({ org }: { org: OrganizationPage }) {
  return (
    <section aria-labelledby="org-about" className="rounded-xl border bg-card p-5">
      <div className="flex items-start gap-4">
        <OrgLogo name={org.name} logo={org.logo} />
        <div className="min-w-0">
          <h1 id="org-about" className="text-2xl font-semibold leading-tight sm:text-3xl">
            {org.name}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {org.memberCount} {org.memberCount === 1 ? "member" : "members"}
            {org.location ? ` · ${org.location}` : ""}
          </p>
        </div>
      </div>
      {org.description ? <p className="mt-4 whitespace-pre-line text-sm leading-relaxed">{org.description}</p> : null}
      {org.website || org.links.length > 0 ? (
        <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {org.website ? (
            <li>
              <a href={org.website} rel="noopener noreferrer nofollow" className="font-medium underline">
                Website
              </a>
            </li>
          ) : null}
          {org.links.map((link) => (
            <li key={link.url}>
              <a href={link.url} rel="noopener noreferrer nofollow" className="font-medium underline">
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}

/** One post in a feed: cover, title, date, author and excerpt. */
export function OrgPostCard({ orgSlug, post }: { orgSlug: string; post: PostSummary }) {
  const href = `/org/${orgSlug}/posts/${post.slug}`
  return (
    <article className="overflow-hidden rounded-xl border bg-card">
      {post.coverImage ? (
        <Link href={href} tabIndex={-1} aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={post.coverImage} alt="" loading="lazy" className="h-44 w-full object-cover" />
        </Link>
      ) : null}
      <div className="p-5">
        <h3 className="text-lg font-semibold leading-snug">
          <Link href={href} className="hover:underline">
            {post.title}
          </Link>
          {post.status === "draft" ? (
            <span className="ml-2 rounded border px-1.5 py-0.5 align-middle text-[10px] font-medium uppercase text-muted-foreground">Draft</span>
          ) : null}
        </h3>
        <p className="mt-1 text-xs text-muted-foreground">
          {post.publishedAt ? <time dateTime={new Date(post.publishedAt * 1000).toISOString()}>{formatPostDate(post.publishedAt)}</time> : "Not published"}
          {" · "}
          {post.author.name}
        </p>
        {post.excerpt ? <p className="mt-2 text-sm text-muted-foreground">{post.excerpt}</p> : null}
        <Link href={href} className="mt-3 inline-block text-sm font-medium hover:underline">
          Read more →
        </Link>
      </div>
    </article>
  )
}

/** JSON-LD text; `<` would end the script element early. */
export function jsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c")
}
