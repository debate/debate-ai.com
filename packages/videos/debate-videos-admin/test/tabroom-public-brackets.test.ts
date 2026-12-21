/**
 * @fileoverview Public Tabroom brackets: classic results HTML when it is
 * served, otherwise the public tournament backup. A blocked page reports
 * its URL and status.
 */
import { describe, expect, it, vi } from "vite-plus/test";
import { TABROOM_API, TABROOM_SITE } from "../src/lib/hs-results";
import {
  bracketFromDownload,
  loadTabroomPublicBracket,
  parseResultsIndex,
  parseRoundResults,
  TabroomPublicError,
  tabroomDownloadUrl,
  tabroomResultsIndexUrl,
} from "../src/lib/tabroom-public-brackets";
import { loadTabroomBracket } from "../src/lib/tournament-brackets";
import download from "./fixtures/tabroom-public-ucla-download.json";

const INDEX = `<html><body>
  <a href="round_results.mhtml?tourn_id=35001&round_id=9">Semifinals</a>
  <a href="round_results.mhtml?tourn_id=35001&round_id=10">Finals</a>
  <a href="round_results.mhtml?tourn_id=35001&round_id=1">Round 1</a>
</body></html>`;

const FINAL = `<html><table>
  <tr><th>Aff</th><th>Neg</th><th>Decision</th></tr>
  <tr><td>Westlake SS</td><td>Valley Christian YN</td><td>Neg</td></tr>
</table></html>`;

function publicFetch(mode: "html" | "download" | "blocked") {
  return vi.fn(async (url: string | URL | Request) => {
    const href = String(url);
    if (href === tabroomResultsIndexUrl(35001)) {
      if (mode === "html") return new Response(INDEX, { status: 200 });
      return new Response("", { status: 302, headers: { location: "/user/login/login.mhtml?err=You must log in to access this area" } });
    }
    if (href.includes("round_id=10")) return new Response(FINAL, { status: 200 });
    if (href.includes("round_id=9")) {
      return new Response(`<table><tr><td>Academy EL</td><td>Westlake SS</td><td>Neg</td></tr></table>`, { status: 200 });
    }
    if (href === tabroomDownloadUrl(35001)) {
      if (mode === "blocked") return new Response("nope", { status: 503 });
      return new Response(JSON.stringify(download), { status: 200 });
    }
    return new Response("{}", { status: 404 });
  });
}

describe("public Tabroom parsers", () => {
  it("keeps elimination links and skips preliminary rounds", () => {
    expect(parseResultsIndex(INDEX, 35001).map((row) => row.label)).toEqual(["Semifinals", "Finals"]);
  });

  it("reads aff, neg, and the posted winner from a round page", () => {
    expect(parseRoundResults(FINAL)).toEqual([
      { aff: "Westlake SS", neg: "Valley Christian YN", decision: "NEG", winnerSide: "neg" },
    ]);
  });

  it("builds elim debates from the public backup and drops prelims", () => {
    const rounds = bracketFromDownload(download, 3);
    expect(rounds.map((round) => round.label)).toEqual(["Finals"]);
    expect(rounds[0]?.debates[0]).toMatchObject({
      aff: "Westlake SS",
      neg: "Valley Christian YN",
      decision: "NEG 2-1",
      winnerSide: "neg",
    });
  });
});

describe("loadTabroomPublicBracket", () => {
  it("uses classic results pages when Tabroom serves them", async () => {
    const bracket = await loadTabroomPublicBracket(35001, "UCLA Invitational", 3, publicFetch("html"));
    expect(bracket.rounds.map((round) => round.label)).toEqual(["Semifinals", "Finals"]);
    expect(bracket.rounds.at(-1)?.debates[0]?.winnerSide).toBe("neg");
  });

  it("falls back to the public backup when the results page redirects to login", async () => {
    const bracket = await loadTabroomPublicBracket(35001, "UCLA Invitational", 3, publicFetch("download"));
    expect(bracket.tournamentName).toBe("UCLA Invitational");
    expect(bracket.rounds[0]?.debates[0]).toMatchObject({ aff: "Westlake SS", winnerSide: "neg" });
  });

  it("names the blocked URL and status when no public source works", async () => {
    await expect(loadTabroomPublicBracket(35001, "UCLA Invitational", 3, publicFetch("blocked"))).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof TabroomPublicError &&
        error.message.includes(`${TABROOM_SITE}/index/tourn/results/index.mhtml?tourn_id=35001 returned 302`) &&
        error.message.includes(`${TABROOM_SITE}/api/download_data.mhtml?tourn_id=35001 returned 503`),
    );
  });
});

describe("loadTabroomBracket public fallback", () => {
  it("loads the public bracket when the signed-in rounds API returns 401", async () => {
    const fetcher = vi.fn(async (url: string | URL | Request) => {
      const href = String(url);
      if (href === `${TABROOM_API}/rest/tourns/35001/invite`) {
        return new Response(JSON.stringify({ id: 35001, name: "UCLA Invitational", Events: [] }), { status: 200 });
      }
      if (href.startsWith(TABROOM_API)) return new Response("{}", { status: 401 });
      return publicFetch("download")(href);
    });
    const bracket = await loadTabroomBracket(35001, "UCLA Invitational", 3, fetcher);
    expect(bracket.rounds[0]?.label).toBe("Finals");
    expect(bracket.rounds[0]?.debates[0]?.neg).toBe("Valley Christian YN");
  });
});
