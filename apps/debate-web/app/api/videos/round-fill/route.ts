import { NextResponse, type NextRequest } from "next/server";
import { tabroomFetch } from "@/lib/judge-paradigms/tabroom";
import { fillRoundTitleForRequest, type RoundFillInput } from "@/lib/videos/round-title-fill";

/** Longest value accepted for any one text field. */
const MAX_FIELD = 240;
/** Longest description accepted (argument lines live here). */
const MAX_DESCRIPTION = 4_000;

/**
 * Fills a partial debate round title / pairing.
 *
 * Accepts the same fields as a query string (GET) or JSON body (POST):
 * `title`, `channel`, `description`, `tournament`, `roundLevel`, `affTeam`,
 * `negTeam`, `style`, `seasonYear`, `publishedAt`.
 *
 * Order of sources:
 * 1. title/description parse (`readTitleFields`);
 * 2. school → format inference from rankings school lists;
 * 3. site video library search (`getVideoPage` / `/api/videos`);
 * 4. Tabroom (`lookupTabroomResult`);
 * 5. College Debate Results (`lookupCollegeResult`).
 *
 * Only blank fields are filled. Public and read-only — nothing is written.
 */
export async function GET(request: NextRequest) {
  return respond(parseQuery(request));
}

export async function POST(request: NextRequest) {
  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Body must be JSON" }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Body must be a JSON object" }, { status: 400 });
  }
  return respond(parseBody(body as Record<string, unknown>));
}

async function respond(input: RoundFillInput) {
  if (!hasAnyInput(input)) {
    return NextResponse.json(
      { error: "Provide at least a title, tournament, or team name" },
      { status: 400 },
    );
  }

  try {
    const result = await fillRoundTitleForRequest(input, {
      tabroomFetch: tabroomFetch() as never,
      fetch,
    });
    return NextResponse.json(result, {
      headers: { "Cache-Control": "public, max-age=60, s-maxage=300" },
    });
  } catch (error) {
    console.error("round-fill failed", error);
    return NextResponse.json(
      { error: `Round fill failed: ${error instanceof Error ? error.message : String(error)}` },
      { status: 502 },
    );
  }
}

function hasAnyInput(input: RoundFillInput): boolean {
  return Boolean(
    input.title?.trim() ||
      input.tournament?.trim() ||
      input.affTeam?.trim() ||
      input.negTeam?.trim() ||
      input.description?.trim(),
  );
}

function parseQuery(request: NextRequest): RoundFillInput {
  const params = new URL(request.url).searchParams;
  const text = (key: string, max = MAX_FIELD) => {
    const value = params.get(key);
    return value == null ? null : value.slice(0, max);
  };
  const style = Number.parseInt(params.get("style") ?? "", 10);
  const seasonYear = Number.parseInt(params.get("seasonYear") ?? "", 10);
  const publishedAt = text("publishedAt");
  return {
    title: text("title"),
    channel: text("channel"),
    description: text("description", MAX_DESCRIPTION),
    tournament: text("tournament"),
    roundLevel: text("roundLevel"),
    affTeam: text("affTeam"),
    negTeam: text("negTeam"),
    style: Number.isFinite(style) ? style : null,
    seasonYear: Number.isFinite(seasonYear) ? seasonYear : null,
    publishedAt: publishedAt && /^\d{4}-\d{2}-\d{2}/.test(publishedAt) ? publishedAt.slice(0, 10) : null,
  };
}

function parseBody(body: Record<string, unknown>): RoundFillInput {
  const text = (key: string, max = MAX_FIELD) => {
    const value = body[key];
    if (typeof value !== "string") return null;
    return value.slice(0, max);
  };
  const style = typeof body.style === "number" ? body.style : Number.parseInt(String(body.style ?? ""), 10);
  const seasonYear =
    typeof body.seasonYear === "number" ? body.seasonYear : Number.parseInt(String(body.seasonYear ?? ""), 10);
  const publishedAt = text("publishedAt");
  return {
    title: text("title"),
    channel: text("channel"),
    description: text("description", MAX_DESCRIPTION),
    tournament: text("tournament"),
    roundLevel: text("roundLevel"),
    affTeam: text("affTeam"),
    negTeam: text("negTeam"),
    style: Number.isFinite(style) ? style : null,
    seasonYear: Number.isFinite(seasonYear) ? seasonYear : null,
    publishedAt: publishedAt && /^\d{4}-\d{2}-\d{2}/.test(publishedAt) ? publishedAt.slice(0, 10) : null,
  };
}
