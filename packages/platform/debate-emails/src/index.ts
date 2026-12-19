/**
 * @fileoverview Debate AI's transactional emails, written with React Email.
 * Render one with `renderEmail(id, props)`; the admin Emails section lists
 * `EMAIL_TEMPLATES` and previews each with its sample data.
 */
export { EMAIL_TEMPLATES, EMAIL_TEMPLATES_BY_ID, isEmailTemplateId } from "./registry";
export type { EmailTemplate, EmailTemplateId, EmailTemplateProps } from "./registry";
export { renderCustomEmail, renderEmail, renderEmailPreview } from "./render";
export type { RenderedEmail } from "./render";
export { DEFAULT_BASE_URL, siteUrl } from "./site";
export { UNSUBSCRIBE_URL_PLACEHOLDER } from "./components/EmailLayout";
export { WelcomeEmail } from "./templates/WelcomeEmail";
export type { WelcomeEmailProps } from "./templates/WelcomeEmail";
export { WelcomeDigestEmail, welcomeDigestSubject } from "./templates/WelcomeDigestEmail";
export type { WelcomeDigestEmailProps } from "./templates/WelcomeDigestEmail";
export { FileInviteEmail } from "./templates/FileInviteEmail";
export type { FileInviteEmailProps } from "./templates/FileInviteEmail";
export { RoundInviteEmail, roundInviteLabel } from "./templates/RoundInviteEmail";
export type { RoundInviteEmailProps } from "./templates/RoundInviteEmail";
export { TeammateInviteEmail, teammateInviteSubject } from "./templates/TeammateInviteEmail";
export type { TeammateInviteEmailProps } from "./templates/TeammateInviteEmail";
export { CoachFeaturesEmail } from "./templates/CoachFeaturesEmail";
export type { CoachFeaturesEmailProps } from "./templates/CoachFeaturesEmail";
export { SchoolSetupPrepDrillsEmail, schoolSetupPrepDrillsSubject } from "./templates/SchoolSetupPrepDrillsEmail";
export type { SchoolSetupPrepDrillsEmailProps } from "./templates/SchoolSetupPrepDrillsEmail";
export {
  TOPIC_ANNOUNCEMENT_DEFAULT_LINK,
  TopicAnnouncementEmail,
  topicAnnouncementSeason,
  topicAnnouncementSubject,
} from "./templates/TopicAnnouncementEmail";
export type { TopicAnnouncementEmailProps } from "./templates/TopicAnnouncementEmail";
export { DigestEmail, digestSubject, digestToolFeatures } from "./templates/DigestEmail";
export type { DigestEmailFormatSection, DigestEmailItem, DigestEmailProps } from "./templates/DigestEmail";
export { CustomEmail } from "./templates/CustomEmail";
export type { CustomEmailProps } from "./templates/CustomEmail";
export {
  EMAIL_TEMPLATE_STARTERS,
  WELCOME_DIGEST_TEMPLATE_STARTER,
  WELCOME_TEMPLATE_STARTER,
  isSafeEmailHref,
  parseEmailBody,
} from "./custom-body";
export type { BodyBlock, InlinePart } from "./custom-body";
/** Premade React Email templates an admin may send to a pasted list. */
export const LIST_SENDABLE_EMAIL_TEMPLATES = ["welcome", "welcome-digest"] as const;
export type ListSendableEmailTemplate = (typeof LIST_SENDABLE_EMAIL_TEMPLATES)[number];
export function isListSendableEmailTemplate(value: unknown): value is ListSendableEmailTemplate {
  return typeof value === "string" && (LIST_SENDABLE_EMAIL_TEMPLATES as readonly string[]).includes(value);
}
