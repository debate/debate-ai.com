import { NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth/admin";
import { getEnv } from "@/lib/env";
import { buildSiteConfig } from "@/lib/admin/site-config";
import { saveSiteConfig, validateSiteConfigChanges } from "@/lib/admin/site-config-save";
import { fail, forbidden, json, loadAll, secretsOf, throttle } from "@/lib/env-manager/http";

const noStore = { "Cache-Control": "no-store" };

/**
 * Admin site configuration — name and domain, Stripe links, plan limits and
 * rate limits. GET returns the editable report (secrets only as set / not set).
 * POST `{ changes: { id, value }[], rebuild? }` commits code values into their
 * TypeScript sources on GitHub and/or applies environment variables, then
 * optionally dispatches the deploy workflow (same path as Environment rebuild).
 */
export async function GET() {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  return NextResponse.json(buildSiteConfig(getEnv), { headers: noStore });
}

export async function POST(request: Request) {
  const access = await adminAccess();
  if (!access) return forbidden();

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return fail("Send the changes as JSON.", 400);

  const parsed = validateSiteConfigChanges(body.changes);
  if ("error" in parsed) return fail(parsed.error, 400, secretValues(body.changes));

  const { db, config, cf, gh } = await loadAll();
  const scrub = [...secretsOf(config), ...secretValues(body.changes)];

  const limited = await throttle(db, "site-config", 10_000);
  if (limited) return limited;

  try {
    const result = await saveSiteConfig({
      db,
      actor: access.email,
      changes: parsed.changes,
      rebuild: body.rebuild === true,
      cf,
      gh,
    });
    if (result.error) return fail(result.error, 400, scrub);
    return json(result);
  } catch (error) {
    return fail(error, 502, scrub);
  }
}

async function adminAccess(): Promise<{ email: string | null } | null> {
  const { isAdmin, email } = await getAdminAccess();
  return isAdmin ? { email } : null;
}

function secretValues(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => typeof item?.id === "string" && String(item.id).includes("secret") && typeof item?.value === "string")
    .map((item) => item.value as string)
    .filter(Boolean);
}
