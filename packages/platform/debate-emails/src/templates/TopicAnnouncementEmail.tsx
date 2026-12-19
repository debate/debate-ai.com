import { EmailButton, EmailHeading, EmailLayout, EmailText } from "../components/EmailLayout";
import { APP_NAME, siteUrl } from "../site";

/** Topics & Statistics — every season's resolutions live here. */
export const TOPIC_ANNOUNCEMENT_DEFAULT_LINK = "/topics";

export interface TopicAnnouncementEmailProps {
  /** Topic name or resolution, e.g. "National Health Insurance". */
  topic: string;
  /** Season or year label, e.g. "2026–27" or "2027". */
  season?: string | null;
  /**
   * Path (or URL) of the topic page. Defaults to `/topics`.
   */
  link?: string | null;
  baseUrl?: string;
}

/** Season text when present, otherwise empty so callers can omit the clause. */
export function topicAnnouncementSeason({ season }: TopicAnnouncementEmailProps): string {
  return season?.trim() ?? "";
}

export function topicAnnouncementSubject(props: TopicAnnouncementEmailProps): string {
  const topic = props.topic.trim();
  const season = topicAnnouncementSeason(props);
  return season ? `New ${season} debate topic: ${topic}` : `New debate topic: ${topic}`;
}

/**
 * Announces a newly released debate topic. Sample data lives on PreviewProps;
 * callers fill `topic`, `season` and `link` when a resolution is published.
 * Nothing in the app sends this yet — register-only, like coach-features.
 */
export function TopicAnnouncementEmail(props: TopicAnnouncementEmailProps) {
  const topic = props.topic.trim();
  const season = topicAnnouncementSeason(props);
  const href = siteUrl(props.baseUrl, props.link?.trim() || TOPIC_ANNOUNCEMENT_DEFAULT_LINK);
  const preview = season
    ? `The ${season} debate topic is ${topic}. Open the topic page on ${APP_NAME}.`
    : `A new debate topic is out: ${topic}. Open the topic page on ${APP_NAME}.`;
  return (
    <EmailLayout preview={preview} baseUrl={props.baseUrl}>
      <EmailHeading>{season ? `The ${season} topic is out` : "A new debate topic is out"}</EmailHeading>
      <EmailText>
        {season ? `The ${season} debate topic is:` : "The new debate topic is:"}
      </EmailText>
      <EmailText>
        <strong>{topic}</strong>
      </EmailText>
      <EmailText>
        Open the topic page on {APP_NAME} to read the resolution, browse related rounds, and start
        researching.
      </EmailText>
      <EmailButton href={href}>Open the topic</EmailButton>
    </EmailLayout>
  );
}

TopicAnnouncementEmail.PreviewProps = {
  topic: "National Health Insurance",
  season: "2026–27",
  link: TOPIC_ANNOUNCEMENT_DEFAULT_LINK,
} satisfies TopicAnnouncementEmailProps;
