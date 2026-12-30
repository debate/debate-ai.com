import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Practice",
  description:
    "Practice rounds (Group Lessons, Practice Partners, online coaching, Practice Round Simulator, Practice vs AI), Online Challenges, Practice Drills, Topic Sign-ups, Judge Sign-ups and Topics",
}

/**
 * Practice: Online Challenges, Practice Drills, Practice Partners, Topic
 * Sign-ups, Judge Sign-ups and Topics, then the Practice section after Topics.
 */
export { default } from "@debate-ai/webview/routes/practice-debates/page"
