export {
  VIDEO_FAVORITES_KEY,
  VIDEO_HIDDEN_KEY,
  VIDEO_REPORTS_KEY,
  clearVideoFavorites,
  hideVideo,
  listHiddenVideos,
  listVideoFavorites,
  listVideoReports,
  saveVideoReport,
  toggleVideoFavorite,
  unhideVideo,
  type HiddenVideo,
  type VideoFavorite,
  type VideoReport,
} from "./state/videoLibrary";
export {
  VIDEO_CLEARED_NEW_KEY,
  clearAllNewBadgeDismissals,
  clearNewBadgeForVideo,
  clearNewBadgesForVideos,
  clearedNewVideoIds,
  idsClearingNewBadges,
  listClearedNewVideos,
  restoreNewBadgeForVideo,
  subscribeToClearedNewVideos,
  type ClearedNewVideo,
} from "./state/videoNewBadgeDismissals";
export {
  DEFAULT_VIDEO_RESULTS_PREFERENCES,
  VIDEO_RESULTS_PREFERENCES_KEY,
  hiddenStyleSet,
  markAllNewBadgesSeen,
  readVideoResultsPreferences,
  resetVideoResultsPreferences,
  sanitizeVideoResultsPreferences,
  setStyleHidden,
  subscribeToVideoResultsPreferences,
  writeVideoResultsPreferences,
  type VideoResultsPreferences,
} from "./state/videoResultsPreferences";
export {
  PLAYLIST_QUERY_PARAM,
  playlistIdFromQuery,
  videoPlaylistLibraryPath,
  videoPlaylistSharePath,
} from "./state/videoPlaylists";
export {
  fetchSharedPlaylist,
  fetchSharedPlaylistVideos,
  isSharedPlaylistId,
  parseSharedPlaylistBody,
  type SharedPlaylist,
  type SharedPlaylistResult,
  type SharedPlaylistVideo,
  type SharedPlaylistViewer,
} from "./state/sharedPlaylist";
export { SharedPlaylistView, SharedPlaylistVideos } from "./components/videos/playlists/SharedPlaylistView";
export {
  CHANNEL_FOLLOW_LIMIT_MESSAGE,
  MAX_FOLLOWED_CHANNELS,
  VIDEO_FOLLOWED_CHANNELS_KEY,
  channelFollowId,
  followChannel,
  isChannelFollowed,
  listFollowedChannels,
  setChannelFollowed,
  unfollowChannel,
  type FollowedChannel,
} from "./state/videoFollowedChannels";
export {
  MOSTLY_WATCHED_PERCENT,
  PARTLY_WATCHED_PERCENT,
  VIDEO_WATCH_HISTORY_KEY,
  WATCHED_PERCENT,
  WATCH_STATUS_LABELS,
  clearWatchHistory,
  describeWatchProgress,
  forgetWatchedVideo,
  formatWatchClock,
  getWatchHistoryEntry,
  listWatchHistory,
  recordWatchProgress,
  subscribeToWatchHistory,
  watchedIdsClearingNewBadges,
  watchHistoryById,
  watchPercent,
  watchStatus,
  type WatchHistoryEntry,
  type WatchStatus,
} from "./state/videoWatchHistory";
export {
  PAID_VIDEO_WATCH_XP_KEY,
  VIDEO_WATCHED_ACTIVITY_KIND,
  VIDEO_WATCH_XP_PERCENT,
  hasPaidVideoWatchXp,
  maybeAwardVideoWatchXp,
  resetPaidVideoWatchXp,
} from "./state/videoWatchXp";
export {
  VIDEO_WATCH_PROGRESS_EVENT,
  emitVideoWatchProgress,
  type VideoWatchProgressEventDetail,
} from "./state/videoWatchAnalytics";
export {
  useWatchHistory,
  useWatchHistoryEntry,
  useWatchStatus,
} from "./hooks/useWatchHistory";
export { useClearedNewVideoIds, useVideoNewBadge } from "./hooks/useVideoNewBadge";
export { useVideoResultsPreferences } from "./hooks/useVideoResultsPreferences";
export {
  VIDEO_INDEX_MAX_AGE_MS,
  VIDEO_INDEX_STORAGE_KEY,
  clearVideoIndex,
  getVideoIndexRows,
  getVideoIndexState,
  hydrateVideoIndex,
  isVideoIndexReady,
  isVideoIndexStale,
  queryVideoIndex,
  queryVideoIndexMeta,
  queryVideoIndexStacks,
  refreshVideoIndex,
  scheduleVideoIndexRefresh,
  subscribeToVideoIndex,
  type LocalVideoPage,
  type VideoIndexState,
} from "./state/videoIndexCache";
export {
  VideoIndexPrefetcher,
  useVideoIndexPrefetch,
  useVideoIndexReady,
  useVideoIndexState,
} from "./hooks/useVideoIndex";
export {
  WatchProgressBadge,
  WatchProgressBar,
  type WatchProgressBadgeProps,
} from "./components/videos/card/WatchProgressBadge";
export {
  ResizableSidebarLayout,
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  SIDEBAR_WIDTH_KEY,
  type ResizableSidebarLayoutProps,
} from "./ui/layout/ResizableSidebarLayout";
export {
  SIDEBAR_COLLAPSED_KEY,
  setSidebarCollapsed,
  toggleSidebarCollapsed,
  useSidebarCollapsed,
} from "./ui/layout/sidebar-collapse";
export {
  ICON_HOVER_DURATIONS,
  ICON_HOVER_EFFECTS,
  SIDEBAR_ICON_ANIMATIONS_KEY,
  attachSidebarIconHover,
  readSidebarIconAnimations,
  setSidebarIconAnimations,
  subscribeSidebarIconAnimations,
  pickIconHoverDuration,
  pickIconHoverEffect,
  useSidebarIconHover,
} from "./ui/layout/sidebar-icon-hover";
export { SidebarIconRail, type SidebarIconRailProps } from "./components/navigation/sidebar-nav/SidebarIconRail"
export {
  getSidebarRailAppGroups,
  getSidebarRailApps,
  getSidebarRailSections,
  isSidebarRailAppActive,
  railSectionForPath,
  LEARNING_SECTION_ID,
  RAIL_DOCS_HOME_HREF,
  RAIL_DOCS_ROUTE_PREFIX,
  RAIL_JOURNAL_HOME_HREF,
  type SidebarRailApp,
  type SidebarRailAppGroup,
  type SidebarRailLink,
  type SidebarRailSection,
} from "./components/navigation/sidebar-nav/sidebar-rail-sections"
export {
  SIDEBAR_RAIL_WIDTH,
  readSidebarRailExpanded,
  setSidebarRailExpanded,
  useSidebarRailExpanded,
} from "./ui/layout/sidebar-rail"
export { LibrarySidebarTree } from "./components/navigation/sidebar-nav/LibrarySidebarTree";
export { LecturesPage } from "./panels/LecturesPage";
export { TopicsExperience } from "./panels/statistics/TopicsExperience";
export { ProfileVideos } from "./panels/ProfileVideos";
export { HeadToHeadVideos, videoMatchesGroups } from "./panels/HeadToHeadVideos";
export { useFollowingNews, type FollowingNews } from "./hooks/useFollowingNews";
export type { FollowNewsItem } from "./lib/follows/follow-feed";
export { VideoWatchPage, type VideoWatchPageProps } from "./panels/watch/VideoWatchPage";
export { VideoMiniPlayer, type VideoMiniPlayerProps } from "./panels/watch/VideoMiniPlayer";
export {
  DESKTOP_BRIDGE_PORT,
  MINI_PLAYER_ON_TOP_KEY,
  canUseDesktopBridge,
  isDesktopApp,
  miniPlayerHref,
  openInDesktopApp,
  openMiniPlayerWindow,
  parseMiniPlayerStart,
  returnToFullPage,
  setMiniPlayerOnTop,
} from "./lib/mini-player-window";
export {
  parseVideoWatchSlug,
  slugifyVideoTitle,
  videoWatchHref,
  videoWatchSlug,
} from "./lib/video-slug";
export {
  ARCHIVE_SEASON_SEGMENT,
  FORMAT_SEGMENTS,
  UNSORTED_EVENT_SEGMENT,
  eventSegment,
  formatSegment,
  parseFormatSegment,
  isCanonicalVideoRoute,
  legacyVideoRouteHref,
  previousVideoRouteHref,
  matchupSegment,
  parseRoundTitle,
  parseSeasonSegment,
  parseVideoRouteMatchup,
  seasonSegment,
  shortRoundSegment,
  teamsSegment,
  untitledVideoRouteHref,
  videoLibraryRouteHref,
  videoRouteHref,
  videoRouteParts,
  videoRouteSegments,
  type SeasonSpelling,
  type VideoRouteParts,
  type VideoRouteSegments,
  type TitleRound,
} from "./lib/video-route";
export {
  MAX_ROUND_SEGMENTS,
  MIN_ROUND_SEGMENTS,
  TOPIC_FORMAT_STYLE,
  TOPIC_STARTER_ROOTS,
  VIDEO_TOPIC_CODE_SOURCE,
  isVideoRoundPath,
  isVideoTopicCode,
  parseVideoRoundPath,
  parseVideoTopicCode,
  type ParsedVideoTopicCode,
  type VideoRoundPath,
  type VideoTopicFormat,
} from "./lib/video-topic-path";
export {
  FIRST_TOPIC_CODE_SEASON,
  LAST_TOPIC_CODE_SEASON,
  seasonalTopicLetter,
  videoTopicCode,
} from "./lib/video-topic-code";
export {
  DEFAULT_SPEECH_VIEW,
  SPEECH_PARAM,
  SPEECH_VIEW_PARAM,
  SPEECH_VIEW_WORDS,
  LEGACY_SPEECH_VIEW_WORDS,
  canonicalSpeechViewWord,
  parseSpeechRouteSuffix,
  speechRouteSuffix,
} from "./lib/speech-url";
export { videoPageTitle, type VideoPageTitleRanks } from "./lib/video-page-title";
export {
  PRECOMPUTE_PANEL,
  PRECOMPUTE_SPEECH_COUNT,
  buildWatchSpeeches,
  closingSpeeches,
  precomputeNeeded,
  precomputeRoundContext,
  precomputeWatchAi,
  detectSpeeches,
  watchAiGaps,
  type PrecomputeDeps,
  type PrecomputeVideo,
  type PrecomputeVideoResult,
  type WatchAiGaps,
} from "./lib/watch-ai-precompute";
export {
  ROUND_FLOW_SPEECH_COUNT,
  precomputeRoundFlow,
  roundFlowNeeded,
  type RoundFlowResult,
} from "./lib/round-flow-precompute";
export {
  VIDEO_COMPUTED_TITLE_SLOT,
  buildComputedTitle,
  videoComputedTitle,
  videoDisplayTitle,
} from "./lib/computed-title";
export { isRankedSeasonRound, loadVideoTeamRanks, pastCollegeSeason } from "./lib/video-team-ranks";
export {
  VIDEO_DOCUMENT_KINDS,
  VIDEO_DOCUMENT_LABELS,
  captionsToTranscriptMarkdown,
  countWords,
  formatTimecode,
  isVideoDocumentKind,
  orderDocuments,
  parseDocumentSections,
  parseTimecode,
  toParagraphs,
  type CaptionCue,
  type DocumentSection,
  type VideoDocument,
  type VideoDocumentKind,
} from "./lib/video-documents";
export {
  buildRoundSpeeches,
  identifySpeech,
  playingSpeechIndex,
  type RoundSpeech,
  type SpeechSide,
} from "./lib/round-speeches";
export { resolveRoundSpeeches, standardRoundSpeeches } from "./lib/round-formats";
export {
  SPEECH_SEGMENTATION_SYSTEM_PROMPT,
  buildSpeechSegmentationPrompt,
  parseSpeechSegmentationResponse,
  type SegmentationCaption,
  type SpeechSegmentation,
} from "./lib/speech-segmentation";
export { captionPauseSegmentation } from "./lib/caption-speech-split";
export {
  DEFAULT_SPEECH_ANALYSIS_INSTRUCTIONS,
  buildSpeechAnalysisPrompt,
  parseSpeechAnalysisResponse,
  speechAnalysisDocuments,
  speechAnalysisSystemPrompt,
  speechTranscripts,
  type SpeechAnalysis,
  type SpeechAnalysisDocuments,
} from "./lib/speech-analysis";
export {
  ROUND_ARGUMENTS_SYSTEM_PROMPT,
  affConstructive,
  buildRoundArgumentsPrompt,
  finalNegRebuttal,
  parseRoundArgumentsResponse,
  type RoundArgumentPick,
} from "./lib/round-argument-picker";
export {
  TEAM_LONG_NAME_STYLE_FORMAT,
  isInitialsTeamLabel,
  longNameToDisplay,
  parseExtinctionTeams,
  planTeamLongNames,
  resolveTeamLongName,
  resolveTeamTitleParts,
  teamDisplayNames,
  teamLongName,
  teamLongNameFormat,
  type TeamLongNameEntry,
  type TeamLongNameFormat,
  type TeamLongNameRow,
  type TeamLongNameTables,
  type TeamLongNameUpdate,
  type TeamTitleParts,
} from "./lib/team-long-names";
export { groupIntoSentences } from "./components/videos/transcript/transcriptUtils";
export {
  AUDIO_SPLIT_FORMATS,
  AUDIO_SPLIT_TEMPLATES,
  audioSplitFormatForStyle,
  audioSplitTranscriptMarkdown,
  splitSpeechesFromLoudness,
  type AudioSplitFormat,
  type AudioSplitTemplate,
  type SpeechSplit,
} from "./lib/audio-speech-split";
export {
  splitSpeechAudio,
  type SpeechClip,
  type SplitSpeechAudioResult,
} from "./lib/split-speech-audio";
export { parseYouTubeVideoId } from "./lib/youtube-video-id";
export {
  VIDEO_RELATION_KINDS,
  VIDEO_RELATION_LABELS,
  type VideoRelationKind,
} from "./lib/video-relations";
export { WatchAnalysisPanel, type LinkedVideo } from "./components/videos/watch/WatchAnalysisPanel";
export { WatchStackPlaylist, stackMemberLabel } from "./components/videos/watch/WatchStackPlaylist";
export { stackKeyOf } from "./components/videos/grid/video-stacks";
export { WatchSidePanel, type WatchSideTab } from "./components/videos/watch/WatchSidePanel";
export { WatchRoundPanel, type SpeechFocusRequest } from "./components/videos/watch/WatchRoundPanel";
export { WatchSpeechTimeline } from "./components/videos/watch/WatchSpeechTimeline";
export { WatchRoundPrediction, type WatchRoundPredictionProps } from "./components/videos/watch/WatchRoundPrediction";
export { PersistentVideoPlayer } from "./components/videos/player/PersistentVideoPlayer";
export {
  PERSISTENT_VIDEO_PLAYER_DOCK_ID,
  PLAYER_DOCKED_KEY,
  findPlayerSidebarDock,
  isPlayerSidebarDockAvailable,
  readPlayerDocked,
  writePlayerDocked,
} from "./components/videos/player/player-sidebar-dock";
export { SlowSpreadButton, SLOW_SPREAD_RATE } from "./components/videos/player/SlowSpreadButton";
export { ToolNavTree } from "./components/navigation/sidebar-nav/ToolNavTree";
export { DocsNavTree, DOCS_TREE_URL, type DocsTreeNode } from "./components/navigation/sidebar-nav/DocsNavTree";
export {
  sidebarSectionForPath,
  VIDEOS_SECTION_ID,
  VIDEOS_SECTION_TITLE,
} from "./components/navigation/sidebar-nav/sidebar-active-section";
export { QuickLinksGrid } from "./components/navigation/category-gallery/QuickLinksGrid";
export {
  GoatSparklesHeading,
  GOAT_HEADING_TITLE,
} from "./components/navigation/category-gallery/GoatSparklesHeading";
export {
  SIDEBAR_TOOL_SECTIONS,
  VIDEOS_SECTION_DEBATE_LINKS,
  LEARNING_SECTION_TITLE,
  LEARNING_LINKS,
  REFERENCE_DOC_LINKS,
  ALL_LEARNING_LINKS,
  APP_DOCK_LINKS,
  RESEARCH_SECTION_ID,
  PRACTICE_DEBATES_SECTION_ID,
  TOOLS_ROOT_HREF,
  type SidebarToolLink,
  type SidebarToolSection,
} from "./components/navigation/sidebar-nav/sidebar-tool-sections";
export {
  SIDEBAR_VIDEO_LINKS,
  SIDEBAR_VIDEO_LINKS_BY_ID,
  VIDEO_ROUNDS_LINK,
  VIDEO_STRATEGY_LECTURES_LINK,
  VIDEO_GOAT_LINK,
  VIDEO_LIBRARY_LINKS,
  VIDEO_LIBRARY_QUICK_LINKS,
  VIDEO_ALL_VIDEOS_FILTER_LINKS,
  VIDEO_COLLEGE_FILTER_LINKS,
  VIDEO_REFERENCE_LINKS,
  type SidebarVideoLink,
} from "./components/navigation/sidebar-nav/sidebar-video-links";
export {
  FOOTER_LINKS,
  type FooterLink,
} from "./ui/layout/footer-links";
export {
  TOOL_SIDEBAR_HREFS,
  OWN_LAYOUT_SIDEBAR_HREFS,
  OWN_SIDEBAR_DOCK_HREFS,
  matchesToolSidebarHref,
  isTopicStarterDocsPath,
  ownsItsLayout,
  hostsOwnSidebarDock,
  hasEmbeddedDock,
  isGenericToolSidebarRoute,
  isVideoLibraryPath,
  VIDEO_LIBRARY_HREFS,
} from "./components/navigation/sidebar-nav/sidebar-routes";
export { Footer as ToolSidebarFooter } from "./ui/layout/footer";
export {
  CategoryDockProvider,
  useCategoryDock,
  useCategoryDockState,
} from "./context/category-dock-context";
export { useVideoPlayerStore, sendYouTubeCommand, videoPlayerIframeRef } from "./state/videoPlayerStore";
export { TopPickBadge, type TopPickBadgeProps } from "./components/videos/card/TopPickBadge";
export {
  TOP_PICK_BADGES,
  getTopPickBadgeInfo,
  findTopPickRoundsForTeam,
  type TopPickBadgeInfo,
  type TeamTopPickRound,
} from "./lib/topPickBadges";
export * from "./types/videos";
export {
  RELATED_VIDEO_PAGE_SIZE,
  RELATED_VIDEO_CATEGORY_KEYS,
  isRelatedVideoCategoryKey,
  relatedCategoriesForVideo,
  relatedCategoryByVideoId,
  relatedPassesForVideo,
  type RelatedVideoCategory,
  type RelatedVideoCategoryKey,
  type RelatedVideoEntry,
  type RelatedVideosPage,
} from "./data/related-videos";
export { LiveRoundsStrip, LiveRadioPanel, LiveRoundPage } from "./components/videos/live";
