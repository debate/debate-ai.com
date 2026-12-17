/** Fixtures for the Practice Partners board tests. */
import {
  DEFAULT_PRACTICE_PROFILE,
  type AnonymousPracticeMatch,
  type PracticeBoardResponse,
  type PracticeChallenge,
  type PracticePerson,
  type PracticeProfileInput,
} from "../../src/practice-partners/types";

export const person = (id: string, name = id, imageUrl: string | null = null): PracticePerson => ({
  id,
  name,
  imageUrl,
});

export const ME = person("me", "Me Myself");

export function challenge(over: Partial<PracticeChallenge> & { id: string }): PracticeChallenge {
  return {
    status: "pending",
    challenger: person("alice", "Alice"),
    opponent: ME,
    judge: null,
    judgeStatus: null,
    format: "pf",
    topic: "Resolved: topic",
    message: "",
    proposedAt: null,
    roomId: `practice-${over.id}`,
    createdAt: 1,
    updatedAt: 1,
    ...over,
  };
}

export function profile(over: Partial<PracticeProfileInput> = {}): PracticeProfileInput {
  return { ...DEFAULT_PRACTICE_PROFILE, asCompetitor: true, formats: ["pf", "ld"], ...over };
}

export function board(over: Partial<PracticeBoardResponse> = {}): PracticeBoardResponse {
  return {
    viewer: ME,
    profile: profile(),
    challenges: [],
    openToJudge: [],
    coaching: { coaches: [], teams: [] },
    ...over,
  };
}

export function anonymousMatch(over: Partial<AnonymousPracticeMatch> = {}): AnonymousPracticeMatch {
  return {
    token: "tok-1",
    score: 82,
    label: "Great match",
    formats: ["pf", "policy"],
    styles: ["critiques", "theory"],
    sharedFormats: ["pf"],
    sharedStyles: ["critiques"],
    speed: "fast",
    level: "varsity",
    alsoJudges: true,
    ...over,
  };
}
