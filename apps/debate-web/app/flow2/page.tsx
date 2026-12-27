import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "flow2 — Easy PF Flowing for Judges",
  description:
    "flow2 — a friendly, guided Public Forum flow sheet for judges and debaters. Follow the arrows, one speech at a time.",
}

export const dynamic = "force-dynamic"

export { default } from "@debate-ai/webview/routes/flow2/page"
