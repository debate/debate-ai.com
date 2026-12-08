/**
 * @fileoverview Recent media surfaces for the features page.
 *
 * Compact horizontal lists on the homepage: `LATEST_VIDEOS` — the ten most
 * recently uploaded videos — plus Topic Starter outline files and full debates
 * (Aff + Neg speech docs stored) from `/api/homepage/latest-outlines` and
 * `/api/homepage/latest-full-debates`. They scroll left-to-right through a
 * `Marquee` track. Outline and full-debate tiles stay short (title essentials,
 * no channel/uploader or date). Latest-video tiles keep a compact
 * `aspect-video` thumb (`w-[148px]` / `sm:w-[176px]`) so more items fit in the
 * strip while titles clamp to two lines.
 *
 * @module features/recent-media
 */

export interface RecentVideo {
  id: string;
  /** The round's generated name (year, tournament, round, teams), or a
   * lecture's own title — never the raw YouTube upload title for a round. */
  title: string;
  channel: string;
  thumbnail: string;
  uploaded: string;
  /** The video's page in the site's library, never YouTube. */
  watchUrl: string;
  duration: string;
}

/**
 * Fallback catalog used after `/api/homepage/latest-videos` fails or returns
 * nothing: the ten most recently uploaded videos, newest first. While the
 * request is in flight the homepage marquee shows four Skeleton tiles instead.
 */
export const LATEST_VIDEOS: RecentVideo[] = [
  {
    id: "XB0tzpBUEKQ",
    title: "Debate AI video intro",
    channel: "Debate AI",
    thumbnail: "https://i.imgur.com/mVdcP7Y.png",
    uploaded: "3 days ago",
    watchUrl: "/videos",
    duration: "4:12",
  },
  {
    id: "9bZkp7q19f0",
    title: "Public Forum rebuttal drill — flow like a pro",
    channel: "Debate AI",
    thumbnail: "https://i.imgur.com/6GGd87d.png",
    uploaded: "5 days ago",
    watchUrl: "/videos",
    duration: "6:40",
  },
  {
    id: "kffacxfA7G4",
    title: "Lincoln Douglas value criterion masterclass",
    channel: "Debate AI",
    thumbnail: "https://i.imgur.com/eIQB4Sp.png",
    uploaded: "1 week ago",
    watchUrl: "/videos",
    duration: "8:15",
  },
  {
    id: "dQw4w9WgXcQ",
    title: "Policy cross-examination: the three questions that win rounds",
    channel: "Debate AI",
    thumbnail: "https://i.imgur.com/LJ5hBjh.png",
    uploaded: "1 week ago",
    watchUrl: "/videos",
    duration: "7:03",
  },
  {
    id: "oHg5SJYRHA0",
    title: "Building a CARDS research outline in under ten minutes",
    channel: "Debate AI",
    thumbnail: "https://i.imgur.com/VbJF0Bx.png",
    uploaded: "2 weeks ago",
    watchUrl: "/videos",
    duration: "5:50",
  },
  {
    id: "jNQXAC9IVRw",
    title: "PF case construction: claims, warrants, impacts",
    channel: "Debate AI",
    thumbnail: "https://i.imgur.com/aTwWxWz.png",
    uploaded: "2 weeks ago",
    watchUrl: "/videos",
    duration: "9:22",
  },
  {
    id: "YQHsXM4C9vI",
    title: "LD framework debate: how to win the value",
    channel: "Debate AI",
    thumbnail: "https://i.imgur.com/eIQB4Sp.png",
    uploaded: "3 weeks ago",
    watchUrl: "/videos",
    duration: "7:48",
  },
  {
    id: "kJQP7kiw5Fk",
    title: "Policy advantage solvency workshop",
    channel: "Debate AI",
    thumbnail: "https://i.imgur.com/6GGd87d.png",
    uploaded: "3 weeks ago",
    watchUrl: "/videos",
    duration: "10:05",
  },
  {
    id: "V32k1Xg2yXk",
    title: "Reading the judge: adapting mid-round",
    channel: "Debate AI",
    thumbnail: "https://i.imgur.com/LJ5hBjh.png",
    uploaded: "1 month ago",
    watchUrl: "/videos",
    duration: "4:56",
  },
  {
    id: "mzM0eY2v7Rs",
    title: "Topic analysis: this month's PF resolution",
    channel: "Debate AI",
    thumbnail: "https://i.imgur.com/mVdcP7Y.png",
    uploaded: "1 month ago",
    watchUrl: "/videos",
    duration: "12:30",
  },
];

/** One tile in the homepage "Latest full debates" marquee. */
export interface RecentFullDebate {
  id: string;
  title: string;
  body: string;
  /**
   * Deep link into Debate FIAT with both Aff and Neg caselist document ids
   * (`/debate?affDoc=&negDoc=&style=…`), or the Aff school profile as fallback.
   */
  href: string;
  format: string;
  formatLabel: string;
  tournament: string;
  round: string;
  timestamp: number;
  caselistLabel: string;
  aff: { school: string; team: string; cardCount: number; documentId?: number | null };
  neg: { school: string; team: string; cardCount: number; documentId?: number | null };
}
