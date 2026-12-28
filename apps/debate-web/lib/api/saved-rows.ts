import { NextResponse } from "next/server";
import { parseSavedRows } from "@debate-ai/webview/lib/api/saved-rows";

/** Re-export: saved-row JSON parsers live in `@debate-ai/webview`. */
export {
  parseSavedRowData,
  parseSavedRows,
  type SavedRowParse,
} from "@debate-ai/webview/lib/api/saved-rows";

/**
 * Answers a "list my saved records" GET with the caller's readable rows.
 *
 * `X-Account-Id` names the account the list belongs to, so a client merge can
 * remember what each account held and spot records deleted on another device
 * (`account-sync/synced-record-baseline.ts`). It is left out when a row
 * couldn't be read: the merge would take the gap for a delete and drop its
 * good local copy.
 */
export function savedRecordsResponse(rows: { data: string }[], accountId: string): NextResponse {
  const records = parseSavedRows(rows);
  return NextResponse.json(records, {
    headers: records.length === rows.length ? { "X-Account-Id": accountId } : undefined,
  });
}
