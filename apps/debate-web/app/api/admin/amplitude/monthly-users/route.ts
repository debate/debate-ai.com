import { NextResponse, type NextRequest } from "next/server";
import { getAdminAccess } from "@/lib/auth/admin";
import { getMonthlyUsers, parseMetric, parseMonths } from "@/lib/admin/amplitude-users";

/**
 * Monthly active (or new) users from Amplitude's Dashboard REST API, for the
 * chart on Admin → Users. Admins only. `?metric=active|new` (default active)
 * and `?months=1..36` (default 12). Answers 503 `amplitude_not_configured`
 * until AMPLITUDE_API_KEY and AMPLITUDE_SECRET_KEY are set.
 */
export async function GET(request: NextRequest) {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const params = request.nextUrl.searchParams;
  const result = await getMonthlyUsers(parseMetric(params.get("metric")), parseMonths(params.get("months")));
  const headers = { "Cache-Control": "private, no-store" };
  if (result.ok) return NextResponse.json(result.body, { headers });
  return NextResponse.json({ error: result.error, message: result.message }, { status: result.status, headers });
}
