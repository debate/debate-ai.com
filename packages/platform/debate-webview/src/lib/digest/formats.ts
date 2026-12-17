/**
 * @fileoverview The four debate formats the monthly digest groups tip rounds
 * and top files by — the same four the video library's division pages use
 * (Policy, PF, LD, College Policy) and the Topic Starters picker lists
 * (Policy, College Policy / NDT, LD, PF; Big Questions is out).
 */

/** Stable id used in digest content and email props. */
export type DigestFormatId = "policy" | "college" | "ld" | "pf";

export interface DigestFormatDef {
  id: DigestFormatId;
  /** Section heading in the email. */
  label: string;
  /** Numeric `videos.style` (1 Policy, 2 PF, 3 LD, 4 College). */
  videoStyle: number;
  /**
   * Topic Starters format prefix (`topicFormatOf`): `vcx` Policy, `ndt`
   * College/NDT, `ld`, `pf`.
   */
  topicFormat: "vcx" | "ndt" | "ld" | "pf";
}

/** Display order in the digest: Policy, College, LD, PF. */
export const DIGEST_FORMATS: readonly DigestFormatDef[] = [
  { id: "policy", label: "Policy", videoStyle: 1, topicFormat: "vcx" },
  { id: "college", label: "College Policy", videoStyle: 4, topicFormat: "ndt" },
  { id: "ld", label: "Lincoln-Douglas", videoStyle: 3, topicFormat: "ld" },
  { id: "pf", label: "Public Forum", videoStyle: 2, topicFormat: "pf" },
] as const;

const byVideoStyle = new Map(DIGEST_FORMATS.map((format) => [format.videoStyle, format]));
const byTopicFormat = new Map(DIGEST_FORMATS.map((format) => [format.topicFormat, format]));

/** The digest format for a video `style`, or `null` when it is not one of the four. */
export function digestFormatForVideoStyle(style: number | null | undefined): DigestFormatDef | null {
  if (style == null) return null;
  return byVideoStyle.get(style) ?? null;
}

/** The digest format for a Topic Starters `TopicFormat` id, or `null` for Big Questions / unknown. */
export function digestFormatForTopicFormat(topicFormat: string): DigestFormatDef | null {
  return byTopicFormat.get(topicFormat as DigestFormatDef["topicFormat"]) ?? null;
}
