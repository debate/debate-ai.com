import { describe, expect, it } from "vite-plus/test";
import {
  ARGUMENT_LIBRARY_LIVE_UPDATE_STORAGE_KEYS,
  BRAINSTORM_BOARD_LIVE_UPDATE_STORAGE_KEYS,
  CARD_SCORING_LIVE_UPDATE_STORAGE_KEYS,
  COACHING_PROGRAM_ROSTER_ANALYTICS_LIVE_UPDATE_STORAGE_KEYS,
  CONTRIBUTION_LEADERBOARD_LIVE_UPDATE_STORAGE_KEYS,
  CONTRIBUTIONS_FEED_LIVE_UPDATE_STORAGE_KEYS,
  CONTRIBUTOR_AWARDS_LIVE_UPDATE_STORAGE_KEYS,
  DAILY_BEST_CARD_LIVE_UPDATE_STORAGE_KEYS,
  DAILY_QUESTS_LIVE_UPDATE_STORAGE_KEYS,
  EVIDENCE_LIBRARY_LIVE_UPDATE_STORAGE_KEYS,
  GROUP_CHALLENGES_LIVE_UPDATE_STORAGE_KEYS,
  NEWS_STREAM_LIVE_UPDATE_STORAGE_KEYS,
  PROGRESS_UNLOCKS_LIVE_UPDATE_STORAGE_KEYS,
  QUEST_STREAKS_LIVE_UPDATE_STORAGE_KEYS,
  RESEARCH_PROGRESS_LIVE_UPDATE_STORAGE_KEYS,
  REVISION_INCENTIVES_LIVE_UPDATE_STORAGE_KEYS,
  TASK_INBOX_LIVE_UPDATE_STORAGE_KEYS,
  TOPIC_COVERAGE_DASHBOARD_LIVE_UPDATE_STORAGE_KEYS,
  isArgumentLibraryLiveUpdateStorageEvent,
  isBrainstormBoardLiveUpdateStorageEvent,
  isCardScoringLiveUpdateStorageEvent,
  isCoachingProgramRosterAnalyticsLiveUpdateStorageEvent,
  isContributionLeaderboardLiveUpdateStorageEvent,
  isContributionsFeedLiveUpdateStorageEvent,
  isContributorAwardsLiveUpdateStorageEvent,
  isDailyBestCardLiveUpdateStorageEvent,
  isDailyQuestsLiveUpdateStorageEvent,
  isEvidenceLibraryLiveUpdateStorageEvent,
  isGroupChallengesLiveUpdateStorageEvent,
  isNewsStreamLiveUpdateStorageEvent,
  isProgressUnlocksLiveUpdateStorageEvent,
  isQuestStreaksLiveUpdateStorageEvent,
  isResearchProgressLiveUpdateStorageEvent,
  isRevisionIncentivesLiveUpdateStorageEvent,
  isTaskInboxLiveUpdateStorageEvent,
  isTopicCoverageDashboardLiveUpdateStorageEvent,
  isTopicSprintLiveUpdateStorageEvent,
  TOPIC_SPRINT_LIVE_UPDATE_STORAGE_KEYS,
  PREP_ROOM_LIVE_UPDATE_STORAGE_KEYS,
  REVIEW_QUEUE_LIVE_UPDATE_STORAGE_KEYS,
  SPRINT_NOTES_LIVE_UPDATE_STORAGE_KEYS,
  isPrepRoomLiveUpdateStorageEvent,
  isReviewQueueLiveUpdateStorageEvent,
  isSprintNotesLiveUpdateStorageEvent,
} from "../src/state/live-update";

describe("isDailyBestCardLiveUpdateStorageEvent", () => {
  it("is true for every store key the panel reads", () => {
    for (const key of DAILY_BEST_CARD_LIVE_UPDATE_STORAGE_KEYS) {
      expect(isDailyBestCardLiveUpdateStorageEvent({ key })).toBe(true);
    }
  });

  it("is true for a null key (localStorage.clear())", () => {
    expect(isDailyBestCardLiveUpdateStorageEvent({ key: null })).toBe(true);
  });

  it("is false for an unrelated store's key", () => {
    expect(isDailyBestCardLiveUpdateStorageEvent({ key: "practiceRounds" })).toBe(false);
    expect(isDailyBestCardLiveUpdateStorageEvent({ key: "flowAnnotations" })).toBe(false);
  });

  it("is false for a key that merely contains a tracked store name as a substring", () => {
    expect(isDailyBestCardLiveUpdateStorageEvent({ key: "contributionsBackup" })).toBe(false);
    expect(isDailyBestCardLiveUpdateStorageEvent({ key: "old_dailyBestCardAnnouncements" })).toBe(false);
  });
});

describe("isContributionLeaderboardLiveUpdateStorageEvent", () => {
  it("is true for every store key the panel reads", () => {
    for (const key of CONTRIBUTION_LEADERBOARD_LIVE_UPDATE_STORAGE_KEYS) {
      expect(isContributionLeaderboardLiveUpdateStorageEvent({ key })).toBe(true);
    }
  });

  it("is true for a null key (localStorage.clear())", () => {
    expect(isContributionLeaderboardLiveUpdateStorageEvent({ key: null })).toBe(true);
  });

  it("is false for an unrelated store's key", () => {
    expect(isContributionLeaderboardLiveUpdateStorageEvent({ key: "practiceRounds" })).toBe(false);
    expect(isContributionLeaderboardLiveUpdateStorageEvent({ key: "flowAnnotations" })).toBe(false);
  });

  it("is false for a key that merely contains a tracked store name as a substring", () => {
    expect(isContributionLeaderboardLiveUpdateStorageEvent({ key: "contributionsBackup" })).toBe(false);
    expect(isContributionLeaderboardLiveUpdateStorageEvent({ key: "old_dailyMissionResults" })).toBe(false);
  });
});

describe("isTaskInboxLiveUpdateStorageEvent", () => {
  it("is true for every store key the panel reads", () => {
    for (const key of TASK_INBOX_LIVE_UPDATE_STORAGE_KEYS) {
      expect(isTaskInboxLiveUpdateStorageEvent({ key })).toBe(true);
    }
  });

  it("is true for a null key (localStorage.clear())", () => {
    expect(isTaskInboxLiveUpdateStorageEvent({ key: null })).toBe(true);
  });

  it("is false for an unrelated store's key", () => {
    expect(isTaskInboxLiveUpdateStorageEvent({ key: "practiceRounds" })).toBe(false);
    expect(isTaskInboxLiveUpdateStorageEvent({ key: "contributions" })).toBe(false);
  });

  it("is false for a key that merely contains a tracked store name as a substring", () => {
    expect(isTaskInboxLiveUpdateStorageEvent({ key: "routedTaskQueuesBackup" })).toBe(false);
    expect(isTaskInboxLiveUpdateStorageEvent({ key: "old_trackedArguments" })).toBe(false);
  });
});

describe("isProgressUnlocksLiveUpdateStorageEvent", () => {
  it("is true for every store key the panel reads", () => {
    for (const key of PROGRESS_UNLOCKS_LIVE_UPDATE_STORAGE_KEYS) {
      expect(isProgressUnlocksLiveUpdateStorageEvent({ key })).toBe(true);
    }
  });

  it("is true for a null key (localStorage.clear())", () => {
    expect(isProgressUnlocksLiveUpdateStorageEvent({ key: null })).toBe(true);
  });

  it("is false for an unrelated store's key", () => {
    expect(isProgressUnlocksLiveUpdateStorageEvent({ key: "practiceRounds" })).toBe(false);
    expect(isProgressUnlocksLiveUpdateStorageEvent({ key: "routedTaskQueues" })).toBe(false);
  });

  it("is false for a key that merely contains a tracked store name as a substring", () => {
    expect(isProgressUnlocksLiveUpdateStorageEvent({ key: "contributionsBackup" })).toBe(false);
    expect(isProgressUnlocksLiveUpdateStorageEvent({ key: "old_dailyMissionResults" })).toBe(false);
  });
});

describe("isResearchProgressLiveUpdateStorageEvent", () => {
  it("is true for every store key the panel reads", () => {
    for (const key of RESEARCH_PROGRESS_LIVE_UPDATE_STORAGE_KEYS) {
      expect(isResearchProgressLiveUpdateStorageEvent({ key })).toBe(true);
    }
  });

  it("is true for a null key (localStorage.clear())", () => {
    expect(isResearchProgressLiveUpdateStorageEvent({ key: null })).toBe(true);
  });

  it("is false for an unrelated store's key", () => {
    expect(isResearchProgressLiveUpdateStorageEvent({ key: "practiceRounds" })).toBe(false);
    expect(isResearchProgressLiveUpdateStorageEvent({ key: "dailyMissionResults" })).toBe(false);
  });

  it("is false for a key that merely contains a tracked store name as a substring", () => {
    expect(isResearchProgressLiveUpdateStorageEvent({ key: "contributionsBackup" })).toBe(false);
    expect(isResearchProgressLiveUpdateStorageEvent({ key: "old_routedTaskQueues" })).toBe(false);
  });
});

describe("isQuestStreaksLiveUpdateStorageEvent", () => {
  it("is true for every store key the panel reads", () => {
    for (const key of QUEST_STREAKS_LIVE_UPDATE_STORAGE_KEYS) {
      expect(isQuestStreaksLiveUpdateStorageEvent({ key })).toBe(true);
    }
  });

  it("is true for a null key (localStorage.clear())", () => {
    expect(isQuestStreaksLiveUpdateStorageEvent({ key: null })).toBe(true);
  });

  it("is false for an unrelated store's key", () => {
    expect(isQuestStreaksLiveUpdateStorageEvent({ key: "practiceRounds" })).toBe(false);
    expect(isQuestStreaksLiveUpdateStorageEvent({ key: "contributions" })).toBe(false);
  });

  it("is false for a key that merely contains a tracked store name as a substring", () => {
    expect(isQuestStreaksLiveUpdateStorageEvent({ key: "dailyMissionResultsBackup" })).toBe(false);
    expect(isQuestStreaksLiveUpdateStorageEvent({ key: "old_dailyMissionResults" })).toBe(false);
    expect(isQuestStreaksLiveUpdateStorageEvent({ key: "streakFreezesBackup" })).toBe(false);
    expect(isQuestStreaksLiveUpdateStorageEvent({ key: "streakLapseRemindersBackup" })).toBe(false);
  });

  it("is true for the streakFreezes key (the streak-freeze/grace-day mechanic)", () => {
    expect(isQuestStreaksLiveUpdateStorageEvent({ key: "streakFreezes" })).toBe(true);
  });

  it("is true for the streakLapseReminders key (the opt-in streak-lapse reminder)", () => {
    expect(isQuestStreaksLiveUpdateStorageEvent({ key: "streakLapseReminders" })).toBe(true);
  });
});

describe("isNewsStreamLiveUpdateStorageEvent", () => {
  it("is true for every store key the panel reads", () => {
    for (const key of NEWS_STREAM_LIVE_UPDATE_STORAGE_KEYS) {
      expect(isNewsStreamLiveUpdateStorageEvent({ key })).toBe(true);
    }
  });

  it("is true for a null key (localStorage.clear())", () => {
    expect(isNewsStreamLiveUpdateStorageEvent({ key: null })).toBe(true);
  });

  it("is false for an unrelated store's key", () => {
    expect(isNewsStreamLiveUpdateStorageEvent({ key: "practiceRounds" })).toBe(false);
    expect(isNewsStreamLiveUpdateStorageEvent({ key: "routedTaskQueues" })).toBe(false);
  });

  it("is false for a key that merely contains a tracked store name as a substring", () => {
    expect(isNewsStreamLiveUpdateStorageEvent({ key: "newsStreamViewerStateBackup" })).toBe(false);
    expect(isNewsStreamLiveUpdateStorageEvent({ key: "old_dailyBestCardAnnouncements" })).toBe(false);
  });
});

describe("isContributorAwardsLiveUpdateStorageEvent", () => {
  it("is true for every store key the panel reads", () => {
    for (const key of CONTRIBUTOR_AWARDS_LIVE_UPDATE_STORAGE_KEYS) {
      expect(isContributorAwardsLiveUpdateStorageEvent({ key })).toBe(true);
    }
  });

  it("is true for a null key (localStorage.clear())", () => {
    expect(isContributorAwardsLiveUpdateStorageEvent({ key: null })).toBe(true);
  });

  it("is false for an unrelated store's key", () => {
    expect(isContributorAwardsLiveUpdateStorageEvent({ key: "practiceRounds" })).toBe(false);
    expect(isContributorAwardsLiveUpdateStorageEvent({ key: "dailyBestCardAnnouncements" })).toBe(false);
  });

  it("is false for a key that merely contains a tracked store name as a substring", () => {
    expect(isContributorAwardsLiveUpdateStorageEvent({ key: "contributionsBackup" })).toBe(false);
    expect(isContributorAwardsLiveUpdateStorageEvent({ key: "old_contributorAwardAnnouncements" })).toBe(false);
  });
});

describe("isDailyQuestsLiveUpdateStorageEvent", () => {
  it("is true for every store key the panel reads", () => {
    for (const key of DAILY_QUESTS_LIVE_UPDATE_STORAGE_KEYS) {
      expect(isDailyQuestsLiveUpdateStorageEvent({ key })).toBe(true);
    }
  });

  it("is true for a null key (localStorage.clear())", () => {
    expect(isDailyQuestsLiveUpdateStorageEvent({ key: null })).toBe(true);
  });

  it("is false for an unrelated store's key", () => {
    expect(isDailyQuestsLiveUpdateStorageEvent({ key: "practiceRounds" })).toBe(false);
    expect(isDailyQuestsLiveUpdateStorageEvent({ key: "routedTaskQueues" })).toBe(false);
  });

  it("is false for a key that merely contains a tracked store name as a substring", () => {
    expect(isDailyQuestsLiveUpdateStorageEvent({ key: "dailyQuestTemplatesBackup" })).toBe(false);
    expect(isDailyQuestsLiveUpdateStorageEvent({ key: "old_dailyMissionResults" })).toBe(false);
  });
});

describe("isRevisionIncentivesLiveUpdateStorageEvent", () => {
  it("is true for every store key the panel reads", () => {
    for (const key of REVISION_INCENTIVES_LIVE_UPDATE_STORAGE_KEYS) {
      expect(isRevisionIncentivesLiveUpdateStorageEvent({ key })).toBe(true);
    }
  });

  it("is true for a null key (localStorage.clear())", () => {
    expect(isRevisionIncentivesLiveUpdateStorageEvent({ key: null })).toBe(true);
  });

  it("is false for an unrelated store's key", () => {
    expect(isRevisionIncentivesLiveUpdateStorageEvent({ key: "practiceRounds" })).toBe(false);
    expect(isRevisionIncentivesLiveUpdateStorageEvent({ key: "contributions" })).toBe(false);
  });

  it("is false for a key that merely contains a tracked store name as a substring", () => {
    expect(isRevisionIncentivesLiveUpdateStorageEvent({ key: "revisionHistoryBackup" })).toBe(false);
    expect(isRevisionIncentivesLiveUpdateStorageEvent({ key: "old_revisionHistory" })).toBe(false);
    expect(isRevisionIncentivesLiveUpdateStorageEvent({ key: "evidenceLibraryEntriesBackup" })).toBe(false);
  });

  it("is true for the evidenceLibraryEntries key the stale-evidence digest reads", () => {
    expect(isRevisionIncentivesLiveUpdateStorageEvent({ key: "evidenceLibraryEntries" })).toBe(true);
  });
});

describe("isCardScoringLiveUpdateStorageEvent", () => {
  it("is true for every store key the panel reads", () => {
    for (const key of CARD_SCORING_LIVE_UPDATE_STORAGE_KEYS) {
      expect(isCardScoringLiveUpdateStorageEvent({ key })).toBe(true);
    }
  });

  it("is true for a null key (localStorage.clear())", () => {
    expect(isCardScoringLiveUpdateStorageEvent({ key: null })).toBe(true);
  });

  it("is false for an unrelated store's key", () => {
    expect(isCardScoringLiveUpdateStorageEvent({ key: "practiceRounds" })).toBe(false);
    expect(isCardScoringLiveUpdateStorageEvent({ key: "contributions" })).toBe(false);
  });

  it("is false for a key that merely contains a tracked store name as a substring", () => {
    expect(isCardScoringLiveUpdateStorageEvent({ key: "cardScoresBackup" })).toBe(false);
    expect(isCardScoringLiveUpdateStorageEvent({ key: "old_aiCardAssessments" })).toBe(false);
  });
});

describe("isBrainstormBoardLiveUpdateStorageEvent", () => {
  it("is true for every store key the panel reads", () => {
    for (const key of BRAINSTORM_BOARD_LIVE_UPDATE_STORAGE_KEYS) {
      expect(isBrainstormBoardLiveUpdateStorageEvent({ key })).toBe(true);
    }
  });

  it("is true for a null key (localStorage.clear())", () => {
    expect(isBrainstormBoardLiveUpdateStorageEvent({ key: null })).toBe(true);
  });

  it("is false for an unrelated store's key", () => {
    expect(isBrainstormBoardLiveUpdateStorageEvent({ key: "practiceRounds" })).toBe(false);
    expect(isBrainstormBoardLiveUpdateStorageEvent({ key: "contributions" })).toBe(false);
  });

  it("is false for a key that merely contains a tracked store name as a substring", () => {
    expect(isBrainstormBoardLiveUpdateStorageEvent({ key: "brainstormIdeasBackup" })).toBe(false);
    expect(isBrainstormBoardLiveUpdateStorageEvent({ key: "old_trackedArguments" })).toBe(false);
    expect(isBrainstormBoardLiveUpdateStorageEvent({ key: "brainstormSessionTimerBackup" })).toBe(false);
  });
});

describe("isGroupChallengesLiveUpdateStorageEvent", () => {
  it("is true for every store key the panel reads", () => {
    for (const key of GROUP_CHALLENGES_LIVE_UPDATE_STORAGE_KEYS) {
      expect(isGroupChallengesLiveUpdateStorageEvent({ key })).toBe(true);
    }
  });

  it("is true for a null key (localStorage.clear())", () => {
    expect(isGroupChallengesLiveUpdateStorageEvent({ key: null })).toBe(true);
  });

  it("is false for an unrelated store's key", () => {
    expect(isGroupChallengesLiveUpdateStorageEvent({ key: "practiceRounds" })).toBe(false);
    expect(isGroupChallengesLiveUpdateStorageEvent({ key: "dailyMissionResults" })).toBe(false);
  });

  it("is false for a key that merely contains a tracked store name as a substring", () => {
    expect(isGroupChallengesLiveUpdateStorageEvent({ key: "groupChallengesBackup" })).toBe(false);
    expect(isGroupChallengesLiveUpdateStorageEvent({ key: "old_challengeWinEvents" })).toBe(false);
  });
});

describe("isContributionsFeedLiveUpdateStorageEvent", () => {
  it("is true for every store key the panel reads", () => {
    for (const key of CONTRIBUTIONS_FEED_LIVE_UPDATE_STORAGE_KEYS) {
      expect(isContributionsFeedLiveUpdateStorageEvent({ key })).toBe(true);
    }
  });

  it("is true for a null key (localStorage.clear())", () => {
    expect(isContributionsFeedLiveUpdateStorageEvent({ key: null })).toBe(true);
  });

  it("is false for an unrelated store's key", () => {
    expect(isContributionsFeedLiveUpdateStorageEvent({ key: "practiceRounds" })).toBe(false);
    expect(isContributionsFeedLiveUpdateStorageEvent({ key: "groupChallenges" })).toBe(false);
  });

  it("is false for a key that merely contains a tracked store name as a substring", () => {
    expect(isContributionsFeedLiveUpdateStorageEvent({ key: "contributionsBackup" })).toBe(false);
    expect(isContributionsFeedLiveUpdateStorageEvent({ key: "old_evidenceLibraryEntries" })).toBe(false);
  });
});

describe("isTopicSprintLiveUpdateStorageEvent", () => {
  it("is true for every store key the panel reads", () => {
    for (const key of TOPIC_SPRINT_LIVE_UPDATE_STORAGE_KEYS) {
      expect(isTopicSprintLiveUpdateStorageEvent({ key })).toBe(true);
    }
  });

  it("is true for a null key (localStorage.clear())", () => {
    expect(isTopicSprintLiveUpdateStorageEvent({ key: null })).toBe(true);
  });

  it("is false for an unrelated store's key", () => {
    expect(isTopicSprintLiveUpdateStorageEvent({ key: "practiceRounds" })).toBe(false);
    expect(isTopicSprintLiveUpdateStorageEvent({ key: "groupChallenges" })).toBe(false);
  });

  it("is false for a key that merely contains a tracked store name as a substring", () => {
    expect(isTopicSprintLiveUpdateStorageEvent({ key: "dailyQuestTemplatesBackup" })).toBe(false);
    expect(isTopicSprintLiveUpdateStorageEvent({ key: "old_sprintNotes" })).toBe(false);
  });
});

describe("isCoachingProgramRosterAnalyticsLiveUpdateStorageEvent", () => {
  it("is true for every store key the panel reads", () => {
    for (const key of COACHING_PROGRAM_ROSTER_ANALYTICS_LIVE_UPDATE_STORAGE_KEYS) {
      expect(isCoachingProgramRosterAnalyticsLiveUpdateStorageEvent({ key })).toBe(true);
    }
  });

  it("is true for a null key (localStorage.clear())", () => {
    expect(isCoachingProgramRosterAnalyticsLiveUpdateStorageEvent({ key: null })).toBe(true);
  });

  it("is false for an unrelated store's key", () => {
    expect(isCoachingProgramRosterAnalyticsLiveUpdateStorageEvent({ key: "practiceRounds" })).toBe(false);
    expect(isCoachingProgramRosterAnalyticsLiveUpdateStorageEvent({ key: "routedTaskQueues" })).toBe(false);
  });

  it("is false for a key that merely contains a tracked store name as a substring", () => {
    expect(isCoachingProgramRosterAnalyticsLiveUpdateStorageEvent({ key: "coachingProgramsBackup" })).toBe(false);
    expect(isCoachingProgramRosterAnalyticsLiveUpdateStorageEvent({ key: "old_dailyMissionResults" })).toBe(false);
  });
});

describe("isReviewQueueLiveUpdateStorageEvent", () => {
  it("is true for every store key the panel reads", () => {
    for (const key of REVIEW_QUEUE_LIVE_UPDATE_STORAGE_KEYS) {
      expect(isReviewQueueLiveUpdateStorageEvent({ key })).toBe(true);
    }
  });

  it("is true for a null key (localStorage.clear())", () => {
    expect(isReviewQueueLiveUpdateStorageEvent({ key: null })).toBe(true);
  });

  it("is false for an unrelated store's key", () => {
    expect(isReviewQueueLiveUpdateStorageEvent({ key: "contributions" })).toBe(false);
    expect(isReviewQueueLiveUpdateStorageEvent({ key: "routedTaskQueues" })).toBe(false);
  });

  it("is false for a key that merely contains a tracked store name as a substring", () => {
    expect(isReviewQueueLiveUpdateStorageEvent({ key: "peerReviewsBackup" })).toBe(false);
    expect(isReviewQueueLiveUpdateStorageEvent({ key: "old_evidenceLibraryEntries" })).toBe(false);
  });
});

describe("isPrepRoomLiveUpdateStorageEvent", () => {
  it("is true for every store key the panel reads", () => {
    for (const key of PREP_ROOM_LIVE_UPDATE_STORAGE_KEYS) {
      expect(isPrepRoomLiveUpdateStorageEvent({ key })).toBe(true);
    }
  });

  it("is true for a null key (localStorage.clear())", () => {
    expect(isPrepRoomLiveUpdateStorageEvent({ key: null })).toBe(true);
  });

  it("is false for an unrelated store's key", () => {
    expect(isPrepRoomLiveUpdateStorageEvent({ key: "peerReviews" })).toBe(false);
    expect(isPrepRoomLiveUpdateStorageEvent({ key: "cardScores" })).toBe(false);
  });

  it("is false for a key that merely contains a tracked store name as a substring", () => {
    expect(isPrepRoomLiveUpdateStorageEvent({ key: "prepRoomChecklistBackup" })).toBe(false);
    expect(isPrepRoomLiveUpdateStorageEvent({ key: "old_trackedArguments" })).toBe(false);
  });
});

describe("isSprintNotesLiveUpdateStorageEvent", () => {
  it("is true for every store key the panel reads", () => {
    for (const key of SPRINT_NOTES_LIVE_UPDATE_STORAGE_KEYS) {
      expect(isSprintNotesLiveUpdateStorageEvent({ key })).toBe(true);
    }
  });

  it("is true for a null key (localStorage.clear())", () => {
    expect(isSprintNotesLiveUpdateStorageEvent({ key: null })).toBe(true);
  });

  it("is false for an unrelated store's key", () => {
    expect(isSprintNotesLiveUpdateStorageEvent({ key: "contributions" })).toBe(false);
    expect(isSprintNotesLiveUpdateStorageEvent({ key: "brainstormIdeas" })).toBe(false);
  });

  it("is false for a key that merely contains a tracked store name as a substring", () => {
    expect(isSprintNotesLiveUpdateStorageEvent({ key: "sprintNotesBackup" })).toBe(false);
    expect(isSprintNotesLiveUpdateStorageEvent({ key: "old_topicPresenceHeartbeats" })).toBe(false);
  });
});

describe("extended key sets", () => {
  it("Task Inbox also refreshes on contributor-availability changes (Team capacity)", () => {
    expect(isTaskInboxLiveUpdateStorageEvent({ key: "contributorAvailability" })).toBe(true);
  });

  it("Research Progress also refreshes on goal changes (My research goal)", () => {
    expect(isResearchProgressLiveUpdateStorageEvent({ key: "researchProgressGoals" })).toBe(true);
  });
});

describe("isArgumentLibraryLiveUpdateStorageEvent", () => {
  it("is true for every store key the panel reads", () => {
    for (const key of ARGUMENT_LIBRARY_LIVE_UPDATE_STORAGE_KEYS) {
      expect(isArgumentLibraryLiveUpdateStorageEvent({ key })).toBe(true);
    }
  });

  it("is true for a null key (localStorage.clear())", () => {
    expect(isArgumentLibraryLiveUpdateStorageEvent({ key: null })).toBe(true);
  });

  it("is false for an unrelated store's key", () => {
    expect(isArgumentLibraryLiveUpdateStorageEvent({ key: "cardScores" })).toBe(false);
    expect(isArgumentLibraryLiveUpdateStorageEvent({ key: "trackedArguments" })).toBe(false);
  });

  it("is false for a key that merely contains a tracked store name as a substring", () => {
    expect(isArgumentLibraryLiveUpdateStorageEvent({ key: "old_evidenceLibraryEntries" })).toBe(false);
    expect(isArgumentLibraryLiveUpdateStorageEvent({ key: "contributionsBackup" })).toBe(false);
  });
});

describe("isEvidenceLibraryLiveUpdateStorageEvent", () => {
  it("is true for every store key the panel reads", () => {
    for (const key of EVIDENCE_LIBRARY_LIVE_UPDATE_STORAGE_KEYS) {
      expect(isEvidenceLibraryLiveUpdateStorageEvent({ key })).toBe(true);
    }
  });

  it("is true for a null key (localStorage.clear())", () => {
    expect(isEvidenceLibraryLiveUpdateStorageEvent({ key: null })).toBe(true);
  });

  it("is false for an unrelated store's key", () => {
    expect(isEvidenceLibraryLiveUpdateStorageEvent({ key: "trackedArguments" })).toBe(false);
    expect(isEvidenceLibraryLiveUpdateStorageEvent({ key: "contributions" })).toBe(false);
  });

  it("is false for a key that merely contains a tracked store name as a substring", () => {
    expect(isEvidenceLibraryLiveUpdateStorageEvent({ key: "old_cardScores" })).toBe(false);
    expect(isEvidenceLibraryLiveUpdateStorageEvent({ key: "reuseCheckHistoryBackup" })).toBe(false);
  });
});

describe("isTopicCoverageDashboardLiveUpdateStorageEvent", () => {
  it("is true for every store key the panel reads", () => {
    for (const key of TOPIC_COVERAGE_DASHBOARD_LIVE_UPDATE_STORAGE_KEYS) {
      expect(isTopicCoverageDashboardLiveUpdateStorageEvent({ key })).toBe(true);
    }
  });

  it("is true for a null key (localStorage.clear())", () => {
    expect(isTopicCoverageDashboardLiveUpdateStorageEvent({ key: null })).toBe(true);
  });

  it("is false for an unrelated store's key", () => {
    expect(isTopicCoverageDashboardLiveUpdateStorageEvent({ key: "cardScores" })).toBe(false);
    expect(isTopicCoverageDashboardLiveUpdateStorageEvent({ key: "peerReviews" })).toBe(false);
  });

  it("is false for a key that merely contains a tracked store name as a substring", () => {
    expect(isTopicCoverageDashboardLiveUpdateStorageEvent({ key: "old_trackedArguments" })).toBe(false);
    expect(isTopicCoverageDashboardLiveUpdateStorageEvent({ key: "topicCoverageSnapshotsBackup" })).toBe(false);
  });
});
