/**
 * Determines whether a video is a debate round or a lecture
 */

import {
  isExtempRound,
  isExtempTitle,
  isMockTrialRound,
} from "@debate-ai/videos/src/data/lecture-classifier";

export function isRound(title: string, description: string, channel?: string | null): boolean {
  // Competitive mock-trial courtroom recordings (AMTA) — no "vs" team pair.
  if (isMockTrialRound(title, channel)) return true;
  // Competitive Extemporaneous Speaking rounds — single-speaker finals/semis/prelims.
  if (isExtempRound(title, description, channel)) return true;
  // Non-round Extemp titles (lectures, drills, tutorials, analyses, interviews)
  // must never fall through to the generic team/round matcher.
  if (isExtempTitle(title)) return false;

  // Strong indicators it's NOT a round (check first)
  if (/\b(practice|demo|demonstration|drills?)\b/i.test(title)) return false;
  if (/\b(lecture|webinar|tutorial|how to|guide|tip|advice|discusses|discussing|instructional)\b/i.test(title))
    return false;
  if (/\b(academy|class|lesson|workshop|seminar)\b/i.test(title)) return false;

  // Titles that start with action verbs indicating instructional content
  if (/^(giving|teaching|learning|understanding|mastering|explaining|how|weighing)\b/i.test(title)) return false;

  // Instructional series patterns (Part 1, 101, etc.)
  if (/\b(part\s*\d+|101|102|201)\b/i.test(title)) return false;

  // Analysis/review videos (not actual rounds)
  if (/\b(analysis|review|breakdown|recap)\b/i.test(title)) return false;

  // Check description for instructional language
  if (/\b(instructional|tutorial)\b/i.test(description)) return false;
  if (/\bthis video (is|teaches|explains|demonstrates|shows how|discusses)\b/i.test(description)) return false;
  if (/\bthis is an analysis\b/i.test(description)) return false;

  // Must have team indicators (vs, v, or " -- ")
  const hasTeamIndicator =
    /\bvs\.?\b/i.test(title) ||
    /\s--\s.*\s+v\s+/i.test(title) || // Pattern: "Tournament -- Team1 v Team2"
    /\S\s+v\.\s+\S/i.test(title) || // Pattern: "NPDA Finals Rice RS v. Berkeley SK"
    /:\s*.+\s+vs?\.?\s+.+$/i.test(title); // Pattern: "Tournament: Team1 vs Team2"

  // Round level indicators
  const hasRoundLevel =
    /\b(finals?|semifinals?|semis|quarterfinals?|quarters|octafinals?|octas|doubles?|triples?)\b/i.test(
      title,
    ) ||
    /\bround\s*\d+\b/i.test(title) ||
    /\br\d+\b/i.test(title);

  // A video is a round if it has both teams AND a round level
  if (hasTeamIndicator && hasRoundLevel) return true;

  // OR if it has teams and a decision in the description
  if (hasTeamIndicator) {
    if (/\b(aff(?:irmative)?|neg(?:ative)?)\s+win/i.test(description))
      return true;
    if (/\d+-\d+\s+for\s+the\s+(affirmative|negative)/i.test(description))
      return true;
  }

  // Check description for strong round indicators (speech times)
  // (policy/LD codes, and the parliamentary PMC/LOC/MG/MO/LOR/PMR).
  const hasSpeechTimestamps = /\b(1ac|1nc|2ac|2nc|1nr|1ar|2nr|2ar|pmc|loc|mg|mo|lor|pmr)\b/i.test(description);
  if (hasSpeechTimestamps && hasTeamIndicator) return true;

  return false; // default to lecture if unclear
}
