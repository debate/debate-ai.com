"use client"

/**
 * @fileoverview The organization's publishing desk at `/org/<slug>/manage`:
 * a post list (drafts and published), a Markdown editor with live preview,
 * and — for owners and admins — the About form with the switches for whether
 * the page is public and whether plain members may publish.
 *
 * Everything goes through `/api/organizations/blog/<slug>` (see
 * `app/api/organizations/blog`); the server decides who may do what, this
 * component only hides what a viewer cannot use.
 */

import Link from "next/link"
import { useCallback, useEffect, useMemo, useState } from "react"
import { Button } from "@debate-ai/webview/ui/primitives/button"
import { Input } from "@debate-ai/webview/ui/primitives/input"
import { renderPostMarkdown, slugify } from "@/lib/organizations/blog"
import type { OrganizationPage, PostDetail, PostSummary } from "@/lib/organizations/blog-queries"
import { PostBody } from "../../../_components/post-body"

interface Viewer {
  signedIn: boolean
  role: string | null
  canPublish: boolean
  canManage: boolean
}

type Load =
  | { state: "loading" }
  | { state: "missing" }
  | { state: "ready"; org: OrganizationPage; viewer: Viewer }

interface Draft {
  /** The slug the post is stored under; `null` for a post not saved yet. */
  savedSlug: string | null
  title: string
  slug: string
  slugTouched: boolean
  coverImage: string
  body: string
  status: "draft" | "published"
}

const EMPTY_DRAFT: Draft = { savedSlug: null, title: "", slug: "", slugTouched: false, coverImage: "", body: "", status: "draft" }

async function api<T>(url: string, init?: RequestInit): Promise<{ ok: true; data: T } | { ok: false; error: string; status: number }> {
  try {
    const response = await fetch(url, {
      ...init,
      headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) return { ok: false, error: (data as { error?: string }).error ?? "Something went wrong.", status: response.status }
    return { ok: true, data: data as T }
  } catch {
    return { ok: false, error: "Could not reach the server.", status: 0 }
  }
}

const field = "w-full rounded-md border bg-background px-3 py-2 text-sm"

export function OrgManager({ slug }: { slug: string }) {
  const base = `/api/organizations/blog/${encodeURIComponent(slug)}`
  const [load, setLoad] = useState<Load>({ state: "loading" })
  const [tab, setTab] = useState<"posts" | "about">("posts")

  const refreshOrg = useCallback(async () => {
    const res = await api<{ organization: OrganizationPage; viewer: Viewer }>(base)
    setLoad(res.ok ? { state: "ready", org: res.data.organization, viewer: res.data.viewer } : { state: "missing" })
  }, [base])

  useEffect(() => {
    void refreshOrg()
  }, [refreshOrg])

  if (load.state === "loading") return <p className="mx-auto max-w-4xl px-4 py-10 text-sm text-muted-foreground">Loading…</p>
  if (load.state === "missing") {
    return (
      <main className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="text-2xl font-semibold">Organization not found</h1>
        <p className="mt-2 text-sm text-muted-foreground">There is no organization at this address, or its page is not visible to you.</p>
      </main>
    )
  }

  const { org, viewer } = load
  if (!viewer.signedIn || !viewer.canPublish) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="text-2xl font-semibold">{org.name}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {viewer.signedIn
            ? "You do not have permission to publish for this organization. Ask an owner or admin to let members publish."
            : "Sign in with an account that can publish for this organization."}
        </p>
        <Link href={`/org/${org.slug}`} className="mt-4 inline-block text-sm font-medium underline">
          Back to {org.name}
        </Link>
      </main>
    )
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{org.name}</h1>
          <p className="text-sm text-muted-foreground">
            Publishing desk ·{" "}
            <Link href={`/org/${org.slug}`} className="underline">
              View page
            </Link>
          </p>
        </div>
        {viewer.canManage ? (
          <div role="tablist" aria-label="Sections" className="flex gap-1 rounded-lg border p-1 text-sm">
            {(["posts", "about"] as const).map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`rounded-md px-3 py-1.5 font-medium ${tab === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}
              >
                {id === "posts" ? "Posts" : "About & settings"}
              </button>
            ))}
          </div>
        ) : null}
      </header>

      <div className="mt-6">
        {tab === "posts" || !viewer.canManage ? <PostsDesk base={base} org={org} /> : <AboutForm base={base} org={org} onSaved={refreshOrg} />}
      </div>
    </main>
  )
}

function PostsDesk({ base, org }: { base: string; org: OrganizationPage }) {
  const [posts, setPosts] = useState<PostSummary[] | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [message, setMessage] = useState<{ kind: "error" | "ok"; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    const res = await api<{ posts: PostSummary[] }>(`${base}/posts?status=all&limit=50`)
    if (res.ok) setPosts(res.data.posts)
    else setMessage({ kind: "error", text: res.error })
  }, [base])

  const edit = useCallback(
    async (postSlug: string) => {
      const res = await api<{ post: PostDetail }>(`${base}/posts/${encodeURIComponent(postSlug)}`)
      if (!res.ok) return setMessage({ kind: "error", text: res.error })
      const { post } = res.data
      setMessage(null)
      setDraft({
        savedSlug: post.slug,
        title: post.title,
        slug: post.slug,
        slugTouched: true,
        coverImage: post.coverImage ?? "",
        body: post.body,
        status: post.status,
      })
    },
    [base],
  )

  useEffect(() => {
    void refresh()
    const wanted = new URLSearchParams(window.location.search).get("post")
    if (wanted) void edit(wanted)
  }, [refresh, edit])

  const save = async (status: "draft" | "published") => {
    if (!draft) return
    setBusy(true)
    setMessage(null)
    const payload = {
      title: draft.title,
      body: draft.body,
      coverImage: draft.coverImage.trim() || null,
      status,
      ...(draft.slugTouched || draft.savedSlug ? { slug: draft.slug } : {}),
    }
    const res = draft.savedSlug
      ? await api<{ post: PostDetail }>(`${base}/posts/${encodeURIComponent(draft.savedSlug)}`, { method: "PATCH", body: JSON.stringify(payload) })
      : await api<{ post: PostDetail }>(`${base}/posts`, { method: "POST", body: JSON.stringify(payload) })
    setBusy(false)
    if (!res.ok) return setMessage({ kind: "error", text: res.error })
    const { post } = res.data
    setDraft({ ...draft, savedSlug: post.slug, slug: post.slug, slugTouched: true, status: post.status })
    setMessage({ kind: "ok", text: status === "published" ? "Published." : "Saved as a draft." })
    void refresh()
  }

  const remove = async (postSlug: string) => {
    if (!window.confirm("Delete this post for good?")) return
    const res = await api<{ status: string }>(`${base}/posts/${encodeURIComponent(postSlug)}`, { method: "DELETE" })
    if (!res.ok) return setMessage({ kind: "error", text: res.error })
    if (draft?.savedSlug === postSlug) setDraft(null)
    setMessage({ kind: "ok", text: "Post deleted." })
    void refresh()
  }

  const toggle = async (post: PostSummary) => {
    const res = await api<{ post: PostDetail }>(`${base}/posts/${encodeURIComponent(post.slug)}`, {
      method: "PATCH",
      body: JSON.stringify({ status: post.status === "published" ? "draft" : "published" }),
    })
    if (!res.ok) return setMessage({ kind: "error", text: res.error })
    if (draft?.savedSlug === post.slug) setDraft({ ...draft, status: res.data.post.status })
    void refresh()
  }

  return (
    <div className="space-y-6">
      {message ? (
        <p role={message.kind === "error" ? "alert" : "status"} className={`rounded-md border p-3 text-sm ${message.kind === "error" ? "border-destructive/50 text-destructive" : "border-emerald-500/40"}`}>
          {message.text}
        </p>
      ) : null}

      {draft ? (
        <Editor draft={draft} setDraft={setDraft} busy={busy} onSave={save} onClose={() => setDraft(null)} />
      ) : (
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Posts</h2>
          <Button type="button" onClick={() => setDraft({ ...EMPTY_DRAFT })}>
            New post
          </Button>
        </div>
      )}

      {posts === null ? (
        <p className="text-sm text-muted-foreground">Loading posts…</p>
      ) : posts.length === 0 ? (
        <p className="text-sm text-muted-foreground">No posts yet. Write the first one for {org.name}.</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {posts.map((post) => (
            <li key={post.id} className="flex flex-wrap items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{post.title}</p>
                <p className="text-xs text-muted-foreground">
                  <span className={post.status === "published" ? "font-medium text-emerald-600" : "font-medium text-amber-600"}>{post.status === "published" ? "Published" : "Draft"}</span>
                  {" · "}
                  {post.author.name}
                  {" · "}
                  {new Date((post.publishedAt ?? post.updatedAt) * 1000).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" })}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href={`/org/${org.slug}/posts/${post.slug}`} className="rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-muted">
                  View
                </Link>
                <Button type="button" size="sm" variant="outline" onClick={() => edit(post.slug)}>
                  Edit
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => toggle(post)}>
                  {post.status === "published" ? "Unpublish" : "Publish"}
                </Button>
                <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={() => remove(post.slug)}>
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Editor({
  draft,
  setDraft,
  busy,
  onSave,
  onClose,
}: {
  draft: Draft
  setDraft: (draft: Draft) => void
  busy: boolean
  onSave: (status: "draft" | "published") => void
  onClose: () => void
}) {
  const [preview, setPreview] = useState(false)
  const html = useMemo(() => renderPostMarkdown(draft.body), [draft.body])
  const published = draft.status === "published" && draft.savedSlug !== null

  return (
    <section aria-label="Post editor" className="space-y-4 rounded-xl border bg-card p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">{draft.savedSlug ? "Edit post" : "New post"}</h2>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          Close
        </Button>
      </div>

      <label className="block text-sm font-medium">
        Title
        <Input
          className="mt-1"
          value={draft.title}
          maxLength={140}
          onChange={(e) =>
            setDraft({ ...draft, title: e.target.value, slug: draft.slugTouched || draft.savedSlug ? draft.slug : slugify(e.target.value) })
          }
        />
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Slug
          <Input className="mt-1" value={draft.slug} maxLength={80} onChange={(e) => setDraft({ ...draft, slug: slugify(e.target.value), slugTouched: true })} />
          <span className="mt-1 block text-xs font-normal text-muted-foreground">Used in the post&apos;s address. Changing it breaks old links.</span>
        </label>
        <label className="block text-sm font-medium">
          Cover image (optional)
          <Input className="mt-1" type="url" placeholder="https://…" value={draft.coverImage} onChange={(e) => setDraft({ ...draft, coverImage: e.target.value })} />
        </label>
      </div>

      <div>
        <div className="flex items-center justify-between">
          <label htmlFor="post-body" className="text-sm font-medium">
            Body (Markdown)
          </label>
          <div className="flex gap-1 text-xs" role="group" aria-label="Editor view">
            <button type="button" aria-pressed={!preview} onClick={() => setPreview(false)} className={`rounded px-2 py-1 ${!preview ? "bg-muted font-medium" : ""}`}>
              Write
            </button>
            <button type="button" aria-pressed={preview} onClick={() => setPreview(true)} className={`rounded px-2 py-1 ${preview ? "bg-muted font-medium" : ""}`}>
              Preview
            </button>
          </div>
        </div>
        {preview ? (
          <div className="mt-1 min-h-64 rounded-md border bg-background p-4" aria-label="Preview">
            {draft.body.trim() ? <PostBody html={html} /> : <p className="text-sm text-muted-foreground">Nothing to preview yet.</p>}
          </div>
        ) : (
          <textarea
            id="post-body"
            className={`${field} mt-1 min-h-64 font-mono`}
            value={draft.body}
            onChange={(e) => setDraft({ ...draft, body: e.target.value })}
            placeholder={"# Heading\n\nWrite in **Markdown**. Links, lists, quotes and code work."}
          />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {published ? (
          <>
            <Button type="button" disabled={busy} onClick={() => onSave("published")}>
              Update
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => onSave("draft")}>
              Unpublish
            </Button>
          </>
        ) : (
          <>
            <Button type="button" disabled={busy} onClick={() => onSave("published")}>
              Publish
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => onSave("draft")}>
              Save draft
            </Button>
          </>
        )}
      </div>
    </section>
  )
}

function AboutForm({ base, org, onSaved }: { base: string; org: OrganizationPage; onSaved: () => Promise<void> }) {
  const [description, setDescription] = useState(org.description)
  const [website, setWebsite] = useState(org.website ?? "")
  const [location, setLocation] = useState(org.location ?? "")
  const [logo, setLogo] = useState(org.logo ?? "")
  const [links, setLinks] = useState(org.links.map((link) => `${link.label} | ${link.url}`).join("\n"))
  const [isPublic, setIsPublic] = useState(org.isPublic)
  const [membersCanPublish, setMembersCanPublish] = useState(org.membersCanPublish)
  const [message, setMessage] = useState<{ kind: "error" | "ok"; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true)
    setMessage(null)
    const parsedLinks = links
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [first, ...rest] = line.split("|")
        return rest.length ? { label: first!.trim(), url: rest.join("|").trim() } : { label: "", url: line }
      })
    const res = await api(base, {
      method: "PUT",
      body: JSON.stringify({ description, website, location, logo: logo.trim() || null, links: parsedLinks, isPublic, membersCanPublish }),
    })
    setBusy(false)
    if (!res.ok) return setMessage({ kind: "error", text: res.error })
    setMessage({ kind: "ok", text: "Saved." })
    await onSaved()
  }

  return (
    <section aria-label="About and settings" className="space-y-4">
      {message ? (
        <p role={message.kind === "error" ? "alert" : "status"} className={`rounded-md border p-3 text-sm ${message.kind === "error" ? "border-destructive/50 text-destructive" : "border-emerald-500/40"}`}>
          {message.text}
        </p>
      ) : null}
      <label className="block text-sm font-medium">
        About
        <textarea className={`${field} mt-1 min-h-28`} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Website
          <Input className="mt-1" type="url" placeholder="https://…" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </label>
        <label className="block text-sm font-medium">
          Location
          <Input className="mt-1" value={location} maxLength={120} onChange={(e) => setLocation(e.target.value)} />
        </label>
        <label className="block text-sm font-medium sm:col-span-2">
          Logo image URL
          <Input className="mt-1" type="url" placeholder="https://…" value={logo} onChange={(e) => setLogo(e.target.value)} />
        </label>
      </div>
      <label className="block text-sm font-medium">
        Links (one per line, as <code>Label | https://…</code>)
        <textarea className={`${field} mt-1 min-h-20 font-mono`} value={links} onChange={(e) => setLinks(e.target.value)} />
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} />
        <span>
          <span className="font-medium">Make this page public.</span> Anyone can read the page and its published posts, they appear in News, and the member count is shown. Until then only members can see it.
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={membersCanPublish} onChange={(e) => setMembersCanPublish(e.target.checked)} />
        <span>
          <span className="font-medium">Let members publish.</span> Members can write, edit and delete their own posts. Owners and admins can always publish and manage every post.
        </span>
      </label>
      <Button type="button" disabled={busy} onClick={save}>
        Save
      </Button>
    </section>
  )
}
