/**
 * @fileoverview Client helpers for leaving a message on a school page and for
 * coaches reading those messages after they claim the school.
 *
 * @module lib/schools/school-messages
 */

/** Messages for one school: `/api/schools/<slug>/messages`. */
export const schoolMessagesPath = (slug: string) => `/api/schools/${encodeURIComponent(slug)}`

export const MAX_SCHOOL_MESSAGE_LENGTH = 2000

/** One message as the coach inbox shows it. */
export interface SchoolMessage {
  id: number
  body: string
  senderName: string
  senderId: string
  /** Epoch milliseconds. */
  createdAt: number
  readAt: number | null
}

async function readJson<T>(res: Response, fallback: string): Promise<T> {
  const data = (await res.json().catch(() => null)) as T & { error?: string } | null
  if (!res.ok) throw new Error((data && "error" in data && data.error) || fallback)
  return data as T
}

/** Leaves a message on the school page (signed in). */
export async function sendSchoolMessage(slug: string, body: string): Promise<SchoolMessage> {
  const res = await fetch(`${schoolMessagesPath(slug)}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ body }),
  })
  const data = await readJson<{ message: SchoolMessage }>(res, "Couldn't send your message.")
  return data.message
}

/** Loads messages for a school the viewer coaches (or staff). Marks them read. */
export async function fetchSchoolMessages(slug: string): Promise<SchoolMessage[]> {
  const res = await fetch(`${schoolMessagesPath(slug)}/messages?markRead=1`, { cache: "no-store" })
  if (res.status === 401 || res.status === 403) return []
  const data = await readJson<{ messages: SchoolMessage[] }>(res, "Couldn't load school messages.")
  return data.messages
}
