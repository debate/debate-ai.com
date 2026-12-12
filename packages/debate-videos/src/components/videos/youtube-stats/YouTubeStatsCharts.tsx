/**
 * @fileoverview YouTube channel tables and view/video charts for the stats
 * modal on the video results page.
 * @module components/youtube-stats/YouTubeStatsCharts
 */

"use client";

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  LineChart,
  Line,
} from "recharts";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../../ui/primitives/table";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "../../../ui/charts/chart";
import type { ChartConfig } from "../../../ui/charts/chart";
import { formatCount } from "@debate-ai/rankings/src/format-count"
import { ViewCount } from "@debate-ai/rankings/src/view-count"

/** `/api/youtube-stats` body consumed by the charts and modal. */
export interface YouTubeStats {
  summary: {
    totalViews: number;
    totalVideos: number;
    totalChannels: number;
    totalDebateStyles: number;
  };
  byChannel: Array<{
    channel: string;
    totalViews: number;
    videoCount: number;
    avgViewsPerVideo: number;
  }>;
  byDebateStyle: Array<{
    debateStyle: string;
    totalViews: number;
    videoCount: number;
    avgViewsPerVideo: number;
  }>;
  byYear: Array<{
    year: string;
    totalViews: number;
    videoCount: number;
    avgViewsPerVideo: number;
  }>;
  byElimRound?: Array<{
    round: string;
    totalViews: number;
    videoCount: number;
    avgViewsPerVideo: number;
  }>;
}

const chartConfig = {
  views: {
    label: "Views",
    color: "hsl(220, 70%, 50%)",
  },
  videos: {
    label: "Videos",
    color: "hsl(142, 76%, 45%)",
  },
  avgViews: {
    label: "Avg Views",
    color: "hsl(280, 65%, 55%)",
  },
} satisfies ChartConfig;

export function YouTubeStatsCharts({ stats }: { stats: YouTubeStats }) {
  const topChannelsData = stats.byChannel
    .slice(0, 20)
    .map((ch) => ({
      name: ch.channel,
      views: ch.totalViews,
      videos: ch.videoCount,
      avgViews: ch.avgViewsPerVideo,
    }));

  const recentYears = (stats.byYear || [])
    .filter((y) => {
      const yearNum = parseInt(y.year);
      return !isNaN(yearNum) && yearNum >= 2013 && yearNum <= 2025;
    })
    .map((y) => ({
      year: y.year,
      views: y.totalViews || 0,
      videos: y.videoCount || 0,
      avgViews: y.avgViewsPerVideo || 0,
    }));

  const elimRoundData = (stats.byElimRound || []).map((round) => ({
    name: round.round,
    views: round.totalViews,
    videos: round.videoCount,
    avgViews: round.avgViewsPerVideo,
  }));

  // Deal the ranking across two columns so the same top-20 list takes roughly
  // half the vertical space on anything wider than a phone.
  const channelMid = Math.ceil(topChannelsData.length / 2);
  const channelColumns = [
    topChannelsData.slice(0, channelMid),
    topChannelsData.slice(channelMid),
  ].filter((column) => column.length > 0);

  const renderChannelTable = (
    channels: typeof topChannelsData,
    rankOffset: number,
  ) => (
    <div className="rounded-md border">
      <Table className="text-xs">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="h-7 w-7 px-1.5">#</TableHead>
            <TableHead className="h-7 px-1.5">Channel</TableHead>
            <TableHead className="h-7 px-1.5 text-right">Total Views</TableHead>
            <TableHead className="h-7 px-1.5 text-right">Videos</TableHead>
            <TableHead className="h-7 px-1.5 text-right">Avg Views/Video</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {channels.map((channel, index) => (
            <TableRow key={channel.name}>
              <TableCell className="px-1.5 py-1 font-medium">{rankOffset + index + 1}</TableCell>
              <TableCell className="max-w-[9rem] truncate px-1.5 py-1 sm:max-w-[12rem]">
                {channel.name}
              </TableCell>
              <TableCell className="px-1.5 py-1 text-right">
                <ViewCount views={channel.views} />
              </TableCell>
              <TableCell className="px-1.5 py-1 text-right">
                {formatCount(channel.videos)}
              </TableCell>
              <TableCell className="px-1.5 py-1 text-right">
                <ViewCount views={channel.avgViews} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="mb-2 text-base font-semibold">YouTube Channel Statistics</h2>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {channelColumns.map((column, columnIndex) => (
            <div key={columnIndex}>
              {renderChannelTable(
                column,
                columnIndex === 0 ? 0 : channelMid,
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Four small summary charts in one grid, rather than four stacked
          full-width panels: each answers one total at a glance, so they read
          side by side instead of one scroll-stop apart. */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div>
          <h3 className="mb-2 text-sm font-medium">Views Over Time (2013-2025)</h3>
          <ChartContainer config={chartConfig} className="h-[180px] w-full">
            <LineChart data={recentYears} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="year" tick={{ fontSize: 9 }} />
              <YAxis tick={{ fontSize: 9 }} width={60} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Line
                type="monotone"
                dataKey="views"
                stroke="var(--color-views)"
                strokeWidth={2}
                dot={{ r: 3 }}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          </ChartContainer>
        </div>

        <div>
          <h3 className="mb-2 text-sm font-medium">Videos Over Time (2013-2025)</h3>
          <ChartContainer config={chartConfig} className="h-[180px] w-full">
            <LineChart data={recentYears} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="year" tick={{ fontSize: 9 }} />
              <YAxis tick={{ fontSize: 9 }} width={40} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Line
                type="monotone"
                dataKey="videos"
                stroke="var(--color-videos)"
                strokeWidth={2}
                dot={{ r: 3 }}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          </ChartContainer>
        </div>

        <div>
          <h3 className="mb-2 text-sm font-medium">Avg Views per Video Over Time (2013-2025)</h3>
          <ChartContainer config={chartConfig} className="h-[180px] w-full">
            <LineChart data={recentYears} margin={{ top: 5, right: 30, left: 10, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="year" tick={{ fontSize: 9 }} />
              <YAxis tick={{ fontSize: 9 }} width={60} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Line
                type="monotone"
                dataKey="avgViews"
                stroke="var(--color-avgViews)"
                strokeWidth={2}
                dot={{ r: 3 }}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          </ChartContainer>
        </div>

        <div>
          <h3 className="mb-2 text-sm font-medium">Avg Views per Video by Elim Round</h3>
          <ChartContainer config={chartConfig} className="h-[180px] w-full">
            <BarChart data={elimRoundData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="name" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 9 }} width={60} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Bar dataKey="avgViews" fill="var(--color-avgViews)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ChartContainer>
        </div>
      </div>
    </div>
  );
}