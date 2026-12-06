import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { videoPlaylistLibraryPath } from "@debate-ai/videos"
import { getDBFromContext } from "@/lib/database/context"
import { getUserId } from "@/lib/auth/session"
import { resolvePlaylistAccess } from "@/lib/video-playlists/queries"
import { SharedPlaylistVideos } from "./_components/SharedPlaylistVideos"

/** Live playlist + session, so it is rendered per request. */
export const dynamic = "force-dynamic"

interface PageProps {
  params: Promise<{ id: string }>
}

async function load(id: string) {
  const db = await getDBFromContext()
  const userId = await getUserId().catch(() => null)
  return { access: await resolvePlaylistAccess(db, id, userId), userId }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params
  const { access } = await load(id)
  if (!access) return { title: "Playlist not found", robots: { index: false, follow: false } }
  const { playlist } = access
  const title = `${playlist.name} | Playlist | Debate AI`
  const description = playlist.ownerName
    ? `A video playlist by ${playlist.ownerName} on Debate AI.`
    : "A shared video playlist on Debate AI."
  return {
    title,
    description,
    alternates: { canonical: `/videos/playlists/${playlist.id}` },
    openGraph: { title, description, url: `/videos/playlists/${playlist.id}`, type: "website" },
    robots: playlist.isPublic ? undefined : { index: false, follow: false },
  }
}

export default async function SharedPlaylistPage({ params }: PageProps) {
  const { id } = await params
  const { access } = await load(id)
  if (!access) notFound()
  const { playlist, isOwner } = access

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      {!playlist.isPublic ? (
        <p role="status" className="mb-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          This playlist is private. Only you can see it.
          {isOwner ? " Turn on “Make this playlist public” on My Playlists to share the link." : ""}
        </p>
      ) : null}

      <header className="space-y-2">
        <p className="text-sm text-muted-foreground">
          <Link href="/videos/favorites" className="underline-offset-2 hover:underline">
            My Playlists
          </Link>
          {" · "}
          Shared playlist
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">{playlist.name}</h1>
        <p className="text-sm text-muted-foreground">
          {playlist.videoIds.length} {playlist.videoIds.length === 1 ? "video" : "videos"}
          {playlist.ownerName ? ` · by ${playlist.ownerName}` : ""}
          {isOwner ? " · you own this playlist" : ""}
        </p>
        {isOwner ? (
          <p className="text-sm">
            <Link
              href={videoPlaylistLibraryPath(playlist.id)}
              className="font-medium text-primary underline-offset-2 hover:underline"
            >
              Open in My Playlists
            </Link>
            <span className="text-muted-foreground"> to rename it, change its videos or its sharing.</span>
          </p>
        ) : null}
      </header>

      <section className="mt-8" aria-labelledby="shared-playlist-videos">
        <h2 id="shared-playlist-videos" className="sr-only">
          Videos in this playlist
        </h2>
        <SharedPlaylistVideos videoIds={playlist.videoIds} />
      </section>
    </main>
  )
}
