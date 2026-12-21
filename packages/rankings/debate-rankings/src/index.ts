/**
 * @fileoverview Web UI entry point for the rankings.
 *
 * `packages/rankings/debate-rankings-sync-data` is a git submodule of upstream
 * github.com/debate/debate-rankings, kept byte-for-byte as upstream ships it so
 * `git submodule update --remote` is all a refresh takes. Upstream ships only
 * the Python pipeline and its CSVs, so the typed dataset list and CSV loader
 * live here (see `upstream.ts`), as does what only this site needs — matching
 * a round video's team label to a rankings row. The web UI imports from this
 * package rather than the submodule directly. Ratings are also shifted here
 * (see `rating-offset.ts`).
 * @module debate-rankings
 */

export * from "./upstream";
export {
  SIDE_BIAS_AFF_LABELS,
  SIDE_BIAS_CHAMPIONSHIPS,
  SIDE_BIAS_CHAMPIONSHIP_NAMES,
  SIDE_BIAS_FORMATS,
  SIDE_BIAS_FORMAT_BY_DATASET,
  SIDE_BIAS_FORMAT_LABELS,
  SIDE_BIAS_YEARS,
  championshipSideBias,
  championshipTournament,
  countRounds,
  emptySideBiasDataset,
  hasSideBiasData,
  loadSideBiasDataset,
  resetSideBiasDatasetForTests,
  SIDE_BIAS_PATH,
  sideBiasRates,
  sideBiasSeries,
  sideBiasYearRange,
  sumCounts,
  type ChampionshipRound,
  type SideBiasCounts,
  type SideBiasDataset,
  type SideBiasFormat,
  type SideBiasRates,
  type SideBiasRecord,
  type SideBiasSeries,
  type SideBiasSeriesPoint,
} from "./side-bias";
// The site shows ratings shifted and scaled from upstream's (see rating-offset.ts).
// `loadCsvRankingDataset` is the bundled-CSV loader; the official
// `loadRankingDataset` below (from extinction.ts) takes precedence over the
// star re-export's.
export {
  RATING_DIVISOR,
  RATING_KNEE,
  RATING_KNEE_ELO,
  RATING_MAX,
  RATING_MIN,
  RATING_OFFSET,
  RATING_TOP_DIVISOR,
  RATING_TOP_HARDNESS,
  LEGACY_RATING_MAX,
  UNBALANCED_RATING_MAX,
  toBalancedSiteRating,
  eloFromSiteRating,
  siteRatingUnclamped,
  loadCsvRankingDataset,
  offsetEntryRatings,
  rankBySiteRating,
  offsetFieldStatistics,
  toSiteRating,
  formatSiteRating,
  RATING_DISPLAY_DIVISOR,
} from "./rating-offset";
// Balance: what a team needs besides Elo to be rated 10.0 (see rating-balance.ts).
export * from "./rating-balance";
// How the Elo rating is made: constants, helpers and the LaTeX formulas the help docs print.
export * from "./rating-method";
// Rating badge tiers (silver Top, gold Legend, diamond Perfect 10) a rating earns (shared with RatingBadge).
export * from "./rating-tier";
// The official rankings: live Elo ratings + TOC bids, 2015-16 to now, with the
// CSVs' aff/neg win rates merged into the current season and past-season top-100
// rates from `data/season-side-win-rates/` (see extinction.ts).
export {
  EXTINCTION_BASE_URL,
  EXTINCTION_DATASET_FORMAT,
  EXTINCTION_ELO_SHIFT,
  EXTINCTION_FIRST_SEASON_YEAR,
  EXTINCTION_FORMAT_PREFIX,
  EXTINCTION_PROXY_PATH,
  addPartnerRatings,
  clearExtinctionCache,
  combineDebateData,
  currentRankingSeasonYear,
  extinctionEntries,
  extinctionFileName,
  extinctionFileUrl,
  extinctionSeasonCode,
  getDebateData,
  getDebateDataCached,
  hasExtinctionSeason,
  loadRankingDataset,
  mergeSideWinRates,
  parseSchoolTeamCode,
  type BidTournament,
  type BidsResponse,
  type CombinedDebateData,
  type CombinedTeam,
  type DebateFormat,
  type ExtinctionFileKind,
  type PendingTournament,
  type RatingTeam,
  type RatingsResponse,
  type SchoolTeamCodeParts,
} from "./extinction";
export {
  SIDE_WIN_RATE_TEAM_LIMIT,
  computeSeasonSideWinRates,
  mergeSeasonSideWinRates,
  ratesFromCounts,
  winRatePercent,
  type SeasonSideWinRateTeam,
  type SeasonSideWinRatesFile,
} from "./sync/season-side-win-rates";
export { loadSeasonSideWinRatesFile, loadSeasonSideWinRatesForDataset } from "./season-side-win-rates-data";
export {
  COLLEGE_RESULTS_PRIOR_SEASONS,
  COLLEGE_RESULTS_TEAM_LIMIT,
  collegeResultsPriorSeasons,
  collegeResultsSeasonLabel,
} from "./sync/college-results-rounds";
export type { CollegeResultsRecordsFile, CollegeResultsTeamStats } from "./sync/college-results-records";
export { slimCollegeResultsRecords, sideWinRatesFromRecords } from "./sync/college-results-records";
export {
  HS_CLASS_ABBREV,
  HS_CLASS_YEAR_FROM_ABBREV,
  careerYearsFromFirst,
  classYearFromCareerYears,
  classYearFromGradYear,
  debaterClassYearParts,
  inferHsClassYear,
  uniqueSortedSeasons,
  type DebaterClassYearPart,
  type HsClassAbbrev,
  type HsClassYear,
  type HsClassYearConfidence,
  type HsClassYearGuess,
  type HsClassYearSource,
  type InferHsClassYearInput,
} from "./hs-class-year";
export {
  HS_STRENGTH_WEIGHTS,
  SCHOOL_SEASON_FIRST_YEAR,
  SCHOOL_SEASON_FORMATS,
  SCHOOL_SEASON_TEAMS_PER_EVENT,
  SCHOOL_SEASONS_PATH,
  SCHOOL_STRENGTH_COMPONENTS,
  SCHOOL_STRENGTH_RANKS_VERSION,
  bestTeamsBySchool,
  clearSchoolSeasonsCache,
  fetchSchoolSeasons,
  mergeSchoolSeasonRows,
  rankAllSchoolStrengths,
  rankSchoolStrength,
  schoolStrengthTable,
  tocSeasonPoints,
  schoolRankingPoints,
  schoolSeasonEvent,
  schoolSeasonKey,
  schoolSeasonScores,
  schoolSeasonsFromEntries,
  schoolSeasonYear,
  type SchoolSeason,
  type SchoolSeasonEvent,
  type SchoolSeasonTeam,
  type StoredSchoolSeasonTeams,
  type SchoolSeasonsResponse,
  type SchoolSeasonsResult,
  type SchoolSeasonPoints,
  type SchoolStrengthRank,
  type SchoolStrengthEventRanks,
  type SchoolStrengthComponent,
  type SchoolStrengthSeason,
  schoolNamesBySeasonKey,
} from "./school-seasons";
export { canonicalHsSchoolKey, hsSchoolStoredKeys, hsSchoolVariantKeys } from "./schools/hs-school-aliases";
export {
  HS_ELITE_COUNT,
  HS_ELITE_SEASONS,
  HS_ELITE_RANK_SEASONS,
  HS_ELITE_WINDOW,
  SCHOOL_ELITE_PATH,
  HS_ALL_TIME_SCHOOLS,
  buildHsAllTimeSchools,
  buildHsDecadeSchools,
  buildHsLast3Schools,
  buildHsEliteSchools,
  fetchSchoolElite,
  hsEliteAccomplishments,
  hsEliteKeys,
  hsProgramStrength,
  type HsAllTimeSchool,
  type HsProgramStrength,
  type SchoolEliteResponse,
} from "./school-elite";
export {
  PROGRAM_MOMENTUM_MIN_YEARS,
  PROGRAM_MOMENTUM_FAST_SPAN,
  PROGRAM_MOMENTUM_BASELINE_WINDOWS,
  PROGRAM_MOMENTUM_GAP_STEP,
  PROGRAM_MOMENTUM_GAP_CAP,
  emaSeries,
  expandingMean,
  rollingMean,
  momentumGapToPoints,
  yearlyStrengthShares,
  programMomentumFromSeries,
  latestProgramMomentum,
  macdFromSeries,
  latestProgramMacd,
  formatProgramMomentum,
  type ProgramMomentum,
  type ProgramMacd,
} from "./program-momentum";
export {
  COLLEGE_HISTORY_FIRST_YEAR,
  COLLEGE_HISTORY_LAST_YEAR,
  COLLEGE_HISTORY_SOURCE_URL,
  COLLEGE_PERFORMANCE_SIGMA,
  COLLEGE_SEASON_DETAILS,
  collegeHistorySourceUrl,
  collegeSchoolKey,
  collegeSeasonYearOf,
  cleanCollegeTeamLabel,
  collegeSeasonDetails,
  collegeWinProbability,
  findCollegeHistoryTeam,
  formatCollegeHistoryRating,
  hasCollegeHistory,
  loadCollegeHistory,
  parseCollegeHistory,
  type CollegeHistoryEntry,
  type CollegeSeasonDetails,
  type CollegeSeasonStats,
} from "./college-history";
export {
  entryInitials,
  entryLastNames,
  findTeamRanking,
  normalizeSchool,
  parseTeamLabel,
  schoolLevel,
  schoolMatchScore,
  schoolSearchNames,
  teamSearchNames,
  type SchoolLevel,
  type TeamLabel,
} from "./team-lookup";
export { clearTeamMetadataCache } from "./team-metadata-cache";
export {
  GLICKO2_SCALE,
  majorityProbability,
  simulateMatchup,
  simulateRounds,
  upstreamRating,
  winProbability,
  type MatchupSimulation,
  type SimulatedRounds,
  type SimulationEntry,
} from "./match-simulation";
export {
  blendedRating,
  debaterKeys,
  fieldAffLogit,
  individualRating,
  modelMatchup,
  recommendSide,
  recommendWeights,
  schoolRating,
  teamSideTilt,
  type DebateSide,
  type MatchupModelResult,
  type MatchupWeights,
  type ModelDataset,
  type RatingBreakdown,
  type RoundStage,
  type SideOutcome,
} from "./matchup-model";
export { teamDisplayParts, type TeamDisplayInput, type TeamDisplayParts } from "./team-display";
export {
  TEAM_ROSTERS,
  findTeamRoster,
  rosterLastNames,
  type TeamRoster,
  type TeamRosterQuery,
} from "./team-rosters";
export {
  debaterLastNames,
  debaterNameKey,
  matchTournamentEntry,
  rankingDatasetsForEvent,
  type TournamentEntryQuery,
  type TournamentEventFormat,
} from "./tournament-lookup";
export {
  elimLevel,
  elimLevelFromCounts,
  formatTeamRecord,
  isCollegeMajorTournament,
  isHsMajorTournament,
  lookupCollegeTeamRecords,
  lookupTabroomTeamRecords,
  lookupTeamRecords,
  teamRecordsSeasonYear,
  type TeamRecordSource,
  type TeamRecordSourceStatus,
  type TeamRecordsQuery,
  type TeamRecordsResult,
  type TeamSpeakerAward,
  type TeamTournamentRecord,
} from "./team-records";
