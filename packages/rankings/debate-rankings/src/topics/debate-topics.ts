/**
 * Formatters for `debate-topics.json`: yearly Policy/NDT resolutions plus
 * month-stamped LD/PF lists.
 */

/**
 * Debate style/format category: 1 Policy, 2 PF, 3 LD, 4 College, 5 WSD
 * (World Schools), 6 ACC, 7 Misc (any other round format), 8 Parli
 * (parliamentary: NPDA, NPTE, APDA and high-school parli), 9 Congress
 * (congressional debate), 10 Mock Trial (AMTA / competitive courtroom rounds),
 * 11 Extemp (competitive Extemporaneous Speaking rounds).
 */
export type VideoDebateStyle = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;

/** One season's topic entries across the formats. */
export type SeasonalTopic = {
  /** Month the topic takes effect, e.g. "September". */
  start_month?: string;
  /** Short name of the topic. */
  topic_name?: string;
  /** Icon shown beside `topic_name` (e.g. "🧊"). */
  emoji?: string;
  /** Research-area category, one of the Topics & Statistics page's topic
   *  areas (e.g. "Environment & Climate"). */
  category?: string;
  /** The resolution text. */
  topic: string;
};

/** The topics of one competition year across every format. */
export type DebateTopicYear = {
  /** The year, as a number or a season string such as "2024-25". */
  year: number | string;
  /** Short name of the NDT/CEDA topic. */
  ndt_topic_name?: string;
  /** Icon for the NDT/CEDA topic. */
  ndt_topic_emoji?: string;
  /** Research-area category of the NDT/CEDA topic. */
  ndt_topic_category?: string;
  /** The NDT/CEDA resolution. */
  ndt_topic?: string;
  /** Short name of the high-school policy topic. */
  policy_topic_name?: string;
  /** Icon for the high-school policy topic. */
  policy_topic_emoji?: string;
  /** Research-area category of the high-school policy topic. */
  policy_topic_category?: string;
  /** The high-school policy resolution. */
  policy_topic?: string;
  /** Short name of the Big Questions topic. */
  bq_topic_name?: string;
  /** Icon for the Big Questions topic. */
  bq_topic_emoji?: string;
  /** Research-area category of the Big Questions topic. */
  bq_topic_category?: string;
  /** The Big Questions resolution. */
  bq_topic?: string;
  /** Lincoln-Douglas topics, one per month or period. */
  ld_topics?: SeasonalTopic[];
  /** Public Forum topics, one per month. */
  pf_topics?: SeasonalTopic[];
  /** Legacy single HTML string from older debate-topics.json. */
  ld_topic?: string;
  /** Legacy single HTML string from older debate-topics.json. */
  pf_topic?: string;
};

/** Joins monthly topics for tooltips and banners that still want one string. */
export function formatSeasonalTopics(
  topics: SeasonalTopic[] | string | undefined,
): string | undefined {
  if (!topics) return undefined;
  if (typeof topics === "string") return topics;
  if (topics.length === 0) return undefined;
  return topics
    .map((entry) => {
      const month = entry.start_month?.trim();
      return month ? `${month}: ${entry.topic}` : entry.topic;
    })
    .join("<br>");
}

/** Prefixes a yearly resolution with its short name when both exist. */
export function formatNamedTopic(
  name: string | undefined,
  topic: string | undefined,
): string | undefined {
  if (!topic) return undefined;
  const label = name?.trim();
  return label ? `${label}<br>${topic}` : topic;
}

export function getStyleTopicText(
  entry: DebateTopicYear | undefined,
  style: number | undefined,
): string | undefined {
  if (!entry) return undefined;
  if (style === 1) return formatNamedTopic(entry.policy_topic_name, entry.policy_topic);
  if (style === 2) return formatSeasonalTopics(entry.pf_topics ?? entry.pf_topic);
  if (style === 3) return formatSeasonalTopics(entry.ld_topics ?? entry.ld_topic);
  if (style === 4) return formatNamedTopic(entry.ndt_topic_name, entry.ndt_topic);
  return undefined;
}

export function topicDisplayLines(topic: string): string {
  return topic.replace(/<br\s*\/?>/gi, "\n");
}

/** One resolution as the topics explorer lists it: a short title with its
 *  icon (when the data has them), the month it started, and the full text. */
export type TopicItem = {
  title?: string;
  emoji?: string;
  /** Research-area category, when the data has one. */
  category?: string;
  month?: string;
  text: string;
};

/**
 * Every resolution `entry` has for `style`, one item per topic. Legacy
 * `ld_topic` / `pf_topic` HTML strings come back as a single untitled item.
 */
export function getStyleTopicItems(
  entry: DebateTopicYear | undefined,
  style: number | undefined,
): TopicItem[] {
  if (!entry) return [];
  const named = (title?: string, emoji?: string, category?: string, text?: string): TopicItem[] =>
    text
      ? [{ title: title?.trim() || undefined, emoji: emoji?.trim() || undefined, category: category?.trim() || undefined, text }]
      : [];
  const seasonal = (topics: SeasonalTopic[] | string | undefined): TopicItem[] => {
    if (!topics) return [];
    if (typeof topics === "string") return [{ text: topicDisplayLines(topics) }];
    return topics.map((t) => ({
      title: t.topic_name?.trim() || undefined,
      emoji: t.emoji?.trim() || undefined,
      category: t.category?.trim() || undefined,
      month: t.start_month?.trim() || undefined,
      text: t.topic,
    }));
  };
  if (style === 1) return named(entry.policy_topic_name, entry.policy_topic_emoji, entry.policy_topic_category, entry.policy_topic);
  if (style === 2) return seasonal(entry.pf_topics ?? entry.pf_topic);
  if (style === 3) return seasonal(entry.ld_topics ?? entry.ld_topic);
  if (style === 4) return named(entry.ndt_topic_name, entry.ndt_topic_emoji, entry.ndt_topic_category, entry.ndt_topic);
  return [];
}

/** Longest a fallback short name runs before it is cut at a word. */
const SHORT_TOPIC_LENGTH = 28;

/**
 * A topic's short name: its curated title, or else the start of the
 * resolution (minus a leading "Resolved:") cut at a word boundary.
 */
export function shortTopicName(item: TopicItem, maxLength = SHORT_TOPIC_LENGTH): string {
  if (item.title) return item.title;
  const text = item.text.replace(/^\s*resolved\s*[:,]?\s*/i, "").replace(/\s+/g, " ").trim();
  if (text.length <= maxLength) return text;
  const cut = text.slice(0, maxLength + 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > maxLength / 2 ? cut.slice(0, space) : cut.slice(0, maxLength)).replace(/[\s,;:.]+$/, "")}…`;
}

/**
 * The topics of the competition season ending in `seasonYear` for one
 * format. `debate-topics.json` keys a season by the year it ends, so the
 * "23-24" season (`seasonYear` 2024) reads the 2024 entry.
 */
export function getSeasonTopicItems(
  topics: DebateTopicYear[] | undefined,
  seasonYear: number | undefined,
  style: number | undefined,
): TopicItem[] {
  if (!topics || !seasonYear) return [];
  const entry = topics.find((t) => Number(t.year) === seasonYear);
  return getStyleTopicItems(entry, style);
}

const MONTH_NAMES = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
] as const;

/** Calendar month index (0–11) for a label like `"Sep"`, `"November"`, or `"Sep/Oct"`. */
function parseMonthToken(label: string): number {
  const token = label.trim().toLowerCase().split(/[/\-–,]/)[0]?.trim() ?? "";
  if (!token) return -1;
  return MONTH_NAMES.findIndex(
    (month) => month.startsWith(token) || token.startsWith(month.slice(0, 3)),
  );
}

/** Where a month falls in a debate season (July→June): July is 0. */
function seasonMonthPosition(monthIndex: number): number {
  return (monthIndex + 6) % 12;
}

/**
 * The monthly LD/PF topic in force for a publish month (`"Nov"`, `"September"`):
 * the last topic whose start month has begun by then. Without a month — or when
 * none of the items name a month — returns the first item.
 */
export function pickSeasonalTopicItem(
  items: TopicItem[],
  monthShort?: string,
): TopicItem | undefined {
  if (items.length === 0) return undefined;
  if (!monthShort) return items[0];
  const publishIndex = parseMonthToken(monthShort);
  if (publishIndex < 0) return items[0];
  const publishPos = seasonMonthPosition(publishIndex);
  let chosen = 0;
  let found = false;
  items.forEach((item, index) => {
    if (!item.month) return;
    const start = parseMonthToken(item.month);
    if (start < 0) return;
    if (seasonMonthPosition(start) <= publishPos) {
      chosen = index;
      found = true;
    }
  });
  return found ? items[chosen] : items[0];
}

/**
 * One seasonal topic as tooltip / "T" button text: emoji, month, short name,
 * then the resolution under it when the name is distinct.
 */
export function formatTopicItemTooltip(item: TopicItem): string {
  const name = item.title?.trim() || item.text;
  const labeled = item.month ? `${item.month}: ${name}` : name;
  const headline = item.emoji ? `${item.emoji} ${labeled}` : labeled;
  if (item.title?.trim() && item.text && item.title.trim() !== item.text) {
    return `${headline}<br>${item.text}`;
  }
  return headline;
}
