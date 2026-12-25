import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Debates",
  description:
    "Online Challenges against players or the AI, Practice Drills from each round's flow, Practice Partners, Topic Sign-ups, Judge Sign-ups and Topics, on one page",
}

/**
 * Practice Debates: Online Challenges, Practice Drills, Practice Partners,
 * Topic Sign-ups, Judge Sign-ups and Topics, one tab each.
 */
export { default } from "@debate-ai/webview/routes/practice-debates/page"
