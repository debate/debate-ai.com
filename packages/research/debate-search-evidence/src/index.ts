export { SearchInterface } from "./components/search/SearchInterface";
export { SearchResultCard } from "./components/search/SearchResultCard";
export { CardContentViewer } from "./components/card-viewer/CardContentViewer";
export { CardActionsSidebar } from "./components/card-viewer/CardActionsSidebar";
export {
  clearSharedCitesPageTools,
  getSharedCitesPageTools,
  registerSharedCitesPageTools,
  type SharedCitesActionsBreadcrumb,
  type SharedCitesActionsCard,
  type SharedCitesActionsContext,
  type SharedCitesActionsNeighbour,
  type SharedCitesMdxContentMode,
  type SharedCitesOutlineItem,
  type SharedCitesPageToolsModule,
} from "./components/card-viewer/shared-cites-page-tools";
export { CardCopyMenu } from "./components/card-viewer/CardCopyMenu";
export {
  CARD_COPY_FORMATS,
  cardCiteText,
  cardFullMarkdown,
  cardHighlightedText,
  cardHtmlToMarkdown,
  formatCardCopy,
  isCardCopyFormat,
  type CardCopyFormat,
  type CopyableCard,
} from "./lib/card-copy-format";
export { CardStarRating } from "./components/card-viewer/CardStarRating";
export {
  corpusCardRatingKey,
  fetchCardRating,
  formatCardRatingCount,
  setCardRating,
  type CardRatingStars,
  type CardRatingSummary,
} from "./lib/card-ratings-client";
export { SourceArticlePanel } from "./components/card-viewer/SourceArticlePanel";
export { ResearchSearchSidebar } from "./components/search/ResearchSearchSidebar";
export { AiAnalysisSidebar } from "./components/card-viewer/AiAnalysisSidebar";
export * from "./panels";
export * from "./types";
export {
  deriveContributorIdFromSessionIdentity,
  deriveLockedVerifierId,
  isOwnContributorRow,
  type SessionIdentity,
} from "./lib/session-identity";
export {
  buildReuseCheckDashboard,
  buildReuseCheckDashboardSummaryText,
  getReuseCheckLogPurgeCutoff,
  normalizeSourceUrl,
  REUSE_CHECK_LOG_RETENTION_DAYS,
  type FlaggedPageReuseSummary,
  type ReuseCheckLogRecord,
  type ReuseCheckSource,
} from "./lib/shared-evidence-library";
export {
  DEFAULT_SAVED_ARGUMENT_COLLECTIONS,
  MAX_SAVED_ARGUMENT_COLLECTIONS,
  MAX_TAGS_PER_COLLECTION,
  applySavedArgumentCollectionOp,
  buildSavedArgumentCollectionFailureMessage,
  isValidSavedArgumentCollectionsList,
  normalizeSavedArgumentCollectionName,
  normalizeSavedArgumentCollectionOpPatch,
  normalizeSavedArgumentCollectionsPatch,
  parseSavedArgumentCollections,
  serializeSavedArgumentCollections,
  validateNewSavedArgumentCollection,
  validateSavedArgumentCollectionRename,
  validateSavedArgumentCollectionTagsUpdate,
  type SavedArgumentCollection,
  type SavedArgumentCollectionOp,
  type SavedArgumentCollectionOpPatchResult,
  type SavedArgumentCollectionOpResult,
  type SavedArgumentCollectionSaveFailure,
  type SavedArgumentCollectionsPatchResult,
  type SavedArgumentCollectionsPayload,
} from "./lib/argument-library-collections";
export {
  CARD_READ_CHUNK_ROWS,
  CARD_READ_MAX_WINDOW_ROWS,
  CARD_READ_WINDOW_BYTES,
  CARD_UPLOAD_BATCH_ROWS,
  DEBATE_CARD_PARQUET_COLUMNS,
  DEBATE_CARD_PARQUET_COLUMN_ALIASES,
  MAX_CARD_CHARS,
  cardImportPercent,
  chunkForUpload,
  dedupeCardsById,
  emptyCardImportProgress,
  formatCardImportSummary,
  normalizeDebateCardRow,
  normalizeDebateCardRows,
  toCardNumber,
  toCardText,
  type CardImportProgress,
  type DebateCardNormalizeResult,
  type DebateCardRecord,
  type DebateCardRowFailure,
} from "./lib/parquet-card-import";
export {
  countDebateCardRows,
  inspectDebateCardShard,
  planReadWindows,
  readDebateCardChunks,
  type DebateCardReadWindow,
  type DebateCardRowChunk,
  type DebateCardRowGroup,
  type DebateCardShardInfo,
  type ParquetSource,
  type ReadDebateCardOptions,
} from "./lib/parquet-card-reader";
export {
  createCardBatchSender,
  uploadDebateCardShard,
  type CardBatchResult,
  type CardBatchSender,
  type CardBatchSenderOptions,
  type DebateCardShardOutcome,
  type UploadDebateCardShardOptions,
} from "./lib/parquet-card-upload";
export {
  CARD_UPLOAD_CLI_USAGE,
  DEFAULT_CARD_ENDPOINT,
  parseCardUploadArgs,
  type CardUploadCliOptions,
  type CardUploadCliParse,
} from "./lib/parquet-upload-cli-options";
export {
  FIND_FLAWS_AND_EXTENSIONS_PROMPT,
  MAX_ANALYSIS_CONTENT_CHARS,
  buildCardAnalysisContent,
  fetchSavedCardAiAnalysis,
  htmlToPlainText,
  normalizeForHash,
  requestCardAiAnalysis,
  sha256Hex,
  type CardAiAnalysisResponse,
} from "./lib/card-ai-analysis";
export {
  MAX_REUSE_CARD_QUOTES,
  PARQUET_CARD_REUSE_ID_PREFIX,
  buildParquetCardReuseEntry,
  buildReuseCardDetails,
  parquetCardReuseId,
  parseParquetCardReuseId,
  type ParquetCardReuseEntry,
  type ParquetCardReuseInput,
  type ReuseCardDetails,
} from "./lib/parquet-card-reuse";
export {
  CARD_REUSE_ANNOTATION_PROMPT,
  CARD_REUSE_ANNOTATION_SCHEMA,
  CARD_REUSE_ANNOTATION_VERSION,
  buildCardReuseAnnotationContent,
  parseCardReuseAnnotation,
  type AuthorQualityRating,
  type CardFlawSeverity,
  type CardReuseAnnotation,
} from "./lib/card-reuse-annotation";
export {
  CARDS_SEARCH_PATH,
  buildCardsSearchHref,
  readCardsSearchParams,
  type CardsSearchLink,
} from "./lib/search-query";
export {
  BOOK_HOST_FRAGMENTS,
  JOURNAL_HOST_FRAGMENTS,
  KNOWN_OUTLETS,
  SOURCE_BROWSE_PATH,
  SOURCE_TYPE_AGGREGATE_SLUGS,
  buildSourceBrowseHref,
  classifyCardSource,
  featuredSourceBrowseLinks,
  findKnownOutlet,
  hostFromSourceUrl,
  isSourceTypeAggregateSlug,
  normalizeSourceSlug,
  outletMatchTerms,
  resolveSourceBrowseTarget,
  sourceTypeMatchFragments,
  type CardSourceClassification,
  type CardSourceType,
  type KnownOutlet,
  type SourceBrowseTarget,
  type SourceTypeAggregateSlug,
} from "./lib/card-source-browse";
export {
  CITE_PATH_PREFIX,
  authorTokensMatch,
  buildCiteHref,
  buildCiteSlug,
  buildCiteSlugFromCard,
  citeSlugMatchScore,
  findBestCiteMatch,
  firstAuthorLastName,
  normalizeAuthorToken,
  parseCiteSlug,
  readCiteSlugFromPath,
  syncCitePath,
  yearTokensMatch,
  type CiteSlugCard,
  type CiteSlugParts,
} from "./lib/cite-slug";
export {
  canonicalizeSourceSlug,
  normalizeSourceSlugToken,
  resolveSourceSlug,
  sourceSlugFromHostname,
  sourceSlugFromLabel,
  sourceSlugFromUrl,
  sourceTokensMatch,
} from "./lib/source-slug";
export {
  DEFAULT_DUPLICATE_COSINE_THRESHOLD,
  bucketNearDuplicateCards,
  buildCardTextVector,
  cardDuplicateBlockKey,
  cardTextCosineSimilarity,
  mergeDuplicateBucketPage,
  normalizeCardBodyText,
  type CardTextVector,
  type DuplicateBucketAssignment,
  type DuplicateBucketCard,
  type DuplicateBucketResult,
} from "./lib/card-duplicate-buckets";
