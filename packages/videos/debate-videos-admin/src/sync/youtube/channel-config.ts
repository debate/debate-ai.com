/**
 * Configuration for YouTube channels to sync.
 *
 * `channels` is also seeded into the `youtube_channels` SQL table — the list
 * the weekly resync actually scans — by
 * `packages/videos/debate-videos-admin/migrations/0001_youtube_channels.sql`. Add a
 * channel to both; `apps/debate-ai.com/lib/youtube/__tests__/youtube-channels-seed.test.ts`
 * fails when they drift.
 */

export const publishedAfter = "2023-05-01";

export const channelsToUpdate = []

export const channels = [
  "jettsmith7", 
  "artemisway-g2x",
  "ajapdebate",
  "KansasDebate-wd4vf",
  "spencerandersonmcelligott",
  "Adi_Arora_PF",
  "barkleyforumvideos3220",
  "DebateArchive2",
  "Debatedrills",
  "championbriefs1508",
  "su.debate",
  "ResolvedDebate",
  "PolicyDebateCentral",
  "pfvideos9234",
  "ddidebate4071",
  "DebateStreamDB8",
  "LynbrookDebate",
  "thatdebatekid5313",
  "NSD_DebateCamp",
  "lasadebate",
  "CEDADebate",
  "KentuckyDebate",
  "sailorferrets",
  "wakedebate8636",
  "exodusfiles3478",
  "SolvencyAdvocate",
  "northbrowardmr4523",
  "TexasDebate",
  "jacob_wilkus",
  "arvindshankar2481",
  "NDT-jl6oi",
  "atrujillo9",
  "UNTDebate",
  "vintagedebatevids",
  "georgetowndebateseminar1234",
  "BillBatterman",
  "msudebate6544",
  "ProfessorGraham",
  "michigandebate7440",
  // Channels uploading the rounds in video_metadata*.json, by @handle
  // (resolved from each video via YouTube oEmbed, not the `ab_channel` URL
  // param, which is a display name and often not the handle).
  "ArrmanKapoor",
  "BreakDebate",
  "DebateMatters",
  "ElmerYangDebateVideos",
  "IndianaSpeechandDebate",
  "IvyLivestream1",
  "IvyLivestream2",
  "IvyLivestream3",
  "IvyLivestream4",
  "IvyLivestream6",
  "NIHDVideoChannel",
  "OHSPEECHDEBATE",
  "PeterTulloch",
  "VictoryBriefs",
  "VikrantDebate",
  "aaronlangerman4525",
  "aayush-appan-1",
  "ansonfung182",
  "arjunnayagadurai1808",
  "beyondresolved9910",
  "classicdebatecamp9738",
  "danielgarepisholland",
  "davidherrera8285",
  "flexdebate8737",
  "fluxnfiction5559",
  "goldenstate6086",
  "greenhilldebate9898",
  "hannahowenspierre",
  "hopezerafa1111",
  "ibrahimarain6382",
  "idpdebates",
  "ishaanbanerjee13",
  "itachi_cloud9255",
  "jmdebatevideos",
  "ldben4258",
  "legacydebatevideos6944",
  "lynbrookld",
  "nsdaspeechanddebate",
  "outreachdebate",
  "peanutbuttercrackers9106",
  "ryanpanjwani2557",
  "sreyaashdas4869",
  "strakejesuitdebate2958",
  "vishvakbandi9909",
  "ziondixon7141",
  // Parliamentary debate (the Parli shelf, /videos/parli). Also added to the
  // `youtube_channels` table at the start of every resync by
  // `PARLI_CHANNELS` below, since the table has no migrations any more.
  "NPDADebate",
  // Mock Trial Masterclass (practice lectures on /lectures/mock_trial). Also
  // added to `youtube_channels` at the start of every resync by
  // `MOCK_TRIAL_CHANNELS` below. Channel id: UCK0SDouUHlod9CIk43RfUhQ.
  // Competitive AMTA courtroom rounds are style 10 on /videos/mock_trial only.
  "mocktrialmasterclass",
];

/**
 * Parliamentary debate channels (NPDA, NPTE, APDA, high-school parli) the
 * resync makes sure are subscribed, so the Parli shelf fills on its own. Each
 * is inserted into `youtube_channels` only when no row by that name exists:
 * pausing one in the admin channels tab sticks (deleting it would bring it
 * back on the next scan, so pause instead).
 */
export const PARLI_CHANNELS: readonly string[] = ["NPDADebate"];

/**
 * Resolved YouTube channel id for Mock Trial Masterclass
 * (`@mocktrialmasterclass`).
 */
export const MOCK_TRIAL_CHANNEL_ID = "UCK0SDouUHlod9CIk43RfUhQ";

/**
 * Mock Trial channels the resync keeps subscribed so Mock Trial *practice*
 * lectures fill on their own. Same insert-if-missing rule as
 * {@link PARLI_CHANNELS}.
 */
export const MOCK_TRIAL_CHANNELS: readonly string[] = ["mocktrialmasterclass"];

/**
 * Curated YouTube playlists of mock-trial *practice lectures* (coaching,
 * step-by-step, rules of evidence). Imported as lectures on every resync with
 * no `publishedAfter` cutoff. The Competitive Mock Trial Resource Videos id
 * includes the underscore after `Cdg-`; a truncated id without it 404s on
 * YouTube ("Not retrieved").
 */
export const MOCK_TRIAL_LECTURE_PLAYLISTS: readonly { id: string; name: string }[] = [
  { id: "PLExy1V9S_1DxTGUh6HLpMIouVCC1HjQGS", name: "Mock Trial Step-by-Step" },
  { id: "PLExy1V9S_1Dxo7By5Cdg-_bO12mgIBE4u", name: "Competitive Mock Trial Resource Videos" },
  { id: "PLlQEwg2VfD5EsxWf2W46JBu2i4cdrihbv", name: "Judicial Mock Trial" },
  { id: "PLt_EISQ9ONd8JdjMs1RlgUYXdR6NbfvMh", name: "Rules of Evidence" },
];

/**
 * Curated YouTube playlists of competitive mock-trial *rounds* (AMTA tournament
 * courtroom footage). Videos that look like rounds are filed as style 10;
 * ceremonies in the same playlist stay lectures.
 */
export const MOCK_TRIAL_ROUND_PLAYLISTS: readonly { id: string; name: string }[] = [
  { id: "PL5jguead0wPwgMK8iqLCcKlL0uHG8NMYU", name: "One Last Time Tournament 2020 (AMTA)" },
];

/**
 * Every curated Mock Trial playlist the resync walks (lectures + rounds).
 */
export const MOCK_TRIAL_PLAYLISTS: readonly { id: string; name: string }[] = [
  ...MOCK_TRIAL_LECTURE_PLAYLISTS,
  ...MOCK_TRIAL_ROUND_PLAYLISTS,
];

export const ROUNDS_FILES: Record<number, string> = {
  1: "rounds-policy.json",
  2: "rounds-pf.json",
  3: "rounds-ld.json",
  4: "rounds-college.json",
};
