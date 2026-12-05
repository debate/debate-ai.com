/**
 * @fileoverview The video library's sidebar tree, for pages that are not in
 * the video library.
 *
 * The app has one sidebar: the one the video pages draw — Videos, then the
 * Research / Practice / Coaching / Inference tool sections, then Learning
 * (Strategy Lectures first) via `VideoSidebarTree`. The library pages feed
 * that tree from their own feed state; every other page (the tool pages,
 * /docs, the mobile drawer) mounts it through this wrapper, which reads the
 * same counts itself (`useVideoMeta`, cached, so it costs one request at most).
 *
 * @module components/sidebar-nav/LibrarySidebarTree
 */

"use client";

import { useMemo } from "react";
import { usePathname } from "next/navigation";
import { useVideoMeta } from "../../../hooks/useVideoFeed";
import { VideoSidebarTree } from "./VideoSidebarTree";
import { SIDEBAR_VIDEO_LINKS } from "./sidebar-video-links";

export function LibrarySidebarTree() {
  const pathname = usePathname();
  const { counts } = useVideoMeta();

  const quickLinkCounts = useMemo(
    () =>
      ({
        rounds: counts.rounds,
        lectures: counts.lectures,
        policy: counts.byStyle[1] ?? 0,
        ld: counts.byStyle[3] ?? 0,
        pf: counts.byStyle[2] ?? 0,
        college: counts.byStyle[4] ?? 0,
        topPicks: counts.topPicks,
      }) as Record<string, number>,
    [counts],
  );

  // A library row lights up only when this page is that row's own href.
  const activeId = SIDEBAR_VIDEO_LINKS.find((link) => link.href === pathname)?.id;

  return (
    <VideoSidebarTree
      counts={quickLinkCounts}
      activeId={activeId}
      browsingLectures={pathname?.startsWith("/lectures") ?? false}
    />
  );
}
