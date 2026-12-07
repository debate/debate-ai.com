import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { SharedPlaylistView } from "@debate-ai/videos"
import { getDBFromContext } from "@/lib/database/context"
import { getUserId } from "@/lib/auth/session"
import { resolvePlaylistAccess } from "@/lib/video-playlists/queries"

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
      <SharedPlaylistView playlist={playlist} isOwner={isOwner} />
    </main>
  )
}
