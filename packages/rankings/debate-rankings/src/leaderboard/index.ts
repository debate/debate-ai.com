/**
 * @fileoverview The rankings UI: the leaderboard, team and school profile
 * pages, the matchup simulator, team labels, follows and "my ranked teams".
 * A separate entry point from the package root, which stays free of React so
 * the Worker can import the rating helpers without pulling UI code in.
 *
 * Profile pages show a Videos section only when the host wraps them in
 * {@link ProfileVideosProvider} with `ProfileVideos` from `@debate-ai/videos`,
 * and Prediction markets when the host wraps them in
 * {@link ProfileTeamMarketsProvider} with a markets component from
 * `@debate-ai/predictions`. The who-debated-whom chart lists matching videos
 * when the host wraps the rankings page in {@link HeadToHeadVideosProvider}
 * with `HeadToHeadVideos`. The All time listings show the All Time Greatest
 * Legends banner when the host wraps them in {@link GoatLegendsBannerProvider}
 * with `GoatSparklesHeading` from `@debate-ai/videos`.
 * @module debate-rankings/leaderboard
 */

export { LeaderboardPanel } from "./RankingsLeaderboardPanel";
export {
  RANKINGS_PATH,
  LEGACY_RANKINGS_PATHS,
  COLLEGE_POLICY_RANKINGS_SLUG,
  canonicalRankingsHref,
  rankingsFormatFromPath,
  rankingsFormatId,
  rankingsHref,
  rankingsPathSlug,
} from "./rankingsUrl";
export { ParliRankingsSection } from "./ParliRankingsSection";
export { ParliAllTimeRankings, ParliAllTimeList } from "./ParliAllTimeRankings";
export { CollegeParliRankingsSection } from "./CollegeParliRankingsSection";
export { CollegeParliAllTimeRankings, CollegeParliAllTimeList } from "./CollegeParliAllTimeRankings";
export { TeamProfilePage, SchoolProfilePage, ProfileHandlePage } from "./profile/RankingProfiles";
export {
  TEAM_SIDE_CLASS,
  TEAM_SIDE_SURFACE_CLASS,
  TeamCodeLabel,
  TeamHoverCard,
  TeamHoverProvider,
  TeamRankBadge,
  rankBadgeScale,
  teamRankStats,
  TeamLabel,
  type TeamCodeLabelProps,
  type TeamLabelProps,
  type TeamRankingRow,
  type TeamSide,
} from "./team-label/TeamLabel";
export { RatingBadge, RATING_BADGE_CLASS, ratingBadgeTitle } from "./RatingBadge";
export { MatchupSimulator, type MatchupSimulatorProps } from "./profile/MatchupSimulator";
export { MyRankedTeamsSettings } from "./profile/MyRankedTeamsSettings";
export {
  SCHOOL_ART_KEYS,
  readSchoolArtSetting,
  setSchoolArtSetting,
  subscribeSchoolArtSettings,
  useSchoolArtSetting,
  useSchoolLogo,
  useShowSchoolLogos,
  useShowSchoolMascots,
  type SchoolArtKind,
} from "./lib/school-art-settings";
export {
  EMPTY_MY_RANKED_TEAMS,
  MY_TEAM_ROLES,
  getMyRankedTeams,
  normalizeMyRankedTeamsPatch,
  parseMyRankedTeams,
  serializeMyRankedTeams,
  validateMyRankedTeams,
  type MyRankedTeams,
  type MyTeamRole,
} from "./my-ranked-teams/my-ranked-teams";
export { useMyRankedTeams } from "./my-ranked-teams/useMyRankedTeams";
export { FollowButton, type FollowButtonProps } from "./profile/FollowButton";
export type { FollowKind, FollowState, ProfileFollow } from "./follows/profile-follows";
export type { DebateHistory, YearData } from "./leaderboardTypes";
export {
  ProfileVideos,
  ProfileVideosProvider,
  type ProfileVideosProps,
} from "./profile/ProfileVideosSlot";
export {
  ProfileTeamMarkets,
  ProfileTeamMarketsProvider,
  useHasProfileTeamMarkets,
  type ProfileTeamMarketsProps,
} from "./profile/ProfileTeamMarketsSlot";
export {
  HeadToHeadVideos,
  HeadToHeadVideosProvider,
  type HeadToHeadVideosProps,
} from "./network/HeadToHeadVideosSlot";
export {
  GoatLegendsBanner,
  GoatLegendsBannerProvider,
  type GoatLegendsBannerProps,
} from "./GoatLegendsBannerSlot";
export { formatCount } from "../format-count";
export { ViewCount } from "../view-count";
export {
  SIDEBAR_RANKING_DATASET_IDS,
  seasonRankedEntryTotal,
} from "./seasonRankedEntryTotal";
export { useSeasonRankingsSidebarCount } from "./hooks/useSeasonRankingsSidebarCount";
export {
  TournamentResultsPanel,
  TOURNAMENT_FINISH_LABELS,
  TOURNAMENT_RESULTS_PATH,
  buildTournamentResultOpenHref,
  type TournamentResultsPanelProps,
} from "./standings/TournamentResultsPanel";
