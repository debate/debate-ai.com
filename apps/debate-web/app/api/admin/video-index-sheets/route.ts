import { NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth/admin";
import { describeError } from "@/lib/database/errors";
import { getVideoIndex } from "@/lib/videos/video-repository";
import {
  exportVideoIndexToSheets,
  readVideoIndexSheetsCredentials,
  videoIndexSheetsStatus,
} from "@/lib/admin/video-index-sheets";

/**
 * Admin export of the whole-library video index into Google Sheets
 * (lib/admin/video-index-sheets.ts).
 *
 * GET  — whether the service-account secrets are set, and the configured
 *        spreadsheet id/url when present.
 * POST — create/update the workbook: worksheets per debate format and per
 *        lecture feature shelf, row-based writes via google-spreadsheet.
 */
export async function GET() {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return NextResponse.json(videoIndexSheetsStatus());
}

export async function POST() {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const credentials = readVideoIndexSheetsCredentials();
  if (!credentials) {
    return NextResponse.json(
      {
        error: "Google Sheets is not configured",
        details:
          "Set Worker secrets GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_PRIVATE_KEY (and optionally GOOGLE_VIDEO_INDEX_SPREADSHEET_ID).",
      },
      { status: 503 },
    );
  }

  try {
    const index = await getVideoIndex(null);
    const result = await exportVideoIndexToSheets({ credentials, index });
    return NextResponse.json(result);
  } catch (error) {
    console.error("Error exporting video index to Google Sheets:", error);
    return NextResponse.json(
      { error: "Export failed", details: describeError(error) },
      { status: 500 },
    );
  }
}
