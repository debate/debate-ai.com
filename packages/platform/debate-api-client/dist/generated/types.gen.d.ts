export type ClientOptions = {
    baseUrl: `${string}://${string}/api` | (string & {});
};
export type ApiKeySummary = {
    id: string;
    name: string;
    /**
     * The last four characters of the key.
     */
    hint: string;
    createdAt: string;
    expiresAt: string;
};
export type Error = {
    error: string;
};
export type ErrorWithDetails = {
    error: string;
    details?: string;
};
export type SearchResults = {
    results: Array<string>;
    total: number;
};
export type LeaderboardEntry = {
    /**
     * School and team code (e.g., "Strake Jesuit MS").
     */
    teamName: string;
    /**
     * Number of TOC qualifying bids earned.
     */
    bids?: number;
    /**
     * Student name(s) on the team.
     */
    students?: string;
    /**
     * DebateDrills Elo rating (when available).
     */
    debateElo?: number;
};
export type DebateCard = {
    id?: number;
    /**
     * Argument category: DA (Disadvantage), CP (Counterplan), K (Critique), T (Topicality), I (Impact).
     */
    category?: 'DA' | 'CP' | 'K' | 'T' | 'I';
    /**
     * Broad research area or topic.
     */
    researchField?: string;
    argBlock?: string;
    /**
     * One-sentence summary of the card's main claim.
     */
    summary?: string;
    /**
     * Short citation (author and year).
     */
    cite_short?: string;
    /**
     * Full citation with journal, volume, and page numbers.
     */
    cite?: string;
    /**
     * Number of times this card has been read in rounds.
     */
    readCount?: number;
    /**
     * Character length of highlighted (marked) text.
     */
    highlightLength?: number;
    /**
     * Total character length of the card body.
     */
    textLength?: number;
    /**
     * Word count of the card body.
     */
    word_count?: number;
    /**
     * Card body as HTML with `<mark>` for highlighting and `<u>` for underlining.
     */
    html?: string;
    /**
     * Comma-separated keyword tags.
     */
    tag?: string;
    /**
     * 2-digit publication year.
     */
    year?: string;
    /**
     * Starting page number in the source.
     */
    page?: string;
    /**
     * School that produced the card.
     */
    school?: string;
    /**
     * Team code (initials of debaters).
     */
    team?: string;
    /**
     * Which side read the card.
     */
    side?: 'Aff' | 'Neg';
    /**
     * Tournament where the card was read.
     */
    tournament?: string;
    /**
     * Round identifier (e.g., round-3, elim-quarters).
     */
    round?: string;
    /**
     * Debate event type.
     */
    event?: 'CX' | 'LD' | 'PF';
};
/**
 * Generic delete/mutation acknowledgement.
 */
export type SuccessResult = {
    success: true;
};
/**
 * Upsert acknowledgement returned by the account-synced record PUT
 * endpoints. Always carries the resource's id field (name varies by
 * resource — see each operation's response) plus `updatedAt`.
 *
 */
export type SyncAck = {
    updatedAt?: string;
    [key: string]: unknown;
};
/**
 * Label-only summary used by the saved-flow/saved-round list endpoints (full data omitted; fetch by id for the full record).
 */
export type SavedRecordSummary = {
    clientId: number;
    label: string;
    updatedAt: string;
};
export type VideoIssue = {
    videoId: string;
    title?: string;
    issue: string;
    timestamp: string;
};
export type EvidenceReuseMatch = {
    id: string;
    sourceUrl: string;
    cite?: string;
    argBlock?: string;
    topic?: string;
    card?: ReuseCardDetails;
    annotation?: CardReuseAnnotation;
};
/**
 * Returned on reuse-check matches registered from the Parquet card corpus (ids `card:<id>`) — the stored card parsed by debate-card-parser.
 */
export type ReuseCardDetails = {
    cardId: number;
    tag: string;
    cite: string;
    fullcite: string;
    author: string;
    /**
     * Publication year, "ND" for no date, or null when unparsed.
     */
    year: number | 'ND';
    /**
     * Highlighted runs, in card order.
     */
    quotes: Array<string>;
    caselist: string;
    event: string;
    level: string;
    side: string;
    duplicateCount: number;
};
export type CardReuseAnnotation = {
    claim: string;
    /**
     * 0-10, how well the highlighted text supports the tag.
     */
    supportScore: number;
    authorQuality: {
        rating: 'strong' | 'adequate' | 'weak' | 'unknown';
        qualifications: string;
        concerns: string;
    };
    flaws: Array<{
        flaw: string;
        severity: 'high' | 'medium' | 'low';
        explanation: string;
    }>;
};
/**
 * One live-shared-flow edit ("room") record, keyed by its caller-assigned id.
 */
export type FlowEdit = {
    id: string;
    flowId: number;
    /**
     * Position of the edited box within the flow tree.
     */
    boxPath: Array<number>;
    authorId: string;
    content?: string;
    timestampMs: number;
};
/**
 * Account-linked app preferences. Unset fields fall back to this app's `DEFAULT_*` values.
 */
export type UserSettings = {
    debateStyle?: number;
    fontSize?: number;
    colorTheme?: string;
    themeMode?: string;
    favoriteTools?: Array<string>;
    editorPreferences?: {
        [key: string]: unknown;
    };
    newsRead?: Array<string>;
    newsLiked?: Array<string>;
    wordLimitPresets?: Array<{
        name?: string;
        wordLimit?: number;
    }>;
    outlineFilterPresets?: Array<{
        [key: string]: unknown;
    }>;
    savedArgumentCollections?: Array<{
        [key: string]: unknown;
    }>;
};
/**
 * A REASON editor document row.
 */
export type Document = {
    id: number;
    title: string;
    content: string;
    userId?: string;
    updatedAt?: string;
};
/**
 * A debate flow. Full shape defined/validated by `debate-round`'s `isValidFlow`.
 */
export type Flow = {
    id: number;
    [key: string]: unknown;
};
/**
 * A practice round. Full shape defined/validated by `debate-round`'s `isValidRound`.
 */
export type Round = {
    id: number;
    [key: string]: unknown;
};
/**
 * A synced AI judge decision. Full shape defined/validated by `debate-round`'s `isValidJudgeDecisionRecord`.
 */
export type JudgeDecisionRecord = {
    id: string;
    roundId?: string;
    [key: string]: unknown;
};
/**
 * A synced round pairing/room assignment. Full shape defined/validated by `debate-round`'s `isValidRoundPairingRecord`.
 */
export type RoundPairingRecord = {
    roundId: string;
    [key: string]: unknown;
};
/**
 * A synced Scout-to-Strategy recommendation. Full shape defined/validated by `debate-round`'s `isValidStrategyRecommendationRecord`.
 */
export type StrategyRecommendationRecord = {
    id: string;
    matchupId?: string;
    [key: string]: unknown;
};
/**
 * A synced AI counsel-panel vulnerability assessment. Full shape defined/validated by `debate-round`'s `isValidCounselPanelAssessmentRecord`.
 */
export type CounselPanelAssessmentRecord = {
    id: string;
    roundId?: string;
    [key: string]: unknown;
};
/**
 * A synced Speech Documents send-log entry. Full shape defined/validated by `debate-editor-cardmirror`'s `isValidSpeechSendLogEntry`.
 */
export type SpeechSendLogEntry = {
    id: string;
    [key: string]: unknown;
};
/**
 * A synced coach material. Full shape defined/validated by `debate-speech-writer`'s `isValidCoachMaterialRecord`.
 */
export type CoachMaterial = {
    id: string;
    [key: string]: unknown;
};
/**
 * A synced coach-material version snapshot. Full shape defined/validated by `debate-speech-writer`'s `isValidCoachMaterialVersionRecord`.
 */
export type CoachMaterialVersion = {
    id: string;
    materialId?: string;
    [key: string]: unknown;
};
/**
 * A synced Daily Best Card comment. Full shape defined/validated by `debate-card-search`'s `isValidDailyBestCardComment`.
 */
export type DailyBestCardComment = {
    id: string;
    dayKey?: string;
    [key: string]: unknown;
};
/**
 * Public tournament information
 */
export type Tournament = {
    id?: number;
    name?: string;
    start?: string;
    end?: string;
    venue?: string;
    address?: string;
    city?: string;
    state?: string;
    country?: string;
    lat?: number;
    lng?: number;
    website?: string;
    contact?: string;
    email?: string;
    phone?: string;
    circuit?: number;
    type?: string;
    level?: string;
    events?: Array<{
        [key: string]: unknown;
    }>;
};
/**
 * Public tournament invite with pages, files, events, and contacts
 */
export type TournamentInvite = {
    tournament?: Tournament;
    pages?: Array<{
        [key: string]: unknown;
    }>;
    files?: Array<TournamentFile>;
    events?: Array<{
        [key: string]: unknown;
    }>;
    contacts?: Array<{
        [key: string]: unknown;
    }>;
};
/**
 * Published tournament file
 */
export type TournamentFile = {
    id?: number;
    name?: string;
    url?: string;
    size?: number;
    type?: string;
    createdAt?: string;
};
/**
 * Tournament schedule round
 */
export type ScheduleRound = {
    id?: number;
    name?: string;
    start?: string;
    end?: string;
    eventId?: number;
    roundNum?: number;
};
/**
 * Published round with public information
 */
export type PublishedRound = {
    id?: number;
    name?: string;
    eventId?: number;
    roundNum?: number;
    start?: string;
    end?: string;
    entries?: Array<{
        [key: string]: unknown;
    }>;
};
/**
 * Result sets for an event
 */
export type EventResultSets = {
    resultSets?: Array<ResultSet>;
};
/**
 * Result set with aggregated result data
 */
export type ResultSet = {
    id?: number;
    name?: string;
    eventId?: number;
    entries?: Array<{
        [key: string]: unknown;
    }>;
};
/**
 * Entry field for an event
 */
export type EventField = {
    eventId?: number;
    eventAbbr?: string;
    entries?: Array<{
        [key: string]: unknown;
    }>;
};
/**
 * Paradigm search result
 */
export type ParadigmSearchResult = {
    personId?: number;
    name?: string;
    school?: string;
    paradigmPreview?: string;
};
/**
 * Full paradigm details
 */
export type ParadigmDetails = {
    personId?: number;
    name?: string;
    school?: string;
    paradigm?: string;
    updatedAt?: string;
};
/**
 * Judging record entry
 */
export type JudgeRecord = {
    tournamentId?: number;
    tournamentName?: string;
    event?: string;
    round?: string;
    decision?: string;
    date?: string;
};
/**
 * Debate circuit information
 */
export type Circuit = {
    id?: number;
    name?: string;
    state?: string;
    country?: string;
    website?: string;
};
/**
 * Active circuits response
 */
export type ActiveCircuitsResponse = {
    circuits?: Array<Circuit>;
    total?: number;
};
/**
 * Unlinked judge search result
 */
export type UnlinkedJudge = {
    id?: number;
    firstName?: string;
    lastName?: string;
    school?: string;
};
/**
 * NSDA event category
 */
export type NsdaCategory = {
    id?: number;
    name?: string;
    abbr?: string;
};
/**
 * Upcoming tournament listing
 */
export type UpcomingTournament = {
    id?: number;
    name?: string;
    start?: string;
    end?: string;
    city?: string;
    state?: string;
    circuit?: number;
};
/**
 * Tournament information by webname
 */
export type TournamentByWebname = {
    id?: number;
    name?: string;
    webname?: string;
    start?: string;
};
/**
 * Round published results
 */
export type RoundResults = {
    roundId?: number;
    eventAbbr?: string;
    roundName?: number;
    sections?: Array<{
        [key: string]: unknown;
    }>;
};
/**
 * Tournament category
 */
export type Category = {
    id?: number;
    name?: string;
    tournId?: number;
    createdAt?: string;
    updatedAt?: string;
};
/**
 * Tournament school
 */
export type School = {
    id?: number;
    name?: string;
    shortName?: string;
    city?: string;
    state?: string;
    country?: string;
    tournId?: number;
};
/**
 * Request to create a school
 */
export type CreateSchoolRequest = {
    name: string;
    shortName?: string;
    city?: string;
    state?: string;
    country?: string;
};
/**
 * Request to update a school
 */
export type UpdateSchoolRequest = {
    name?: string;
    shortName?: string;
    city?: string;
    state?: string;
    country?: string;
};
/**
 * Tournament site
 */
export type Site = {
    id?: number;
    name?: string;
    online?: boolean;
    directions?: string;
    dropoff?: string;
    hostId?: number;
    circuitId?: number;
    createdAt?: string;
    updatedAt?: string;
};
/**
 * Tournament timeslot
 */
export type Timeslot = {
    id?: number;
    name?: string;
    start?: string;
    end?: string;
    tournId?: number;
    createdAt?: string;
    updatedAt?: string;
};
/**
 * Request to create/update a timeslot
 */
export type TimeslotRequest = {
    name: string;
    start: string;
    end: string;
    tournId: number;
};
/**
 * Tournament owned by the current user
 */
export type OwnedTournament = {
    id?: number;
    name?: string;
    start?: string;
    end?: string;
};
/**
 * Request to create a tournament
 */
export type CreateTournamentRequest = {
    name: string;
    start: string;
    end: string;
    venue?: string;
    address?: string;
    city?: string;
    state?: string;
    country?: string;
    website?: string;
    contact?: string;
    email?: string;
    phone?: string;
    circuit?: number;
    type?: string;
    level?: string;
};
/**
 * Demo tournament edit
 */
export type DemoEdit = {
    section: string;
    data: {
        [key: string]: unknown;
    };
};
/**
 * Resource not found
 */
export type NotFound = unknown;
/**
 * Unauthorized - authentication required
 */
export type Unauthorized = unknown;
/**
 * Forbidden - insufficient permissions
 */
export type Forbidden = unknown;
/**
 * Bad request - invalid input
 */
export type BadRequest = unknown;
/**
 * Error response
 */
export type ErrorResponse = unknown;
export type AnalyzeContentData = {
    body: {
        /**
         * The debate card / research quote text to analyze.
         */
        content: string;
        /**
         * Optional custom prompt to replace the default flaw-finding analysis. The content is appended after the prompt.
         */
        customPrompt?: string;
    };
    path?: never;
    query?: never;
    url: '/analyze';
};
export type AnalyzeContentErrors = {
    /**
     * Missing GROQ_API_KEY environment variable.
     */
    400: Error;
    /**
     * Server error during analysis.
     */
    500: Error;
};
export type AnalyzeContentError = AnalyzeContentErrors[keyof AnalyzeContentErrors];
export type AnalyzeContentResponses = {
    /**
     * Analysis result (structured JSON or raw text).
     */
    200: {
        result?: {
            summary?: string;
            warrants?: string;
            score?: number;
            question?: string;
            flaws?: Array<string>;
        } | string;
    };
};
export type AnalyzeContentResponse = AnalyzeContentResponses[keyof AnalyzeContentResponses];
export type GetDictionaryData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/dictionary';
};
export type GetDictionaryResponses = {
    /**
     * Dictionary of debate terms.
     */
    200: {
        [key: string]: unknown;
    };
};
export type GetDictionaryResponse = GetDictionaryResponses[keyof GetDictionaryResponses];
export type GetDebateHistoryData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/history';
};
export type GetDebateHistoryResponses = {
    /**
     * History keyed by year with topic and champion fields.
     */
    200: {
        [key: string]: {
            [key: string]: string;
        };
    };
};
export type GetDebateHistoryResponse = GetDebateHistoryResponses[keyof GetDebateHistoryResponses];
export type GetLeaderboardData = {
    body?: never;
    path?: never;
    query?: {
        /**
         * The competition year to query.
         */
        year?: string;
        /**
         * The debate division (Varsity CX, Varsity PF, Varsity LD).
         */
        division?: 'VCX' | 'VPF' | 'VLD';
    };
    url: '/leaderboard';
};
export type GetLeaderboardErrors = {
    /**
     * Invalid division specified.
     */
    400: Error;
    /**
     * Server error fetching leaderboard data.
     */
    500: ErrorWithDetails;
};
export type GetLeaderboardError = GetLeaderboardErrors[keyof GetLeaderboardErrors];
export type GetLeaderboardResponses = {
    /**
     * Array of leaderboard entries, optionally with Elo ratings merged in.
     */
    200: Array<LeaderboardEntry>;
};
export type GetLeaderboardResponse = GetLeaderboardResponses[keyof GetLeaderboardResponses];
export type ListSchoolsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/schools';
};
export type ListSchoolsResponses = {
    /**
     * School name dataset for client-side caching.
     */
    200: {
        all?: Array<string>;
        byFormat?: {
            [key: string]: Array<string>;
        };
        total?: number;
    };
};
export type ListSchoolsResponse = ListSchoolsResponses[keyof ListSchoolsResponses];
export type SearchCardsData = {
    body?: never;
    path?: never;
    query?: {
        /**
         * Full-text search query.
         */
        q?: string;
        /**
         * Sort field and direction, colon-separated. Fields: `_text_match`, `readCount`, `year`, `highlightLength`. Directions: `asc`, `desc`.
         */
        sort?: string;
        /**
         * Filter by publication year (2-digit or 4-digit).
         */
        year?: string;
        /**
         * Filter by school name (case-insensitive partial match).
         */
        school?: string;
        /**
         * Filter by team code (case-insensitive partial match).
         */
        team?: string;
        /**
         * Filter by tournament name (case-insensitive partial match).
         */
        tournament?: string;
        /**
         * Filter by the first author's last name, read from the start of each card's short cite (case-insensitive prefix match, e.g. `Chilton` matches `Chilton 18`).
         */
        author?: string;
        /**
         * Filter by event type (e.g., CX, LD, PF). Use `all` for no filter.
         */
        event?: string;
        /**
         * When `1`, restrict search to highlighted (`<mark>`) text only.
         */
        searchHighlighted?: '0' | '1';
        /**
         * When `1`, restrict search to underlined (`<u>`) text only.
         */
        searchUnderlined?: '0' | '1';
        /**
         * When `1`, restrict search to card summaries only.
         */
        searchSummaries?: '0' | '1';
        /**
         * When `1`, restrict search to argument block and research field titles.
         */
        searchBlockAndFileTitles?: '0' | '1';
        /**
         * When `1`, search all text fields (overrides other scope flags).
         */
        searchAllText?: '0' | '1';
    };
    url: '/search';
};
export type SearchCardsResponses = {
    /**
     * Search results with total count.
     */
    200: {
        results?: Array<DebateCard>;
        total?: number;
    };
};
export type SearchCardsResponse = SearchCardsResponses[keyof SearchCardsResponses];
export type McpServerInfoData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/mcp';
};
export type McpServerInfoResponses = {
    /**
     * Server description.
     */
    200: {
        [key: string]: unknown;
    };
};
export type McpServerInfoResponse = McpServerInfoResponses[keyof McpServerInfoResponses];
export type McpServerData = {
    body: {
        jsonrpc: '2.0';
        method: string;
        params?: {
            [key: string]: unknown;
        };
        id?: string | number | null;
        [key: string]: unknown;
    };
    path?: never;
    query?: never;
    url: '/mcp';
};
export type McpServerErrors = {
    /**
     * The Authorization header carried an API key that is unknown, revoked or expired.
     */
    401: unknown;
};
export type McpServerResponses = {
    /**
     * JSON-RPC response
     */
    200: {
        jsonrpc: '2.0';
        result?: {
            [key: string]: unknown;
        };
        error?: {
            [key: string]: unknown;
        };
        id?: string | number | null;
        [key: string]: unknown;
    };
    /**
     * Accepted (the request was a JSON-RPC notification, which has no response).
     */
    202: unknown;
};
export type McpServerResponse = McpServerResponses[keyof McpServerResponses];
export type RevokeMcpApiKeyData = {
    body?: never;
    path?: never;
    query: {
        id: string;
    };
    url: '/mcp/keys';
};
export type RevokeMcpApiKeyErrors = {
    /**
     * Not signed in.
     */
    401: unknown;
};
export type RevokeMcpApiKeyResponses = {
    /**
     * Revoked.
     */
    200: unknown;
};
export type ListMcpApiKeysData = {
    body?: never;
    path?: never;
    query?: {
        /**
         * A key's id, to return that key in full.
         */
        id?: string;
    };
    url: '/mcp/keys';
};
export type ListMcpApiKeysErrors = {
    /**
     * Not signed in.
     */
    401: unknown;
    /**
     * No such key.
     */
    404: unknown;
};
export type ListMcpApiKeysResponses = {
    /**
     * The account's keys, or `{ key }` for the one asked for.
     */
    200: {
        keys?: Array<ApiKeySummary>;
        /**
         * The full key, when `id` was given.
         */
        key?: string;
    };
};
export type ListMcpApiKeysResponse = ListMcpApiKeysResponses[keyof ListMcpApiKeysResponses];
export type ResetMcpApiKeyData = {
    body?: never;
    path?: never;
    query: {
        id: string;
    };
    url: '/mcp/keys';
};
export type ResetMcpApiKeyErrors = {
    /**
     * Not signed in.
     */
    401: unknown;
    /**
     * No such key.
     */
    404: unknown;
};
export type ResetMcpApiKeyResponses = {
    /**
     * The key's new secret.
     */
    200: {
        key?: string;
        summary?: ApiKeySummary;
    };
};
export type ResetMcpApiKeyResponse = ResetMcpApiKeyResponses[keyof ResetMcpApiKeyResponses];
export type CreateMcpApiKeyData = {
    body?: {
        /**
         * A label for the key, e.g. "Claude Desktop".
         */
        name?: string;
    };
    path?: never;
    query?: never;
    url: '/mcp/keys';
};
export type CreateMcpApiKeyErrors = {
    /**
     * Not signed in.
     */
    401: unknown;
};
export type CreateMcpApiKeyResponses = {
    /**
     * The new key.
     */
    200: {
        /**
         * The secret. Send it as `Authorization: Bearer <key>`.
         */
        key?: string;
        summary?: ApiKeySummary;
    };
};
export type CreateMcpApiKeyResponse = CreateMcpApiKeyResponses[keyof CreateMcpApiKeyResponses];
export type SyncVideosData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/sync-videos';
};
export type SyncVideosErrors = {
    /**
     * Sync failed.
     */
    500: {
        error?: string;
        details?: string;
    };
};
export type SyncVideosError = SyncVideosErrors[keyof SyncVideosErrors];
export type SyncVideosResponses = {
    /**
     * Sync result with counts of new/updated videos.
     */
    200: {
        [key: string]: unknown;
    };
};
export type SyncVideosResponse = SyncVideosResponses[keyof SyncVideosResponses];
export type ListTournamentsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/tournaments';
};
export type ListTournamentsResponses = {
    /**
     * Tournament name dataset for client-side caching.
     */
    200: {
        tournaments?: Array<string>;
        total?: number;
    };
};
export type ListTournamentsResponse = ListTournamentsResponses[keyof ListTournamentsResponses];
export type ListVideosData = {
    body?: never;
    path?: never;
    query?: {
        /**
         * Restrict to `round`, `lecture`, or `all` (default).
         */
        source?: 'round' | 'lecture' | 'all';
        /**
         * Set to `1` to keep only videos with no numeric debate style.
         */
        lecturesOnly?: string;
        /**
         * Set to `1` to keep only editorially selected top picks.
         */
        topPicks?: string;
        /**
         * Lecture category slug, e.g. `demo_debates`.
         */
        category?: string;
        /**
         * Debate format — 1 Policy, 2 PF, 3 LD, 4 College.
         */
        style?: number;
        /**
         * Season year (e.g. `2026`) or `legacy` for pre-2010 content.
         */
        year?: string;
        /**
         * Free-text search over title, channel and description.
         */
        q?: string;
        /**
         * Comma-separated video id allow-list.
         */
        ids?: string;
        /**
         * `Views` for most viewed, `Recency` (default) for newest first.
         */
        sort?: 'Views' | 'Recency';
        /**
         * Page size; defaults to 60, capped at 200.
         */
        limit?: number;
        /**
         * Zero-based offset of the requested page.
         */
        offset?: number;
        /**
         * Set to `1` to include per-season and per-style counts.
         */
        facets?: string;
    };
    url: '/videos';
};
export type ListVideosResponses = {
    /**
     * One page of videos.
     */
    200: {
        /**
         * Videos as positional tuples: `[videoId, title, date,
         * channel, viewCount, description, style|category,
         * tournament, roundLevel, affTeam, negTeam, affWin,
         * judgeDecision, arg1AC, arg2NR, isTopPick, speechDocsUrl]`.
         *
         */
        videos?: Array<Array<unknown>>;
        /**
         * Total videos matching the filters, across all pages.
         */
        total?: number;
        offset?: number;
        limit?: number;
        /**
         * Whether a further page is available.
         */
        hasMore?: boolean;
        /**
         * Per-season and per-style counts, when requested.
         */
        facets?: {
            yearCounts?: {
                [key: string]: number;
            };
            styleCounts?: {
                [key: string]: number;
            };
        };
    };
};
export type ListVideosResponse = ListVideosResponses[keyof ListVideosResponses];
export type GetVideoMetaData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/videos/meta';
};
export type GetVideoMetaResponses = {
    /**
     * Video library metadata.
     */
    200: {
        /**
         * Library totals per source, debate style and top-pick flag.
         */
        counts?: {
            [key: string]: unknown;
        };
        /**
         * Lecture categories with their slug, size and popularity.
         */
        lectureCategories?: Array<{
            [key: string]: unknown;
        }>;
        /**
         * Historical debate resolution topics by year.
         */
        topics?: Array<{
            [key: string]: unknown;
        }>;
        /**
         * National championship winners by year.
         */
        champions?: Array<{
            [key: string]: unknown;
        }>;
        /**
         * Topics and champions merged by season year.
         */
        history?: {
            [key: string]: unknown;
        };
    };
};
export type GetVideoMetaResponse = GetVideoMetaResponses[keyof GetVideoMetaResponses];
export type GetVideoSeedStatusData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/admin/videos/seed';
};
export type GetVideoSeedStatusErrors = {
    /**
     * Caller is not an admin.
     */
    403: unknown;
};
export type GetVideoSeedStatusResponses = {
    /**
     * Current table state.
     */
    200: {
        rows?: number;
        lastSeededAt?: number;
        servingFrom?: 'sql' | 'json';
    };
};
export type GetVideoSeedStatusResponse = GetVideoSeedStatusResponses[keyof GetVideoSeedStatusResponses];
export type SeedVideosData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/admin/videos/seed';
};
export type SeedVideosErrors = {
    /**
     * Caller is not an admin.
     */
    403: unknown;
};
export type SeedVideosResponses = {
    /**
     * Seed run completed.
     */
    200: {
        ok?: boolean;
        /**
         * Rows upserted.
         */
        rows?: number;
        statements?: number;
        durationMs?: number;
    };
};
export type SeedVideosResponse = SeedVideosResponses[keyof SeedVideosResponses];
export type GetVideoTranscriptData = {
    body?: never;
    path?: never;
    query: {
        videoId: string;
    };
    url: '/transcript';
};
export type GetVideoTranscriptErrors = {
    /**
     * Missing videoId.
     */
    400: Error;
    /**
     * No transcript available for this video.
     */
    404: Error;
};
export type GetVideoTranscriptError = GetVideoTranscriptErrors[keyof GetVideoTranscriptErrors];
export type GetVideoTranscriptResponses = {
    /**
     * Transcript snippets.
     */
    200: {
        videoId?: string;
        snippets?: Array<{
            text?: string;
            start?: number;
            duration?: number;
        }>;
    };
};
export type GetVideoTranscriptResponse = GetVideoTranscriptResponses[keyof GetVideoTranscriptResponses];
export type ListNamesData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/names';
};
export type ListNamesResponses = {
    /**
     * Name list.
     */
    200: {
        names?: Array<string>;
    };
};
export type ListNamesResponse = ListNamesResponses[keyof ListNamesResponses];
export type GetBadgeData = {
    body?: never;
    path?: never;
    query: {
        /**
         * Text on the left of the badge (80 characters or fewer).
         */
        label: string;
        /**
         * Value on the right of the badge (40 characters or fewer).
         */
        number?: string;
        /**
         * Alternative to `number`; also takes formatted text such as `1.2k`. `number` wins if both are given.
         */
        value?: string;
        /**
         * Top gradient colour of the label side, as hex (`#159af0` or `#09f`).
         */
        color?: string;
        /**
         * Bottom gradient colour of the label side, as hex.
         */
        colorDark?: string;
    };
    url: '/badge';
};
export type GetBadgeErrors = {
    /**
     * Missing label, a parameter too long, or a colour that isn't hex.
     */
    400: Error;
};
export type GetBadgeError = GetBadgeErrors[keyof GetBadgeErrors];
export type GetBadgeResponses = {
    /**
     * The badge image. Cached publicly for an hour.
     */
    200: Blob | File;
};
export type GetBadgeResponse = GetBadgeResponses[keyof GetBadgeResponses];
export type GetYoutubeStatsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/youtube-stats';
};
export type GetYoutubeStatsResponses = {
    /**
     * YouTube stats snapshot.
     */
    200: {
        [key: string]: unknown;
    };
};
export type GetYoutubeStatsResponse = GetYoutubeStatsResponses[keyof GetYoutubeStatsResponses];
export type GetAuthProvidersData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/auth/providers';
};
export type GetAuthProvidersResponses = {
    /**
     * Configured providers.
     */
    200: {
        providers?: Array<'google' | 'discord' | 'linkedin'>;
        googleClientId?: string;
    };
};
export type GetAuthProvidersResponse = GetAuthProvidersResponses[keyof GetAuthProvidersResponses];
export type ListVideoIssuesData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/video-issues';
};
export type ListVideoIssuesResponses = {
    /**
     * Reported issues.
     */
    200: {
        issues?: Array<VideoIssue>;
    };
};
export type ListVideoIssuesResponse = ListVideoIssuesResponses[keyof ListVideoIssuesResponses];
export type ReportVideoIssueData = {
    body: VideoIssue;
    path?: never;
    query?: never;
    url: '/video-issues';
};
export type ReportVideoIssueErrors = {
    /**
     * Missing videoId, issue, or timestamp.
     */
    400: Error;
    /**
     * Failed to persist the issue.
     */
    500: Error;
};
export type ReportVideoIssueError = ReportVideoIssueErrors[keyof ReportVideoIssueErrors];
export type ReportVideoIssueResponses = {
    /**
     * Issue recorded.
     */
    200: SuccessResult;
};
export type ReportVideoIssueResponse = ReportVideoIssueResponses[keyof ReportVideoIssueResponses];
export type GetYoutubeResyncRunsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/admin/youtube/resync';
};
export type GetYoutubeResyncRunsErrors = {
    /**
     * Caller is not an admin.
     */
    403: Error;
};
export type GetYoutubeResyncRunsError = GetYoutubeResyncRunsErrors[keyof GetYoutubeResyncRunsErrors];
export type GetYoutubeResyncRunsResponses = {
    /**
     * Recent resync runs, newest first.
     */
    200: {
        runs?: Array<{
            [key: string]: unknown;
        }>;
    };
};
export type GetYoutubeResyncRunsResponse = GetYoutubeResyncRunsResponses[keyof GetYoutubeResyncRunsResponses];
export type ResyncYoutubeVideosData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/admin/youtube/resync';
};
export type ResyncYoutubeVideosErrors = {
    /**
     * Caller is not an admin.
     */
    403: Error;
    /**
     * Resync failed.
     */
    500: Error;
};
export type ResyncYoutubeVideosError = ResyncYoutubeVideosErrors[keyof ResyncYoutubeVideosErrors];
export type ResyncYoutubeVideosResponses = {
    /**
     * Resync completed.
     */
    200: {
        [key: string]: unknown;
    };
};
export type ResyncYoutubeVideosResponse = ResyncYoutubeVideosResponses[keyof ResyncYoutubeVideosResponses];
export type ListAdminYoutubeVideosData = {
    body?: never;
    path?: never;
    query?: {
        limit?: number;
        /**
         * Opaque keyset cursor from a previous response's nextCursor.
         */
        cursor?: string;
        style?: number;
        channel?: string;
    };
    url: '/admin/youtube/videos';
};
export type ListAdminYoutubeVideosErrors = {
    /**
     * Caller is not an admin.
     */
    403: Error;
};
export type ListAdminYoutubeVideosError = ListAdminYoutubeVideosErrors[keyof ListAdminYoutubeVideosErrors];
export type ListAdminYoutubeVideosResponses = {
    /**
     * Page of videos.
     */
    200: {
        videos?: Array<{
            [key: string]: unknown;
        }>;
        nextCursor?: string;
    };
};
export type ListAdminYoutubeVideosResponse = ListAdminYoutubeVideosResponses[keyof ListAdminYoutubeVideosResponses];
export type CheckEvidenceReuseData = {
    body?: never;
    path?: never;
    query: {
        url: string;
    };
    url: '/evidence-reuse-check';
};
export type CheckEvidenceReuseErrors = {
    /**
     * Missing or invalid url.
     */
    400: Error;
};
export type CheckEvidenceReuseError = CheckEvidenceReuseErrors[keyof CheckEvidenceReuseErrors];
export type CheckEvidenceReuseResponses = {
    /**
     * Reuse check result.
     */
    200: {
        url?: string;
        alreadyCut?: boolean;
        matches?: Array<EvidenceReuseMatch>;
    };
};
export type CheckEvidenceReuseResponse = CheckEvidenceReuseResponses[keyof CheckEvidenceReuseResponses];
export type RegisterEvidenceReuseData = {
    body: EvidenceReuseMatch & {
        contributorId?: string;
    };
    path?: never;
    query?: never;
    url: '/evidence-reuse-check';
};
export type RegisterEvidenceReuseErrors = {
    /**
     * Missing id or sourceUrl.
     */
    400: Error;
};
export type RegisterEvidenceReuseError = RegisterEvidenceReuseErrors[keyof RegisterEvidenceReuseErrors];
export type RegisterEvidenceReuseResponses = {
    /**
     * Registered.
     */
    201: EvidenceReuseMatch;
};
export type RegisterEvidenceReuseResponse = RegisterEvidenceReuseResponses[keyof RegisterEvidenceReuseResponses];
export type AnnotateEvidenceReuseCardData = {
    body: {
        cardId: number;
    };
    path?: never;
    query?: never;
    url: '/evidence-reuse-check/annotate';
};
export type AnnotateEvidenceReuseCardErrors = {
    /**
     * Missing or invalid cardId.
     */
    400: Error;
    /**
     * Not annotated yet, and no session to generate it.
     */
    401: Error;
    /**
     * No card with that id.
     */
    404: Error;
};
export type AnnotateEvidenceReuseCardError = AnnotateEvidenceReuseCardErrors[keyof AnnotateEvidenceReuseCardErrors];
export type AnnotateEvidenceReuseCardResponses = {
    /**
     * The card's annotation.
     */
    200: {
        cardId: number;
        annotation: CardReuseAnnotation;
        /**
         * True when served from the saved annotation rather than a new model call.
         */
        cached: boolean;
    };
};
export type AnnotateEvidenceReuseCardResponse = AnnotateEvidenceReuseCardResponses[keyof AnnotateEvidenceReuseCardResponses];
export type PullFlowEditsData = {
    body?: never;
    path?: never;
    query: {
        flowId: number;
        /**
         * Only edits newer than this epoch-ms timestamp.
         */
        sinceMs?: number;
    };
    url: '/flow-sync';
};
export type PullFlowEditsErrors = {
    /**
     * Invalid flowId or sinceMs.
     */
    400: Error;
};
export type PullFlowEditsError = PullFlowEditsErrors[keyof PullFlowEditsErrors];
export type PullFlowEditsResponses = {
    /**
     * Edits since sinceMs, oldest first.
     */
    200: {
        edits?: Array<FlowEdit>;
    };
};
export type PullFlowEditsResponse = PullFlowEditsResponses[keyof PullFlowEditsResponses];
export type PushFlowEditData = {
    body: FlowEdit;
    path?: never;
    query?: never;
    url: '/flow-sync';
};
export type PushFlowEditErrors = {
    /**
     * Invalid edit payload.
     */
    400: Error;
};
export type PushFlowEditError = PushFlowEditErrors[keyof PushFlowEditErrors];
export type PushFlowEditResponses = {
    /**
     * Edit stored.
     */
    201: FlowEdit;
};
export type PushFlowEditResponse = PushFlowEditResponses[keyof PushFlowEditResponses];
export type ReasonAiCompleteData = {
    body: {
        system?: string;
        messages: Array<{
            role: 'user' | 'assistant';
            /**
             * A string, or an array of text/image content blocks.
             */
            content: unknown;
        }>;
        /**
         * Capped at 16384.
         */
        maxTokens?: number;
        temperature?: number;
    };
    path?: never;
    query?: never;
    url: '/reason-ai';
};
export type ReasonAiCompleteErrors = {
    /**
     * Invalid JSON body or empty messages.
     */
    400: Error;
    /**
     * Sign in to use AI features.
     */
    401: Error;
    /**
     * Request is too large.
     */
    413: Error;
    /**
     * Upstream Anthropic API error.
     */
    502: Error;
    /**
     * AI features are not configured on this server.
     */
    503: Error;
};
export type ReasonAiCompleteError = ReasonAiCompleteErrors[keyof ReasonAiCompleteErrors];
export type ReasonAiCompleteResponses = {
    /**
     * Completion text.
     */
    200: {
        text?: string;
        stopReason?: string;
    };
};
export type ReasonAiCompleteResponse = ReasonAiCompleteResponses[keyof ReasonAiCompleteResponses];
export type GetUserSettingsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/settings';
};
export type GetUserSettingsErrors = {
    /**
     * Sign in to load your account settings.
     */
    401: Error;
};
export type GetUserSettingsError = GetUserSettingsErrors[keyof GetUserSettingsErrors];
export type GetUserSettingsResponses = {
    /**
     * Current (or default) settings.
     */
    200: UserSettings;
};
export type GetUserSettingsResponse = GetUserSettingsResponses[keyof GetUserSettingsResponses];
export type UpdateUserSettingsData = {
    /**
     * Partial `UserSettings` patch.
     */
    body: {
        [key: string]: unknown;
    };
    path?: never;
    query?: never;
    url: '/settings';
};
export type UpdateUserSettingsErrors = {
    /**
     * Invalid JSON body, invalid field value, or no fields given.
     */
    400: Error;
    /**
     * Sign in to save your account settings.
     */
    401: Error;
};
export type UpdateUserSettingsError = UpdateUserSettingsErrors[keyof UpdateUserSettingsErrors];
export type UpdateUserSettingsResponses = {
    /**
     * The resulting full settings.
     */
    200: UserSettings;
};
export type UpdateUserSettingsResponse = UpdateUserSettingsResponses[keyof UpdateUserSettingsResponses];
export type ListDocumentsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/doc/documents';
};
export type ListDocumentsResponses = {
    /**
     * Documents, newest-updated first.
     */
    200: Array<Document>;
};
export type ListDocumentsResponse = ListDocumentsResponses[keyof ListDocumentsResponses];
export type CreateDocumentData = {
    body?: {
        title?: string;
        content?: string;
    };
    path?: never;
    query?: never;
    url: '/doc/documents';
};
export type CreateDocumentResponses = {
    /**
     * Created document.
     */
    201: Document;
};
export type CreateDocumentResponse = CreateDocumentResponses[keyof CreateDocumentResponses];
export type DeleteDocumentData = {
    body?: never;
    path: {
        id: number;
    };
    query?: never;
    url: '/doc/documents/{id}';
};
export type DeleteDocumentErrors = {
    /**
     * Not the owner of this document.
     */
    403: Error;
    /**
     * Document not found.
     */
    404: Error;
};
export type DeleteDocumentError = DeleteDocumentErrors[keyof DeleteDocumentErrors];
export type DeleteDocumentResponses = {
    /**
     * Deleted.
     */
    200: SuccessResult;
};
export type DeleteDocumentResponse = DeleteDocumentResponses[keyof DeleteDocumentResponses];
export type GetDocumentData = {
    body?: never;
    path: {
        id: number;
    };
    query?: never;
    url: '/doc/documents/{id}';
};
export type GetDocumentErrors = {
    /**
     * Not the owner of this document.
     */
    403: Error;
    /**
     * Document not found.
     */
    404: Error;
};
export type GetDocumentError = GetDocumentErrors[keyof GetDocumentErrors];
export type GetDocumentResponses = {
    /**
     * The document.
     */
    200: Document;
};
export type GetDocumentResponse = GetDocumentResponses[keyof GetDocumentResponses];
export type UpdateDocumentData = {
    body?: {
        title?: string;
        content?: string;
    };
    path: {
        id: number;
    };
    query?: never;
    url: '/doc/documents/{id}';
};
export type UpdateDocumentErrors = {
    /**
     * Invalid JSON body.
     */
    400: Error;
    /**
     * Not the owner of this document.
     */
    403: Error;
    /**
     * Document not found.
     */
    404: Error;
};
export type UpdateDocumentError = UpdateDocumentErrors[keyof UpdateDocumentErrors];
export type UpdateDocumentResponses = {
    /**
     * Updated document.
     */
    200: Document;
};
export type UpdateDocumentResponse = UpdateDocumentResponses[keyof UpdateDocumentResponses];
export type ListFlowsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/flows';
};
export type ListFlowsErrors = {
    /**
     * Sign in to view your saved flows.
     */
    401: Error;
};
export type ListFlowsError = ListFlowsErrors[keyof ListFlowsErrors];
export type ListFlowsResponses = {
    /**
     * Flow summaries, newest-updated first.
     */
    200: Array<SavedRecordSummary>;
};
export type ListFlowsResponse = ListFlowsResponses[keyof ListFlowsResponses];
export type DeleteFlowData = {
    body?: never;
    path: {
        clientId: number;
    };
    query?: never;
    url: '/flows/{clientId}';
};
export type DeleteFlowErrors = {
    /**
     * Sign in to manage your saved flows.
     */
    401: Error;
};
export type DeleteFlowError = DeleteFlowErrors[keyof DeleteFlowErrors];
export type DeleteFlowResponses = {
    /**
     * Deleted.
     */
    200: SuccessResult;
};
export type DeleteFlowResponse = DeleteFlowResponses[keyof DeleteFlowResponses];
export type GetFlowData = {
    body?: never;
    path: {
        clientId: number;
    };
    query?: never;
    url: '/flows/{clientId}';
};
export type GetFlowErrors = {
    /**
     * Invalid flow id.
     */
    400: Error;
    /**
     * Sign in to load your saved flows.
     */
    401: Error;
    /**
     * Saved flow not found.
     */
    404: Error;
};
export type GetFlowError = GetFlowErrors[keyof GetFlowErrors];
export type GetFlowResponses = {
    /**
     * The saved flow.
     */
    200: Flow;
};
export type GetFlowResponse = GetFlowResponses[keyof GetFlowResponses];
export type SyncFlowData = {
    body: {
        flow: Flow;
    };
    path: {
        clientId: number;
    };
    query?: never;
    url: '/flows/{clientId}';
};
export type SyncFlowErrors = {
    /**
     * Invalid JSON body, invalid flow, or clientId mismatch.
     */
    400: Error;
    /**
     * Sign in to save flows to your account.
     */
    401: Error;
    /**
     * This flow is too large to save to your account.
     */
    413: Error;
};
export type SyncFlowError = SyncFlowErrors[keyof SyncFlowErrors];
export type SyncFlowResponses = {
    /**
     * Upserted.
     */
    200: SyncAck;
};
export type SyncFlowResponse = SyncFlowResponses[keyof SyncFlowResponses];
export type ListRoundsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/rounds';
};
export type ListRoundsErrors = {
    /**
     * Sign in to view your saved rounds.
     */
    401: Error;
};
export type ListRoundsError = ListRoundsErrors[keyof ListRoundsErrors];
export type ListRoundsResponses = {
    /**
     * Round summaries, newest-updated first.
     */
    200: Array<SavedRecordSummary>;
};
export type ListRoundsResponse = ListRoundsResponses[keyof ListRoundsResponses];
export type DeleteRoundData = {
    body?: never;
    path: {
        clientId: number;
    };
    query?: never;
    url: '/rounds/{clientId}';
};
export type DeleteRoundErrors = {
    /**
     * Sign in to manage your saved rounds.
     */
    401: Error;
};
export type DeleteRoundError = DeleteRoundErrors[keyof DeleteRoundErrors];
export type DeleteRoundResponses = {
    /**
     * Deleted.
     */
    200: SuccessResult;
};
export type DeleteRoundResponse = DeleteRoundResponses[keyof DeleteRoundResponses];
export type GetRoundData = {
    body?: never;
    path: {
        clientId: number;
    };
    query?: never;
    url: '/rounds/{clientId}';
};
export type GetRoundErrors = {
    /**
     * Invalid round id.
     */
    400: Error;
    /**
     * Sign in to load your saved rounds.
     */
    401: Error;
    /**
     * Saved round not found.
     */
    404: Error;
};
export type GetRoundError = GetRoundErrors[keyof GetRoundErrors];
export type GetRoundResponses = {
    /**
     * The saved round.
     */
    200: Round;
};
export type GetRoundResponse = GetRoundResponses[keyof GetRoundResponses];
export type SyncRoundData = {
    body: {
        round: Round;
    };
    path: {
        clientId: number;
    };
    query?: never;
    url: '/rounds/{clientId}';
};
export type SyncRoundErrors = {
    /**
     * Invalid JSON body, invalid round, or clientId mismatch.
     */
    400: Error;
    /**
     * Sign in to save rounds to your account.
     */
    401: Error;
    /**
     * This round is too large to save to your account.
     */
    413: Error;
};
export type SyncRoundError = SyncRoundErrors[keyof SyncRoundErrors];
export type SyncRoundResponses = {
    /**
     * Upserted.
     */
    200: SyncAck;
};
export type SyncRoundResponse = SyncRoundResponses[keyof SyncRoundResponses];
export type ListJudgeDecisionsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/judge-decisions';
};
export type ListJudgeDecisionsErrors = {
    /**
     * Sign in to view your synced judge decisions.
     */
    401: Error;
};
export type ListJudgeDecisionsError = ListJudgeDecisionsErrors[keyof ListJudgeDecisionsErrors];
export type ListJudgeDecisionsResponses = {
    /**
     * Full records, across every round.
     */
    200: Array<JudgeDecisionRecord>;
};
export type ListJudgeDecisionsResponse = ListJudgeDecisionsResponses[keyof ListJudgeDecisionsResponses];
export type DeleteJudgeDecisionData = {
    body?: never;
    path: {
        decisionId: string;
    };
    query?: never;
    url: '/judge-decisions/{decisionId}';
};
export type DeleteJudgeDecisionErrors = {
    /**
     * Sign in to manage your synced judge decisions.
     */
    401: Error;
};
export type DeleteJudgeDecisionError = DeleteJudgeDecisionErrors[keyof DeleteJudgeDecisionErrors];
export type DeleteJudgeDecisionResponses = {
    /**
     * Deleted.
     */
    200: SuccessResult;
};
export type DeleteJudgeDecisionResponse = DeleteJudgeDecisionResponses[keyof DeleteJudgeDecisionResponses];
export type SyncJudgeDecisionData = {
    body: {
        record: JudgeDecisionRecord;
    };
    path: {
        decisionId: string;
    };
    query?: never;
    url: '/judge-decisions/{decisionId}';
};
export type SyncJudgeDecisionErrors = {
    /**
     * Invalid JSON body, invalid record, or decisionId mismatch.
     */
    400: Error;
    /**
     * Sign in to sync judge decisions to your account.
     */
    401: Error;
    /**
     * This judge decision is too large to sync to your account.
     */
    413: Error;
};
export type SyncJudgeDecisionError = SyncJudgeDecisionErrors[keyof SyncJudgeDecisionErrors];
export type SyncJudgeDecisionResponses = {
    /**
     * Upserted.
     */
    200: SyncAck;
};
export type SyncJudgeDecisionResponse = SyncJudgeDecisionResponses[keyof SyncJudgeDecisionResponses];
export type ListRoundPairingsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/round-pairings';
};
export type ListRoundPairingsErrors = {
    /**
     * Sign in to view your synced round pairings.
     */
    401: Error;
};
export type ListRoundPairingsError = ListRoundPairingsErrors[keyof ListRoundPairingsErrors];
export type ListRoundPairingsResponses = {
    /**
     * Full records.
     */
    200: Array<RoundPairingRecord>;
};
export type ListRoundPairingsResponse = ListRoundPairingsResponses[keyof ListRoundPairingsResponses];
export type DeleteRoundPairingData = {
    body?: never;
    path: {
        pairingId: string;
    };
    query?: never;
    url: '/round-pairings/{pairingId}';
};
export type DeleteRoundPairingErrors = {
    /**
     * Sign in to manage your synced round pairings.
     */
    401: Error;
};
export type DeleteRoundPairingError = DeleteRoundPairingErrors[keyof DeleteRoundPairingErrors];
export type DeleteRoundPairingResponses = {
    /**
     * Deleted.
     */
    200: SuccessResult;
};
export type DeleteRoundPairingResponse = DeleteRoundPairingResponses[keyof DeleteRoundPairingResponses];
export type SyncRoundPairingData = {
    body: {
        record: RoundPairingRecord;
    };
    path: {
        pairingId: string;
    };
    query?: never;
    url: '/round-pairings/{pairingId}';
};
export type SyncRoundPairingErrors = {
    /**
     * Invalid JSON body, invalid record, or pairingId mismatch.
     */
    400: Error;
    /**
     * Sign in to sync round pairings to your account.
     */
    401: Error;
    /**
     * This pairing is too large to sync to your account.
     */
    413: Error;
};
export type SyncRoundPairingError = SyncRoundPairingErrors[keyof SyncRoundPairingErrors];
export type SyncRoundPairingResponses = {
    /**
     * Upserted.
     */
    200: SyncAck;
};
export type SyncRoundPairingResponse = SyncRoundPairingResponses[keyof SyncRoundPairingResponses];
export type ListStrategyRecommendationsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/strategy-recommendations';
};
export type ListStrategyRecommendationsErrors = {
    /**
     * Sign in to view your synced strategy recommendations.
     */
    401: Error;
};
export type ListStrategyRecommendationsError = ListStrategyRecommendationsErrors[keyof ListStrategyRecommendationsErrors];
export type ListStrategyRecommendationsResponses = {
    /**
     * Full records, across every matchup.
     */
    200: Array<StrategyRecommendationRecord>;
};
export type ListStrategyRecommendationsResponse = ListStrategyRecommendationsResponses[keyof ListStrategyRecommendationsResponses];
export type DeleteStrategyRecommendationData = {
    body?: never;
    path: {
        recommendationId: string;
    };
    query?: never;
    url: '/strategy-recommendations/{recommendationId}';
};
export type DeleteStrategyRecommendationErrors = {
    /**
     * Sign in to manage your synced strategy recommendations.
     */
    401: Error;
};
export type DeleteStrategyRecommendationError = DeleteStrategyRecommendationErrors[keyof DeleteStrategyRecommendationErrors];
export type DeleteStrategyRecommendationResponses = {
    /**
     * Deleted.
     */
    200: SuccessResult;
};
export type DeleteStrategyRecommendationResponse = DeleteStrategyRecommendationResponses[keyof DeleteStrategyRecommendationResponses];
export type SyncStrategyRecommendationData = {
    body: {
        record: StrategyRecommendationRecord;
    };
    path: {
        recommendationId: string;
    };
    query?: never;
    url: '/strategy-recommendations/{recommendationId}';
};
export type SyncStrategyRecommendationErrors = {
    /**
     * Invalid JSON body, invalid record, or recommendationId mismatch.
     */
    400: Error;
    /**
     * Sign in to sync strategy recommendations to your account.
     */
    401: Error;
    /**
     * This strategy recommendation is too large to sync to your account.
     */
    413: Error;
};
export type SyncStrategyRecommendationError = SyncStrategyRecommendationErrors[keyof SyncStrategyRecommendationErrors];
export type SyncStrategyRecommendationResponses = {
    /**
     * Upserted.
     */
    200: SyncAck;
};
export type SyncStrategyRecommendationResponse = SyncStrategyRecommendationResponses[keyof SyncStrategyRecommendationResponses];
export type ListCounselPanelAssessmentsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/counsel-panel-assessments';
};
export type ListCounselPanelAssessmentsErrors = {
    /**
     * Sign in to view your synced counsel-panel assessments.
     */
    401: Error;
};
export type ListCounselPanelAssessmentsError = ListCounselPanelAssessmentsErrors[keyof ListCounselPanelAssessmentsErrors];
export type ListCounselPanelAssessmentsResponses = {
    /**
     * Full records, across every round.
     */
    200: Array<CounselPanelAssessmentRecord>;
};
export type ListCounselPanelAssessmentsResponse = ListCounselPanelAssessmentsResponses[keyof ListCounselPanelAssessmentsResponses];
export type DeleteCounselPanelAssessmentData = {
    body?: never;
    path: {
        assessmentId: string;
    };
    query?: never;
    url: '/counsel-panel-assessments/{assessmentId}';
};
export type DeleteCounselPanelAssessmentErrors = {
    /**
     * Sign in to manage your synced counsel-panel assessments.
     */
    401: Error;
};
export type DeleteCounselPanelAssessmentError = DeleteCounselPanelAssessmentErrors[keyof DeleteCounselPanelAssessmentErrors];
export type DeleteCounselPanelAssessmentResponses = {
    /**
     * Deleted.
     */
    200: SuccessResult;
};
export type DeleteCounselPanelAssessmentResponse = DeleteCounselPanelAssessmentResponses[keyof DeleteCounselPanelAssessmentResponses];
export type SyncCounselPanelAssessmentData = {
    body: {
        record: CounselPanelAssessmentRecord;
    };
    path: {
        assessmentId: string;
    };
    query?: never;
    url: '/counsel-panel-assessments/{assessmentId}';
};
export type SyncCounselPanelAssessmentErrors = {
    /**
     * Invalid JSON body, invalid record, or assessmentId mismatch.
     */
    400: Error;
    /**
     * Sign in to sync counsel-panel assessments to your account.
     */
    401: Error;
    /**
     * This counsel-panel assessment is too large to sync to your account.
     */
    413: Error;
};
export type SyncCounselPanelAssessmentError = SyncCounselPanelAssessmentErrors[keyof SyncCounselPanelAssessmentErrors];
export type SyncCounselPanelAssessmentResponses = {
    /**
     * Upserted.
     */
    200: SyncAck;
};
export type SyncCounselPanelAssessmentResponse = SyncCounselPanelAssessmentResponses[keyof SyncCounselPanelAssessmentResponses];
export type ListSpeechSendLogData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/speech-send-log';
};
export type ListSpeechSendLogErrors = {
    /**
     * Sign in to view your synced speech-document history.
     */
    401: Error;
};
export type ListSpeechSendLogError = ListSpeechSendLogErrors[keyof ListSpeechSendLogErrors];
export type ListSpeechSendLogResponses = {
    /**
     * Full records, oldest first.
     */
    200: Array<SpeechSendLogEntry>;
};
export type ListSpeechSendLogResponse = ListSpeechSendLogResponses[keyof ListSpeechSendLogResponses];
export type DeleteSpeechSendLogEntryData = {
    body?: never;
    path: {
        entryId: string;
    };
    query?: never;
    url: '/speech-send-log/{entryId}';
};
export type DeleteSpeechSendLogEntryErrors = {
    /**
     * Sign in to manage your synced speech-document history.
     */
    401: Error;
};
export type DeleteSpeechSendLogEntryError = DeleteSpeechSendLogEntryErrors[keyof DeleteSpeechSendLogEntryErrors];
export type DeleteSpeechSendLogEntryResponses = {
    /**
     * Deleted.
     */
    200: SuccessResult;
};
export type DeleteSpeechSendLogEntryResponse = DeleteSpeechSendLogEntryResponses[keyof DeleteSpeechSendLogEntryResponses];
export type SyncSpeechSendLogEntryData = {
    body: {
        entry: SpeechSendLogEntry;
    };
    path: {
        entryId: string;
    };
    query?: never;
    url: '/speech-send-log/{entryId}';
};
export type SyncSpeechSendLogEntryErrors = {
    /**
     * Invalid JSON body, invalid entry, or entryId mismatch.
     */
    400: Error;
    /**
     * Sign in to sync speech-document history to your account.
     */
    401: Error;
    /**
     * This entry is too large to sync to your account.
     */
    413: Error;
};
export type SyncSpeechSendLogEntryError = SyncSpeechSendLogEntryErrors[keyof SyncSpeechSendLogEntryErrors];
export type SyncSpeechSendLogEntryResponses = {
    /**
     * Upserted.
     */
    200: SyncAck;
};
export type SyncSpeechSendLogEntryResponse = SyncSpeechSendLogEntryResponses[keyof SyncSpeechSendLogEntryResponses];
export type ListCoachMaterialsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/coach-materials';
};
export type ListCoachMaterialsErrors = {
    /**
     * Sign in to view your synced coach materials.
     */
    401: Error;
};
export type ListCoachMaterialsError = ListCoachMaterialsErrors[keyof ListCoachMaterialsErrors];
export type ListCoachMaterialsResponses = {
    /**
     * Full records.
     */
    200: Array<CoachMaterial>;
};
export type ListCoachMaterialsResponse = ListCoachMaterialsResponses[keyof ListCoachMaterialsResponses];
export type DeleteCoachMaterialData = {
    body?: never;
    path: {
        materialId: string;
    };
    query?: never;
    url: '/coach-materials/{materialId}';
};
export type DeleteCoachMaterialErrors = {
    /**
     * Sign in to manage your synced coach materials.
     */
    401: Error;
};
export type DeleteCoachMaterialError = DeleteCoachMaterialErrors[keyof DeleteCoachMaterialErrors];
export type DeleteCoachMaterialResponses = {
    /**
     * Deleted.
     */
    200: SuccessResult;
};
export type DeleteCoachMaterialResponse = DeleteCoachMaterialResponses[keyof DeleteCoachMaterialResponses];
export type SyncCoachMaterialData = {
    body: {
        record: CoachMaterial;
    };
    path: {
        materialId: string;
    };
    query?: never;
    url: '/coach-materials/{materialId}';
};
export type SyncCoachMaterialErrors = {
    /**
     * Invalid JSON body, invalid record, or materialId mismatch.
     */
    400: Error;
    /**
     * Sign in to sync coach materials to your account.
     */
    401: Error;
    /**
     * This material is too large to sync to your account.
     */
    413: Error;
};
export type SyncCoachMaterialError = SyncCoachMaterialErrors[keyof SyncCoachMaterialErrors];
export type SyncCoachMaterialResponses = {
    /**
     * Upserted.
     */
    200: SyncAck;
};
export type SyncCoachMaterialResponse = SyncCoachMaterialResponses[keyof SyncCoachMaterialResponses];
export type ListCoachMaterialVersionsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/coach-material-versions';
};
export type ListCoachMaterialVersionsErrors = {
    /**
     * Sign in to view your synced coach-material version history.
     */
    401: Error;
};
export type ListCoachMaterialVersionsError = ListCoachMaterialVersionsErrors[keyof ListCoachMaterialVersionsErrors];
export type ListCoachMaterialVersionsResponses = {
    /**
     * Full records, across every material.
     */
    200: Array<CoachMaterialVersion>;
};
export type ListCoachMaterialVersionsResponse = ListCoachMaterialVersionsResponses[keyof ListCoachMaterialVersionsResponses];
export type DeleteCoachMaterialVersionData = {
    body?: never;
    path: {
        versionId: string;
    };
    query?: never;
    url: '/coach-material-versions/{versionId}';
};
export type DeleteCoachMaterialVersionErrors = {
    /**
     * Sign in to manage your synced coach-material version history.
     */
    401: Error;
};
export type DeleteCoachMaterialVersionError = DeleteCoachMaterialVersionErrors[keyof DeleteCoachMaterialVersionErrors];
export type DeleteCoachMaterialVersionResponses = {
    /**
     * Deleted.
     */
    200: SuccessResult;
};
export type DeleteCoachMaterialVersionResponse = DeleteCoachMaterialVersionResponses[keyof DeleteCoachMaterialVersionResponses];
export type SyncCoachMaterialVersionData = {
    body: {
        record: CoachMaterialVersion;
    };
    path: {
        versionId: string;
    };
    query?: never;
    url: '/coach-material-versions/{versionId}';
};
export type SyncCoachMaterialVersionErrors = {
    /**
     * Invalid JSON body, invalid record, or versionId mismatch.
     */
    400: Error;
    /**
     * Sign in to sync coach-material version history to your account.
     */
    401: Error;
    /**
     * This version is too large to sync to your account.
     */
    413: Error;
};
export type SyncCoachMaterialVersionError = SyncCoachMaterialVersionErrors[keyof SyncCoachMaterialVersionErrors];
export type SyncCoachMaterialVersionResponses = {
    /**
     * Upserted.
     */
    200: SyncAck;
};
export type SyncCoachMaterialVersionResponse = SyncCoachMaterialVersionResponses[keyof SyncCoachMaterialVersionResponses];
export type ListDailyBestCardCommentsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/daily-best-card-comments';
};
export type ListDailyBestCardCommentsErrors = {
    /**
     * Sign in to view your synced comments.
     */
    401: Error;
};
export type ListDailyBestCardCommentsError = ListDailyBestCardCommentsErrors[keyof ListDailyBestCardCommentsErrors];
export type ListDailyBestCardCommentsResponses = {
    /**
     * Full records, across every day.
     */
    200: Array<DailyBestCardComment>;
};
export type ListDailyBestCardCommentsResponse = ListDailyBestCardCommentsResponses[keyof ListDailyBestCardCommentsResponses];
export type DeleteDailyBestCardCommentData = {
    body?: never;
    path: {
        commentId: string;
    };
    query?: never;
    url: '/daily-best-card-comments/{commentId}';
};
export type DeleteDailyBestCardCommentErrors = {
    /**
     * Sign in to manage your synced comments.
     */
    401: Error;
};
export type DeleteDailyBestCardCommentError = DeleteDailyBestCardCommentErrors[keyof DeleteDailyBestCardCommentErrors];
export type DeleteDailyBestCardCommentResponses = {
    /**
     * Deleted.
     */
    200: SuccessResult;
};
export type DeleteDailyBestCardCommentResponse = DeleteDailyBestCardCommentResponses[keyof DeleteDailyBestCardCommentResponses];
export type SyncDailyBestCardCommentData = {
    body: {
        comment: DailyBestCardComment;
    };
    path: {
        commentId: string;
    };
    query?: never;
    url: '/daily-best-card-comments/{commentId}';
};
export type SyncDailyBestCardCommentErrors = {
    /**
     * Invalid JSON body, invalid comment, or commentId mismatch.
     */
    400: Error;
    /**
     * Sign in to sync comments to your account.
     */
    401: Error;
    /**
     * This comment is too large to sync to your account.
     */
    413: Error;
};
export type SyncDailyBestCardCommentError = SyncDailyBestCardCommentErrors[keyof SyncDailyBestCardCommentErrors];
export type SyncDailyBestCardCommentResponses = {
    /**
     * Upserted.
     */
    200: SyncAck;
};
export type SyncDailyBestCardCommentResponse = SyncDailyBestCardCommentResponses[keyof SyncDailyBestCardCommentResponses];
export type ListTournamentsRestData = {
    body?: never;
    path?: never;
    query?: {
        /**
         * Maximum number of tournaments to return (default 50, max 500)
         */
        limit?: number;
        /**
         * Number of tournaments to skip
         */
        offset?: number;
        /**
         * Filter tournaments to those approved in this circuit
         */
        circuit?: number;
        /**
         * Return tournaments with start date after this UTC timestamp
         */
        startAfter?: string;
        /**
         * Return tournaments with start date before this UTC timestamp
         */
        startBefore?: string;
        /**
         * Comma-separated tournament fields (e.g., id,name,start)
         */
        fields?: string;
        /**
         * Comma-separated event fields to include when requesting events
         */
        'fields[events]'?: string;
        /**
         * Filter tournaments to those with published results
         */
        publishedResults?: boolean;
    };
    url: '/tabroom/rest/tourns';
};
export type ListTournamentsRestErrors = {
    /**
     * No such resource.
     */
    404: Error;
};
export type ListTournamentsRestError = ListTournamentsRestErrors[keyof ListTournamentsRestErrors];
export type ListTournamentsRestResponses = {
    /**
     * List of tournaments
     */
    200: Array<Tournament>;
};
export type ListTournamentsRestResponse = ListTournamentsRestResponses[keyof ListTournamentsRestResponses];
export type GetTournamentRestData = {
    body?: never;
    path: {
        tournId: number;
    };
    query?: never;
    url: '/tabroom/rest/tourns/{tournId}';
};
export type GetTournamentRestErrors = {
    /**
     * No such resource.
     */
    404: Error;
};
export type GetTournamentRestError = GetTournamentRestErrors[keyof GetTournamentRestErrors];
export type GetTournamentRestResponses = {
    /**
     * Tournament information
     */
    200: Tournament;
};
export type GetTournamentRestResponse = GetTournamentRestResponses[keyof GetTournamentRestResponses];
export type GetTournamentInviteData = {
    body?: never;
    path: {
        tournId: number;
    };
    query?: never;
    url: '/tabroom/rest/tourns/{tournId}/invite';
};
export type GetTournamentInviteErrors = {
    /**
     * Not signed in, or the API key is missing or invalid.
     */
    401: Error;
    /**
     * No such resource.
     */
    404: Error;
};
export type GetTournamentInviteError = GetTournamentInviteErrors[keyof GetTournamentInviteErrors];
export type GetTournamentInviteResponses = {
    /**
     * Public facing page data for a given tournament
     */
    200: TournamentInvite;
};
export type GetTournamentInviteResponse = GetTournamentInviteResponses[keyof GetTournamentInviteResponses];
export type GetTournamentFilesData = {
    body?: never;
    path: {
        tournId: number;
    };
    query?: never;
    url: '/tabroom/rest/tourns/{tournId}/files';
};
export type GetTournamentFilesErrors = {
    /**
     * No such resource.
     */
    404: Error;
};
export type GetTournamentFilesError = GetTournamentFilesErrors[keyof GetTournamentFilesErrors];
export type GetTournamentFilesResponses = {
    /**
     * List of tournament files
     */
    200: Array<TournamentFile>;
};
export type GetTournamentFilesResponse = GetTournamentFilesResponses[keyof GetTournamentFilesResponses];
export type GetTournamentScheduleData = {
    body?: never;
    path: {
        tournId: number;
    };
    query?: never;
    url: '/tabroom/rest/tourns/{tournId}/schedule';
};
export type GetTournamentScheduleResponses = {
    /**
     * Tournament schedule
     */
    200: Array<ScheduleRound>;
};
export type GetTournamentScheduleResponse = GetTournamentScheduleResponses[keyof GetTournamentScheduleResponses];
export type GetPublishedRoundsData = {
    body?: never;
    path: {
        tournId: number;
    };
    query?: never;
    url: '/tabroom/rest/tourns/{tournId}/rounds';
};
export type GetPublishedRoundsErrors = {
    /**
     * No such resource.
     */
    404: Error;
};
export type GetPublishedRoundsError = GetPublishedRoundsErrors[keyof GetPublishedRoundsErrors];
export type GetPublishedRoundsResponses = {
    /**
     * List of published rounds
     */
    200: Array<PublishedRound>;
};
export type GetPublishedRoundsResponse = GetPublishedRoundsResponses[keyof GetPublishedRoundsResponses];
export type GetPublishedRoundData = {
    body?: never;
    path: {
        tournId: number;
        roundId: number;
    };
    query?: never;
    url: '/tabroom/rest/tourns/{tournId}/rounds/{roundId}';
};
export type GetPublishedRoundErrors = {
    /**
     * No such resource.
     */
    404: Error;
};
export type GetPublishedRoundError = GetPublishedRoundErrors[keyof GetPublishedRoundErrors];
export type GetPublishedRoundResponses = {
    /**
     * Round with public information
     */
    200: {
        [key: string]: unknown;
    };
};
export type GetPublishedRoundResponse = GetPublishedRoundResponses[keyof GetPublishedRoundResponses];
export type GetPublishedSchematicData = {
    body?: never;
    path: {
        tournId: number;
        roundId: number;
    };
    query?: never;
    url: '/tabroom/rest/tourns/{tournId}/rounds/{roundId}/schematic';
};
export type GetPublishedSchematicErrors = {
    /**
     * No such resource.
     */
    404: Error;
};
export type GetPublishedSchematicError = GetPublishedSchematicErrors[keyof GetPublishedSchematicErrors];
export type GetPublishedSchematicResponses = {
    /**
     * Round schematic data
     */
    200: {
        [key: string]: unknown;
    };
};
export type GetPublishedSchematicResponse = GetPublishedSchematicResponses[keyof GetPublishedSchematicResponses];
export type GetPublishedBracketsData = {
    body?: never;
    path: {
        tournId: number;
        roundId: number;
    };
    query?: never;
    url: '/tabroom/rest/tourns/{tournId}/rounds/{roundId}/brackets';
};
export type GetPublishedBracketsErrors = {
    /**
     * No such resource.
     */
    404: Error;
};
export type GetPublishedBracketsError = GetPublishedBracketsErrors[keyof GetPublishedBracketsErrors];
export type GetPublishedBracketsResponses = {
    /**
     * Entries with Win Loss data attached
     */
    200: unknown;
};
export type GetPublishedRoundResultsData = {
    body?: never;
    path: {
        tournId: number;
        roundId: number;
    };
    query?: never;
    url: '/tabroom/rest/tourns/{tournId}/rounds/{roundId}/results';
};
export type GetPublishedRoundResultsErrors = {
    /**
     * No such resource.
     */
    404: Error;
};
export type GetPublishedRoundResultsError = GetPublishedRoundResultsErrors[keyof GetPublishedRoundResultsErrors];
export type GetPublishedRoundResultsResponses = {
    /**
     * Entries with Win Loss data attached
     */
    200: unknown;
};
export type GetTournamentResultSetsData = {
    body?: never;
    path: {
        tournId: number;
    };
    query?: never;
    url: '/tabroom/rest/tourns/{tournId}/results';
};
export type GetTournamentResultSetsResponses = {
    /**
     * Result Sets connected to a given event, with published aggregated result data attached
     */
    200: {
        [key: string]: EventResultSets;
    };
};
export type GetTournamentResultSetsResponse = GetTournamentResultSetsResponses[keyof GetTournamentResultSetsResponses];
export type GetResultSetData = {
    body?: never;
    path: {
        tournId: number;
        resultSetId: number;
    };
    query?: {
        /**
         * Admin only option to invalidate cache
         */
        nocache?: boolean;
    };
    url: '/tabroom/rest/tourns/{tournId}/results/{resultSetId}';
};
export type GetResultSetResponses = {
    /**
     * Result Set with published aggregated result data attached
     */
    200: Array<ResultSet>;
};
export type GetResultSetResponse = GetResultSetResponses[keyof GetResultSetResponses];
export type GetTournamentEventsData = {
    body?: never;
    path: {
        tournId: number;
    };
    query?: never;
    url: '/tabroom/rest/tourns/{tournId}/events';
};
export type GetTournamentEventsErrors = {
    /**
     * No such resource.
     */
    404: Error;
};
export type GetTournamentEventsError = GetTournamentEventsErrors[keyof GetTournamentEventsErrors];
export type GetTournamentEventsResponses = {
    /**
     * List of tournament events
     */
    200: unknown;
};
export type GetEventFieldData = {
    body?: never;
    path: {
        tournId: number;
        /**
         * Abbreviation of the event (e.g., "CX", "PF", "LD")
         */
        eventAbbr: string;
    };
    query?: never;
    url: '/tabroom/rest/tourns/{tournId}/events/{eventAbbr}/field';
};
export type GetEventFieldErrors = {
    /**
     * No such resource.
     */
    404: Error;
};
export type GetEventFieldError = GetEventFieldErrors[keyof GetEventFieldErrors];
export type GetEventFieldResponses = {
    /**
     * List of entries
     */
    200: EventField;
};
export type GetEventFieldResponse = GetEventFieldResponses[keyof GetEventFieldResponses];
export type GetEventByAbbrData = {
    body?: never;
    path: {
        tournId: number;
        /**
         * Abbreviation of the event
         */
        eventAbbr: string;
    };
    query?: never;
    url: '/tabroom/rest/tourns/{tournId}/events/byAbbr/{eventAbbr}';
};
export type GetEventByAbbrResponses = {
    /**
     * Event and Round List
     */
    200: {
        [key: string]: unknown;
    };
};
export type GetEventByAbbrResponse = GetEventByAbbrResponses[keyof GetEventByAbbrResponses];
export type GetEntryRecordsData = {
    body?: never;
    path: {
        tournId: number;
        entryId: number;
    };
    query?: never;
    url: '/tabroom/rest/tourns/{tournId}/entries/{entryId}/records';
};
export type GetEntryRecordsErrors = {
    /**
     * No such resource.
     */
    404: Error;
};
export type GetEntryRecordsError = GetEntryRecordsErrors[keyof GetEntryRecordsErrors];
export type GetEntryRecordsResponses = {
    /**
     * Record of results of a given entry
     */
    200: unknown;
};
export type SearchParadigmsData = {
    body?: never;
    path?: never;
    query?: {
        /**
         * Search query for paradigms
         */
        search?: string;
        /**
         * Maximum number of paradigms to return
         */
        limit?: number;
        /**
         * Number of paradigms to skip before starting to return results
         */
        offset?: number;
    };
    url: '/tabroom/rest/paradigms';
};
export type SearchParadigmsErrors = {
    /**
     * Not signed in, or the API key is missing or invalid.
     */
    401: Error;
};
export type SearchParadigmsError = SearchParadigmsErrors[keyof SearchParadigmsErrors];
export type SearchParadigmsResponses = {
    /**
     * List of paradigms matching the search query
     */
    200: Array<ParadigmSearchResult>;
};
export type SearchParadigmsResponse = SearchParadigmsResponses[keyof SearchParadigmsResponses];
export type GetParadigmByPersonIdData = {
    body?: never;
    path: {
        /**
         * ID of the person to get paradigm details for
         */
        personId: number;
    };
    query?: never;
    url: '/tabroom/rest/paradigms/{personId}';
};
export type GetParadigmByPersonIdErrors = {
    /**
     * No such resource.
     */
    404: Error;
};
export type GetParadigmByPersonIdError = GetParadigmByPersonIdErrors[keyof GetParadigmByPersonIdErrors];
export type GetParadigmByPersonIdResponses = {
    /**
     * Paradigm details for the specified person ID
     */
    200: ParadigmDetails;
};
export type GetParadigmByPersonIdResponse = GetParadigmByPersonIdResponses[keyof GetParadigmByPersonIdResponses];
export type GetJudgingRecordData = {
    body?: never;
    path: {
        /**
         * ID of the person to get paradigm details for
         */
        personId: number;
    };
    query?: never;
    url: '/tabroom/rest/paradigms/{personId}/record';
};
export type GetJudgingRecordResponses = {
    /**
     * Judging record for the specified person ID
     */
    200: Array<JudgeRecord>;
};
export type GetJudgingRecordResponse = GetJudgingRecordResponses[keyof GetJudgingRecordResponses];
export type GetActiveCircuitsData = {
    body?: never;
    path?: never;
    query?: {
        /**
         * 2-character state code to filter circuits
         */
        state?: string;
        /**
         * 2-character country code to filter circuits
         */
        country?: string;
        /**
         * Maximum number of circuits to return
         */
        limit?: number;
        /**
         * Number of circuits to skip before starting to return results
         */
        offset?: number;
    };
    url: '/tabroom/rest/circuits/active';
};
export type GetActiveCircuitsResponses = {
    /**
     * Active circuits
     */
    200: ActiveCircuitsResponse;
};
export type GetActiveCircuitsResponse = GetActiveCircuitsResponses[keyof GetActiveCircuitsResponses];
export type GetCircuitData = {
    body?: never;
    path: {
        circuitId: number;
    };
    query?: never;
    url: '/tabroom/rest/circuits/{circuitId}';
};
export type GetCircuitErrors = {
    /**
     * No such resource.
     */
    404: Error;
};
export type GetCircuitError = GetCircuitErrors[keyof GetCircuitErrors];
export type GetCircuitResponses = {
    /**
     * Circuit details
     */
    200: Circuit;
};
export type GetCircuitResponse = GetCircuitResponses[keyof GetCircuitResponses];
export type SearchUnlinkedJudgesData = {
    body?: never;
    path?: never;
    query?: {
        /**
         * Maximum number of results to return
         */
        limit?: number;
        /**
         * Number of results to skip for pagination
         */
        offset?: number;
        /**
         * First name to search for
         */
        first?: string;
        /**
         * Last name to search for
         */
        last?: string;
    };
    url: '/tabroom/rest/judges/unlinked/search';
};
export type SearchUnlinkedJudgesResponses = {
    /**
     * A list of unlinked judges matching the search criteria
     */
    200: Array<UnlinkedJudge>;
};
export type SearchUnlinkedJudgesResponse = SearchUnlinkedJudgesResponses[keyof SearchUnlinkedJudgesResponses];
export type GetNsdaCategoriesData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/tabroom/pages/invite/nsdaCategories';
};
export type GetNsdaCategoriesResponses = {
    /**
     * List of NSDA event categories
     */
    200: Array<NsdaCategory>;
};
export type GetNsdaCategoriesResponse = GetNsdaCategoriesResponses[keyof GetNsdaCategoriesResponses];
export type GetUpcomingTournamentsData = {
    body?: never;
    path?: never;
    query?: {
        /**
         * Maximum number of tournaments to return
         */
        limit?: number;
        /**
         * Two letter state code to filter tournaments by
         */
        state?: string;
    };
    url: '/tabroom/pages/invite/upcoming';
};
export type GetUpcomingTournamentsResponses = {
    /**
     * List of public upcoming tournaments
     */
    200: Array<UpcomingTournament>;
};
export type GetUpcomingTournamentsResponse = GetUpcomingTournamentsResponses[keyof GetUpcomingTournamentsResponses];
export type GetTournamentIdByWebnameData = {
    body?: never;
    path: {
        /**
         * The tournament webname, or a tournament id
         */
        webname: string;
    };
    query?: never;
    url: '/tabroom/pages/invite/webname/{webname}';
};
export type GetTournamentIdByWebnameResponses = {
    /**
     * Tournament information
     */
    200: TournamentByWebname;
};
export type GetTournamentIdByWebnameResponse = GetTournamentIdByWebnameResponses[keyof GetTournamentIdByWebnameResponses];
export type GetThisWeekTournamentsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/tabroom/pages/invite/nextweek';
};
export type GetThisWeekTournamentsResponses = {
    /**
     * List of this week's tournaments, with some stats
     */
    200: Array<Tournament>;
};
export type GetThisWeekTournamentsResponse = GetThisWeekTournamentsResponses[keyof GetThisWeekTournamentsResponses];
export type GetSchematicData = {
    body?: never;
    path: {
        tournId: number;
        eventAbbr: string;
        roundName: number;
    };
    query?: never;
    url: '/tabroom/pages/invite/{tournId}/{eventAbbr}/{roundName}';
};
export type GetSchematicResponses = {
    /**
     * Round Information
     */
    200: unknown;
};
export type GetRoundPublicResultsData = {
    body?: never;
    path: {
        tournId: number;
        eventAbbr: string;
        roundName: number;
    };
    query?: never;
    url: '/tabroom/pages/invite/{tournId}/{eventAbbr}/{roundName}/results';
};
export type GetRoundPublicResultsResponses = {
    /**
     * Aggregated section data with results if they are public
     */
    200: RoundResults;
};
export type GetRoundPublicResultsResponse = GetRoundPublicResultsResponses[keyof GetRoundPublicResultsResponses];
export type GetTiebreaksData = {
    body?: never;
    path: {
        roundId: number;
    };
    query?: never;
    url: '/tabroom/pages/tiebreaks/{roundId}';
};
export type GetTiebreaksResponses = {
    /**
     * Round Information
     */
    200: unknown;
};
export type GetProtocolTiebreaksData = {
    body?: never;
    path: {
        roundId: number;
    };
    query?: never;
    url: '/tabroom/pages/protocol/round/{roundId}';
};
export type GetProtocolTiebreaksResponses = {
    /**
     * Round Information
     */
    200: unknown;
};
export type GetCategoriesData = {
    body?: never;
    path: {
        tournId: number;
    };
    query?: never;
    url: '/tabroom/tab/tourns/{tournId}/categories';
};
export type GetCategoriesResponses = {
    /**
     * List of categories
     */
    200: Array<Category>;
};
export type GetCategoriesResponse = GetCategoriesResponses[keyof GetCategoriesResponses];
export type CreateCategoryData = {
    body?: never;
    path: {
        tournId: number;
    };
    query?: never;
    url: '/tabroom/tab/tourns/{tournId}/categories';
};
export type CreateCategoryResponses = {
    /**
     * Created category
     */
    200: unknown;
};
export type DeleteCategoryData = {
    body?: never;
    path: {
        tournId: number;
        categoryId: number;
    };
    query?: never;
    url: '/tabroom/tab/tourns/{tournId}/categories/{categoryId}';
};
export type DeleteCategoryResponses = {
    /**
     * Category deleted
     */
    204: void;
};
export type DeleteCategoryResponse = DeleteCategoryResponses[keyof DeleteCategoryResponses];
export type GetCategoryData = {
    body?: never;
    path: {
        tournId: number;
        categoryId: number;
    };
    query?: never;
    url: '/tabroom/tab/tourns/{tournId}/categories/{categoryId}';
};
export type GetCategoryErrors = {
    /**
     * No such resource.
     */
    404: Error;
};
export type GetCategoryError = GetCategoryErrors[keyof GetCategoryErrors];
export type GetCategoryResponses = {
    /**
     * Category details
     */
    200: Category;
};
export type GetCategoryResponse = GetCategoryResponses[keyof GetCategoryResponses];
export type UpdateCategoryData = {
    body?: never;
    path: {
        tournId: number;
        categoryId: number;
    };
    query?: never;
    url: '/tabroom/tab/tourns/{tournId}/categories/{categoryId}';
};
export type UpdateCategoryResponses = {
    /**
     * Updated category
     */
    200: unknown;
};
export type GetSchoolsData = {
    body?: never;
    path: {
        tournId: number;
    };
    query?: never;
    url: '/tabroom/tab/tourns/{tournId}/schools';
};
export type GetSchoolsErrors = {
    /**
     * No such resource.
     */
    404: Error;
};
export type GetSchoolsError = GetSchoolsErrors[keyof GetSchoolsErrors];
export type GetSchoolsResponses = {
    /**
     * Schools retrieved successfully
     */
    200: Array<School>;
};
export type GetSchoolsResponse = GetSchoolsResponses[keyof GetSchoolsResponses];
export type CreateSchoolData = {
    body: CreateSchoolRequest;
    path: {
        tournId: number;
    };
    query?: never;
    url: '/tabroom/tab/tourns/{tournId}/schools';
};
export type CreateSchoolResponses = {
    /**
     * School created successfully
     */
    201: {
        /**
         * ID of the created school
         */
        id?: number;
    };
};
export type CreateSchoolResponse = CreateSchoolResponses[keyof CreateSchoolResponses];
export type DeleteSchoolData = {
    body?: never;
    path: {
        tournId: number;
        schoolId: number;
    };
    query?: never;
    url: '/tabroom/tab/tourns/{tournId}/schools/{schoolId}';
};
export type DeleteSchoolErrors = {
    /**
     * No such resource.
     */
    404: Error;
};
export type DeleteSchoolError = DeleteSchoolErrors[keyof DeleteSchoolErrors];
export type DeleteSchoolResponses = {
    /**
     * School deleted successfully
     */
    204: void;
};
export type DeleteSchoolResponse = DeleteSchoolResponses[keyof DeleteSchoolResponses];
export type GetSchoolData = {
    body?: never;
    path: {
        tournId: number;
        schoolId: number;
    };
    query?: never;
    url: '/tabroom/tab/tourns/{tournId}/schools/{schoolId}';
};
export type GetSchoolErrors = {
    /**
     * No such resource.
     */
    404: Error;
};
export type GetSchoolError = GetSchoolErrors[keyof GetSchoolErrors];
export type GetSchoolResponses = {
    /**
     * School retrieved successfully
     */
    200: School;
};
export type GetSchoolResponse = GetSchoolResponses[keyof GetSchoolResponses];
export type UpdateSchoolData = {
    body: UpdateSchoolRequest;
    path: {
        tournId: number;
        schoolId: number;
    };
    query?: never;
    url: '/tabroom/tab/tourns/{tournId}/schools/{schoolId}';
};
export type UpdateSchoolErrors = {
    /**
     * No such resource.
     */
    404: Error;
};
export type UpdateSchoolError = UpdateSchoolErrors[keyof UpdateSchoolErrors];
export type UpdateSchoolResponses = {
    /**
     * School updated successfully
     */
    200: unknown;
};
export type GetSitesData = {
    body?: never;
    path: {
        tournId: number;
    };
    query?: never;
    url: '/tabroom/tab/tourns/{tournId}/sites';
};
export type GetSitesResponses = {
    /**
     * A list of sites for the tournament
     */
    200: Array<Site>;
};
export type GetSitesResponse = GetSitesResponses[keyof GetSitesResponses];
export type CreateSiteData = {
    body?: never;
    path: {
        tournId: number;
    };
    query?: never;
    url: '/tabroom/tab/tourns/{tournId}/sites';
};
export type CreateSiteResponses = {
    /**
     * Site created
     */
    201: unknown;
};
export type DeleteSiteData = {
    body?: never;
    path: {
        tournId: number;
        siteId: number;
    };
    query?: never;
    url: '/tabroom/tab/tourns/{tournId}/sites/{siteId}';
};
export type DeleteSiteResponses = {
    /**
     * Site deleted
     */
    204: void;
};
export type DeleteSiteResponse = DeleteSiteResponses[keyof DeleteSiteResponses];
export type GetSiteData = {
    body?: never;
    path: {
        tournId: number;
        siteId: number;
    };
    query?: never;
    url: '/tabroom/tab/tourns/{tournId}/sites/{siteId}';
};
export type GetSiteResponses = {
    /**
     * A site object
     */
    200: Site;
};
export type GetSiteResponse = GetSiteResponses[keyof GetSiteResponses];
export type UpdateSiteData = {
    body?: never;
    path: {
        tournId: number;
        siteId: number;
    };
    query?: never;
    url: '/tabroom/tab/tourns/{tournId}/sites/{siteId}';
};
export type UpdateSiteResponses = {
    /**
     * Site updated
     */
    200: unknown;
};
export type GetRoomsData = {
    body?: never;
    path: {
        tournId: number;
        siteId: number;
    };
    query?: never;
    url: '/tabroom/tab/tourns/{tournId}/sites/{siteId}/rooms';
};
export type GetRoomsResponses = {
    /**
     * List of rooms
     */
    200: unknown;
};
export type CreateRoomData = {
    body?: never;
    path: {
        tournId: number;
        siteId: number;
    };
    query?: never;
    url: '/tabroom/tab/tourns/{tournId}/sites/{siteId}/rooms';
};
export type CreateRoomResponses = {
    /**
     * Room created
     */
    201: unknown;
};
export type DeleteRoomData = {
    body?: never;
    path: {
        tournId: number;
        siteId: number;
        roomId: number;
    };
    query?: never;
    url: '/tabroom/tab/tourns/{tournId}/sites/{siteId}/rooms/{roomId}';
};
export type DeleteRoomResponses = {
    /**
     * Room deleted
     */
    204: void;
};
export type DeleteRoomResponse = DeleteRoomResponses[keyof DeleteRoomResponses];
export type GetRoomData = {
    body?: never;
    path: {
        tournId: number;
        siteId: number;
        roomId: number;
    };
    query?: never;
    url: '/tabroom/tab/tourns/{tournId}/sites/{siteId}/rooms/{roomId}';
};
export type GetRoomResponses = {
    /**
     * Room details
     */
    200: unknown;
};
export type UpdateRoomData = {
    body?: never;
    path: {
        tournId: number;
        siteId: number;
        roomId: number;
    };
    query?: never;
    url: '/tabroom/tab/tourns/{tournId}/sites/{siteId}/rooms/{roomId}';
};
export type UpdateRoomResponses = {
    /**
     * Room updated
     */
    200: unknown;
};
export type GetTimeslotsData = {
    body?: never;
    path: {
        tournId: number;
    };
    query?: never;
    url: '/tabroom/tab/tourns/{tournId}/timeslots';
};
export type GetTimeslotsResponses = {
    /**
     * An array of timeslot objects
     */
    200: Array<Timeslot>;
};
export type GetTimeslotsResponse = GetTimeslotsResponses[keyof GetTimeslotsResponses];
export type CreateTimeslotData = {
    body: TimeslotRequest;
    path: {
        tournId: number;
    };
    query?: never;
    url: '/tabroom/tab/tourns/{tournId}/timeslots';
};
export type CreateTimeslotResponses = {
    /**
     * Timeslot created successfully
     */
    201: unknown;
};
export type DeleteTimeslotData = {
    body?: never;
    path: {
        tournId: number;
        timeslotId: number;
    };
    query?: never;
    url: '/tabroom/tab/tourns/{tournId}/timeslots/{timeslotId}';
};
export type DeleteTimeslotResponses = {
    /**
     * Timeslot deleted successfully
     */
    204: void;
};
export type DeleteTimeslotResponse = DeleteTimeslotResponses[keyof DeleteTimeslotResponses];
export type GetTimeslotData = {
    body?: never;
    path: {
        tournId: number;
        timeslotId: number;
    };
    query?: never;
    url: '/tabroom/tab/tourns/{tournId}/timeslots/{timeslotId}';
};
export type GetTimeslotResponses = {
    /**
     * A timeslot object
     */
    200: Timeslot;
};
export type GetTimeslotResponse = GetTimeslotResponses[keyof GetTimeslotResponses];
export type UpdateTimeslotData = {
    body: TimeslotRequest;
    path: {
        tournId: number;
        timeslotId: number;
    };
    query?: never;
    url: '/tabroom/tab/tourns/{tournId}/timeslots/{timeslotId}';
};
export type UpdateTimeslotResponses = {
    /**
     * Timeslot updated successfully
     */
    200: unknown;
};
export type ListOwnedTournamentsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/tabroom/host/tourns';
};
export type ListOwnedTournamentsErrors = {
    /**
     * Not signed in, or the API key is missing or invalid.
     */
    401: Error;
};
export type ListOwnedTournamentsError = ListOwnedTournamentsErrors[keyof ListOwnedTournamentsErrors];
export type ListOwnedTournamentsResponses = {
    /**
     * List of owned tournaments
     */
    200: {
        tournaments?: Array<OwnedTournament>;
    };
};
export type ListOwnedTournamentsResponse = ListOwnedTournamentsResponses[keyof ListOwnedTournamentsResponses];
export type CreateTournamentData = {
    body: CreateTournamentRequest;
    path?: never;
    query?: never;
    url: '/tabroom/host/tourns';
};
export type CreateTournamentErrors = {
    /**
     * The request was malformed or missing a required field.
     */
    400: Error;
    /**
     * Not signed in, or the API key is missing or invalid.
     */
    401: Error;
};
export type CreateTournamentError = CreateTournamentErrors[keyof CreateTournamentErrors];
export type CreateTournamentResponses = {
    /**
     * Tournament created
     */
    201: {
        tournament?: Tournament;
    };
};
export type CreateTournamentResponse = CreateTournamentResponses[keyof CreateTournamentResponses];
export type GetTournamentAdminViewData = {
    body?: never;
    path: {
        tournId: number;
    };
    query?: never;
    url: '/tabroom/host/tourns/{tournId}/admin';
};
export type GetTournamentAdminViewErrors = {
    /**
     * Not signed in, or the API key is missing or invalid.
     */
    401: Error;
    /**
     * Signed in, but not allowed to do this.
     */
    403: Error;
    /**
     * No such resource.
     */
    404: Error;
};
export type GetTournamentAdminViewError = GetTournamentAdminViewErrors[keyof GetTournamentAdminViewErrors];
export type GetTournamentAdminViewResponses = {
    /**
     * Tournament admin view
     */
    200: unknown;
};
export type LoadDemoTournamentData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/tabroom/host/demo';
};
export type LoadDemoTournamentResponses = {
    /**
     * Demo tournament loaded
     */
    200: {
        tournId?: number;
        username?: string;
        seeded?: boolean;
    };
};
export type LoadDemoTournamentResponse = LoadDemoTournamentResponses[keyof LoadDemoTournamentResponses];
export type ApplyDemoEditData = {
    body: DemoEdit;
    path?: never;
    query?: never;
    url: '/tabroom/host/demo/edit';
};
export type ApplyDemoEditErrors = {
    /**
     * The request was malformed or missing a required field.
     */
    400: Error;
    /**
     * No such resource.
     */
    404: Error;
};
export type ApplyDemoEditError = ApplyDemoEditErrors[keyof ApplyDemoEditErrors];
export type ApplyDemoEditResponses = {
    /**
     * Edit applied
     */
    200: {
        ok?: boolean;
    };
};
export type ApplyDemoEditResponse = ApplyDemoEditResponses[keyof ApplyDemoEditResponses];
export type ResetDemoTournamentData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/tabroom/host/demo/reset';
};
export type ResetDemoTournamentResponses = {
    /**
     * Demo tournament reset
     */
    200: {
        tournId?: number;
        seeded?: boolean;
    };
};
export type ResetDemoTournamentResponse = ResetDemoTournamentResponses[keyof ResetDemoTournamentResponses];
export type GetDemoSectionsData = {
    body?: never;
    path: {
        roundId: number;
    };
    query?: never;
    url: '/tabroom/host/demo/rounds/{roundId}/sections';
};
export type GetDemoSectionsErrors = {
    /**
     * No such resource.
     */
    404: Error;
};
export type GetDemoSectionsError = GetDemoSectionsErrors[keyof GetDemoSectionsErrors];
export type GetDemoSectionsResponses = {
    /**
     * Sections for the round
     */
    200: {
        sections?: Array<unknown>;
    };
};
export type GetDemoSectionsResponse = GetDemoSectionsResponses[keyof GetDemoSectionsResponses];
//# sourceMappingURL=types.gen.d.ts.map