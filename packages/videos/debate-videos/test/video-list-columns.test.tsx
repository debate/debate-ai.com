/**
 * @fileoverview Pins the columns and the tree shape of the list (table)
 * layout for videos.
 *
 * Three things worth a guard here. The obvious one: the round table has no
 * Arguments column — the 1AC/2NR labels ride under the team that ran them in
 * the Aff and Neg cells instead.
 *
 * The one that actually breaks silently: the header is rendered from a
 * column list and the cells from hand-written `<td>`s, so dropping a column
 * from one and not the other shifts every value in the row under the wrong
 * heading without throwing. These count them against each other, across the
 * video rows and the group rows, whose empty matchup cells are a `colSpan`.
 *
 * And the tree itself: round rows are grouped season → tournament → round,
 * so a round's season and tournament are headings above it rather than
 * columns beside it. Lectures, by contrast, are listed flat.
 */

import { describe, it, expect, vi } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import type { VideoType } from "../src/types/videos";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
  useParams: () => ({}),
  usePathname: () => "/videos",
}));

const { VideoListRows, cleanTournamentName } = await import("../src/components/videos/grid/VideoListRows");

/** A round with a tournament and both teams — the full-column layout. */
const identifiableRound: VideoType = [
  "vid-round",
  "Harvard Finals",
  "2025-02-14",
  "Debate Channel",
  1200,
  "",
  1,
  "Harvard",
  "Finals",
  "Team Aff",
  "Team Neg",
  true,
  "2-1",
  "Warming Advantage",
  "Cap K",
  false,
  null,
  2025,
];

/** A round with tournament data on the feed but none of its own: it is listed
 *  under an `Unsorted` tournament group placed by date, and still shows its
 *  own title. */
const bareRound: VideoType = [
  "vid-bare",
  "Untagged Round",
  "2025-01-02",
  "Debate Channel",
  30,
  "",
  1,
  null,
  "Octas",
  null,
  null,
  null,
  null,
  null,
  null,
  false,
  null,
  2025,
];

function renderList(videos: VideoType[], layout?: "round" | "lecture"): string {
  return renderToStaticMarkup(
    createElement(VideoListRows, {
      videos,
      layout,
      videoContainerRef: { current: null },
      onHideVideo: () => {},
      onUnhideVideo: () => {},
      hiddenVideos: new Set<string>(),
    }),
  );
}

function headers(html: string): string[] {
  const headerRow = html.slice(html.indexOf("<thead"), html.indexOf("</thead>"));
  return [...headerRow.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map(([, cell]) =>
    cell
      .replace(/<[^>]*>/g, "")
      .trim(),
  );
}

/** Cell count of the row holding `marker`, counting a `colSpan` as its span. */
function cellCount(html: string, marker: string): number {
  const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(([, row]) => row);
  const row = rows.find((candidate) => candidate.includes(marker));
  expect(row).toBeDefined();
  return [...(row as string).matchAll(/<td[^>]*>/g)].reduce((total, [tag]) => {
    const span = /colspan="(\d+)"/i.exec(tag);
    return total + (span ? Number(span[1]) : 1);
  }, 0);
}

describe("tournament names in round rows", () => {
  it.each([
    ["TOC 2025", "TOC"],
    ["NDT 2025", "NDT"],
    ["Shirley 2024", "Shirley"],
    ["Harvard 2024", "Harvard"],
    ["Northwestern 2024", "Northwestern"],
    ["Greenhill RR", "Greenhill"],
    ["Shirley 2019 Rd 6", "Shirley"],
    ["Tournament of Champions 2019", "TOC"],
    ["ACC Debate Tournament", "ACC"],
  ])("shortens %p to %p", (tournament, expected) => {
    expect(cleanTournamentName(tournament)).toBe(expected)
  })
})

describe("the round list's columns", () => {
  it("carries no Arguments column", () => {
    expect(headers(renderList([identifiableRound]))).not.toContain("Arguments");
  });

  it("shows each side's argument under its team name", () => {
    const html = renderList([identifiableRound]);
    const cells = [...html.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(([, cell]) => cell);
    // The side cells are the ones that hold the argument.
    const aff = cells.find((cell) => cell.includes("Team Aff") && cell.includes("Warming Advantage"));
    const neg = cells.find((cell) => cell.includes("Team Neg") && cell.includes("Cap K"));
    expect(aff).toContain("Warming Advantage");
    expect(aff!.indexOf("Team Aff")).toBeLessThan(aff!.indexOf("Warming Advantage"));
    expect(neg).toContain("Cap K");
    expect(neg!.indexOf("Team Neg")).toBeLessThan(neg!.indexOf("Cap K"));
  });

  it("heads the columns it does render, in order", () => {
    expect(headers(renderList([identifiableRound]))).toEqual([
      "Round",
      "Aff",
      "Neg",
      "Date",
      "Views",
    ]);
  });

  it("prints no date on the season and tournament group rows", () => {
    const html = renderList([identifiableRound]);
    const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(([, row]) => row);
    // Group rows expand/collapse the tree; the playlist trigger also uses
    // aria-expanded, so ignore that control when counting groups.
    const groupRows = rows.filter(
      (row) => row.includes('aria-expanded="') && !row.includes('aria-label="Add to playlist"'),
    );
    expect(groupRows).toHaveLength(2);
    for (const row of groupRows) {
      expect(row).not.toMatch(/[A-Z][a-z]{2} \d{1,2}, \d{4}/);
      expect(row).not.toContain("video-date-badge");
    }
    const videoRow = rows.find((row) => row.includes("Team Aff")) as string;
    expect(videoRow).toContain('data-testid="video-date-badge"');
  });

  it("keeps the round table's Date column width", () => {
    const html = renderList([identifiableRound]);
    const headerRow = html.slice(html.indexOf("<thead"), html.indexOf("</thead>"));
    const widths = [...headerRow.matchAll(/--col-width:\s*(\d+)px/g)].map((match) => match[1]);
    expect(widths).toEqual(["400", "150", "150", "88", "72"]);
  });

  it("gives every row exactly as many cells as there are headers", () => {
    const html = renderList([identifiableRound, bareRound]);
    const columnCount = headers(html).length;
    // A video row, a round with nothing but its title, and a group row —
    // whose empty Aff/Neg pair is one spanned cell.
    expect(cellCount(html, "Team Aff")).toBe(columnCount);
    expect(cellCount(html, "Untagged Round")).toBe(columnCount);
    expect(cellCount(html, "Harvard")).toBe(columnCount);
  });
});

describe("the round list's tree", () => {
  it("heads its rows with the season and the tournament, not the round level", () => {
    const html = renderList([identifiableRound]);
    // Season 2025 is the 24-25 season; the tournament keeps its short name.
    expect(html).toContain("24-25");
    expect(html).toContain("Harvard");
    // The level rides on the row's badge rather than heading a group.
    expect(html).not.toContain('aria-label="Collapse round Finals"');
    expect(html).toContain(">Final</span>");
  });

  it("leaves the title off a round whose tournament, level and teams are recorded", () => {
    const html = renderList([identifiableRound]);
    expect(html).not.toContain(">Harvard Finals</div>");
  });

  it("keeps the title on a round missing any of them", () => {
    const html = renderList([identifiableRound, bareRound]);
    expect(html).toContain(">Untagged Round</div>");
  });

  it("puts the row's actions in the round cell, under its details", () => {
    const html = renderList([identifiableRound]);
    const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(([, row]) => row);
    const row = rows.find((candidate) => candidate.includes("Team Aff")) as string;
    const firstCell = row.slice(0, row.indexOf("</td>"));
    expect(firstCell).toContain('aria-label="Add to playlist"');
    expect(firstCell.indexOf("Harvard")).toBeLessThan(firstCell.indexOf('aria-label="Add to playlist"'));
    expect(html).not.toContain("My Favorites");
  });

  it("sizes the table to its columns rather than the page", () => {
    const html = renderList([identifiableRound]);
    expect(html).toMatch(/<table[^>]*style="--table-width:\d+px;--table-width-phone:calc\(\d+px \+ min\(\d+px, 85vw\)\)"/);
  });

  it("files rounds with no tournament under Unsorted, newest first", () => {
    // Alongside an identifiable round: a feed of nothing but untagged rounds
    // carries no tournament and no teams at all, which is how the table tells
    // a lecture listing apart from an archive of rounds.
    const later = [...bareRound] as VideoType;
    later[0] = "vid-later";
    later[1] = "Later Round";
    later[2] = "2025-03-01";
    const html = renderList([bareRound, identifiableRound, later]);
    // Unsorted's newest round (March) beats Harvard (February), so it heads
    // the season, with March's round above January's inside it.
    expect(html).toContain("Unsorted");
    expect(html.indexOf("Unsorted")).toBeLessThan(html.indexOf("Team Aff"));
    expect(html.indexOf("Later Round")).toBeLessThan(html.indexOf("Untagged Round"));
    expect(html.indexOf("Untagged Round")).toBeLessThan(html.indexOf("Team Aff"));
  });

  it("makes each team name a search for that team", () => {
    const html = renderToStaticMarkup(
      createElement(VideoListRows, {
        videos: [identifiableRound],
        videoContainerRef: { current: null },
        onHideVideo: () => {},
        onUnhideVideo: () => {},
        hiddenVideos: new Set<string>(),
        onSearch: () => {},
      }),
    );
    expect(html).toContain('title="Search for Team Aff"');
    expect(html).toContain('title="Search for Team Neg"');
  });

  it("leaves team names as plain text without a search handler", () => {
    expect(renderList([identifiableRound])).not.toContain("Search for Team Aff");
  });

  it("opens every level, so no video is hidden until a group is collapsed", () => {
    const html = renderList([identifiableRound, bareRound]);
    expect(html).toContain("Team Aff");
    expect(html).toContain("Untagged Round");
  });

  it("leaves the collapse-level control to the toolbar, keeping the header to its columns", () => {
    const html = renderList([identifiableRound]);
    expect(html).not.toContain('aria-label="Collapse one level"');
    expect(html).not.toContain('aria-label="Expand one level"');
    expect(headers(html)).toEqual(["Round", "Aff", "Neg", "Date", "Views"]);
  });
});

describe("the lecture list's columns", () => {
  /** A lecture: no tournament and no teams, so the table reads lecture mode. */
  const lecture: VideoType = [
    "vid-lecture",
    "Critique Basics",
    "2025-03-01",
    "Lecture Channel",
    500,
    "",
    "Critique / Critical Theory",
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    false,
    null,
    2025,
  ];

  it("keeps Views beside Date, without a wide gap", () => {
    const html = renderList([lecture]);
    const headerRow = html.slice(html.indexOf("<thead"), html.indexOf("</thead>"));
    const ths = [...headerRow.matchAll(/<th\s([^>]*)>/g)].map(([, attrs]) => attrs);
    // Library stays wide; Date and Views are only as wide as their contents,
    // and the padding on the edge they share is a few pixels.
    expect(ths.map((attrs) => /--col-width:\s*(\d+)px/.exec(attrs)?.[1])).toEqual(["400", "64", "72"]);
    expect(ths[1]).toContain("pr-1");
    expect(ths[2]).toContain("pl-1");
    expect(ths[2]).not.toContain("text-right");
    const body = html.slice(html.indexOf("<tbody"));
    const cells = [...body.matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/g)];
    const viewsCell = cells.find(([, , inner]) => inner.includes("data-view-tier"));
    expect(viewsCell?.[1]).toContain("pl-1.5");
    expect(viewsCell?.[1]).not.toContain("text-right");
    const dateCell = cells.find(([, , inner]) => inner.includes("data-testid=\"video-date-badge\""));
    expect(dateCell?.[1]).toContain("pl-3");
    expect(dateCell?.[1]).toContain("pr-0");
  });

  it("keeps its own set, which never had an Arguments column", () => {
    const html = renderList([lecture]);
    const columnHeaders = headers(html);
    expect(columnHeaders).toEqual(["Library", "Date", "Views"]);
    expect(cellCount(html, "Critique Basics")).toBe(columnHeaders.length);
  });

  it("names the channel and the category on every row, at every width", () => {
    // The two things a lecture listing is scanned by. They head the groups a
    // lecture sits in and ride on the row's own second tier, so neither is
    // dropped at a narrow width.
    const html = renderList([lecture]);
    expect(html).toContain("Lecture Channel");
    expect(html).toContain("Critique / Critical Theory");
  });

  it("keeps every column at every width, scrolling sideways on a phone", () => {
    // Below `sm` the columns used to be `hidden … sm:table-cell`, which left a
    // phone with no way to see a round's Aff, Neg, Date or Views.
    for (const html of [renderList([lecture]), renderList([identifiableRound])]) {
      expect(html).not.toContain("sm:table-cell");
      expect(html).toContain("overflow-x-auto");
    }
  });

  it("sits the Views cell against the Date badge, with no padding between them", () => {
    const html = renderList([lecture]);
    const row = html.slice(html.indexOf("<tbody"));
    const dateCell = /<td class="([^"]*)"[^>]*>(?:(?!<\/td>)[\s\S])*video-date-badge/.exec(row);
    expect(dateCell?.[1]).toBeDefined();
    const dateClasses = dateCell?.[1]?.split(" ") ?? [];
    expect(dateClasses).toContain("pr-0");
    expect(dateClasses).not.toContain("px-3");

    const viewsCell = /<\/td><td class="([^"]*)"[^>]*><span class="[^"]*rounded bg-muted/.exec(row);
    const viewsClasses = viewsCell?.[1]?.split(" ") ?? [];
    expect(viewsClasses).not.toContain("text-right");
    expect(viewsClasses).toContain("pl-1.5");
    // The header over it leaves its text on the left too, over the cell's.
    const viewsHeader = /<th[^>]*class="([^"]*)"[^>]*>(?:(?!<\/th>)[\s\S])*Views/.exec(html);
    expect(viewsHeader?.[1]?.split(" ")).not.toContain("text-right");
  });

  it("gives the video row its thumbnail, at every width", () => {
    const html = renderList([lecture]);
    expect(html).toContain("https://img.youtube.com/vi/vid-lecture/mqdefault.jpg");
    // The thumbnail used to be `hidden … sm:block`, which left a phone
    // picking videos out of a column of titles.
    const thumbnail = /<span class="([^"]*aspect-video[^"]*)"/.exec(html);
    expect(thumbnail?.[1]).toBeDefined();
    // The utility itself, not `overflow-hidden`.
    expect(thumbnail?.[1]?.split(" ")).not.toContain("hidden");
  });

  it("leaves the video's own blurb out of the row", () => {
    // Library list/grid layouts show titles and metadata only — the YouTube
    // description stays on the watch page, not under each row title.
    const described: VideoType = [...lecture] as VideoType;
    described[5] = "Why the perm is not a test of competition.";
    expect(renderList([described])).not.toContain("Why the perm is not a test of competition.");
  });

  it("lists lectures flat, with no group rows or collapse control", () => {
    const html = renderList([lecture]);
    // Playlist triggers use aria-expanded for their menu; assert flatness via
    // the tree collapse control and row count instead.
    expect(html).not.toContain('aria-label="Collapse one level"');
    expect(html).not.toMatch(/aria-label="(?:Collapse|Expand) (?:season|tournament|channel)/);
    // One header row and one video row — no season/channel/category rows.
    const bodyRows = html.slice(html.indexOf("<tbody")).match(/<tr[^>]*>/g) ?? [];
    expect(bodyRows).toHaveLength(1);
  });

  it("stays flat on a lecture page even when a video carries round data", () => {
    // Without `layout` one round in the feed flips the whole table to the
    // season → tournament → round tree; a lectures page says what it lists.
    const html = renderList([lecture, identifiableRound], "lecture");
    expect(headers(html)).toEqual(["Library", "Date", "Views"]);
    expect(html).not.toContain('aria-label="Collapse one level"');
    expect(html).not.toMatch(/aria-label="(?:Collapse|Expand) (?:season|tournament|channel)/);
    const bodyRows = html.slice(html.indexOf("<tbody")).match(/<tr[^>]*>/g) ?? [];
    expect(bodyRows).toHaveLength(2);
  });
});
