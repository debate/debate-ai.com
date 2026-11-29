import { NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth/admin";
import { getEnv } from "@/lib/env";
import { buildSiteConfig } from "@/lib/admin/site-config";

/**
 * The read-only site configuration — name and domain, Stripe links, plan
 * limits and rate limits, each with its source — for the admin page's Config
 * section. Secrets are reported as set or not set, never returned.
 */
export async function GET() {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  return NextResponse.json(buildSiteConfig(getEnv), { headers: { "Cache-Control": "no-store" } });
}
