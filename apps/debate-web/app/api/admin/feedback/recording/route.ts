import { NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth/admin";
import { getDBFromContext } from "@/lib/database/context";
import { getFeedbackRecording } from "@/lib/feedback/recording-storage";
import { ensureFeedbackTable, getFeedbackRecordingKey } from "@/lib/feedback/store";

/**
 * Admin download of a screen recording attached to site feedback.
 *
 * GET ?id=N — streams the WebM/MP4 from R2 when the row has a `recording_key`.
 */
export async function GET(request: Request) {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "id must be a positive integer." }, { status: 400 });
  }

  const db = await getDBFromContext();
  await ensureFeedbackTable(db);
  const key = await getFeedbackRecordingKey(db, id);
  if (!key) return NextResponse.json({ error: "No recording for that feedback." }, { status: 404 });

  const object = await getFeedbackRecording(key);
  if (!object) return NextResponse.json({ error: "Recording file is missing." }, { status: 404 });

  const filename = key.split("/").pop() || "feedback-recording.webm";
  return new NextResponse(object.body, {
    status: 200,
    headers: {
      "Content-Type": object.contentType,
      "Content-Length": String(object.size),
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
