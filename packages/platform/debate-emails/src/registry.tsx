import type { ReactElement } from "react";
import { CoachFeaturesEmail, coachFeaturesSubject, type CoachFeaturesEmailProps } from "./templates/CoachFeaturesEmail";
import { DigestEmail, digestSubject, type DigestEmailProps } from "./templates/DigestEmail";
import { FileInviteEmail, fileInviteSubject, type FileInviteEmailProps } from "./templates/FileInviteEmail";
import { RoundInviteEmail, roundInviteSubject, type RoundInviteEmailProps } from "./templates/RoundInviteEmail";
import {
  SchoolSetupPrepDrillsEmail,
  schoolSetupPrepDrillsSubject,
  type SchoolSetupPrepDrillsEmailProps,
} from "./templates/SchoolSetupPrepDrillsEmail";
import {
  TeammateInviteEmail,
  teammateInviteSubject,
  type TeammateInviteEmailProps,
} from "./templates/TeammateInviteEmail";
import {
  TopicAnnouncementEmail,
  topicAnnouncementSubject,
  type TopicAnnouncementEmailProps,
} from "./templates/TopicAnnouncementEmail";
import {
  WelcomeDigestEmail,
  welcomeDigestSubject,
  type WelcomeDigestEmailProps,
} from "./templates/WelcomeDigestEmail";
import { WelcomeEmail, welcomeSubject, type WelcomeEmailProps } from "./templates/WelcomeEmail";

/** Props every template accepts, mapped by template id. */
export interface EmailTemplateProps {
  welcome: WelcomeEmailProps;
  "welcome-digest": WelcomeDigestEmailProps;
  "file-invite": FileInviteEmailProps;
  "round-invite": RoundInviteEmailProps;
  "teammate-invite": TeammateInviteEmailProps;
  "coach-features": CoachFeaturesEmailProps;
  "school-setup-prep-drills": SchoolSetupPrepDrillsEmailProps;
  "topic-announcement": TopicAnnouncementEmailProps;
  digest: DigestEmailProps;
}

export type EmailTemplateId = keyof EmailTemplateProps;

export interface EmailTemplate<Id extends EmailTemplateId = EmailTemplateId> {
  id: Id;
  /** Name shown in the admin Emails section. */
  name: string;
  /** When the email is sent. */
  description: string;
  /** Where the app sends it from, or null when nothing sends it yet. */
  sentFrom: string | null;
  subject: (props: EmailTemplateProps[Id]) => string;
  element: (props: EmailTemplateProps[Id]) => ReactElement;
  /** Sample data for previews. */
  sampleProps: EmailTemplateProps[Id];
}

const welcome: EmailTemplate<"welcome"> = {
  id: "welcome",
  name: "Welcome",
  description: "Greets a new account and links the tools most people start with.",
  sentFrom: null,
  subject: welcomeSubject,
  element: (props) => <WelcomeEmail {...props} />,
  sampleProps: WelcomeEmail.PreviewProps,
};

const welcomeDigest: EmailTemplate<"welcome-digest"> = {
  id: "welcome-digest",
  name: "Welcome + digest",
  description: "Welcome tools plus tip rounds and top files from the monthly digest — for admin list sends.",
  sentFrom: null,
  subject: welcomeDigestSubject,
  element: (props) => <WelcomeDigestEmail {...props} />,
  sampleProps: WelcomeDigestEmail.PreviewProps,
};

const fileInvite: EmailTemplate<"file-invite"> = {
  id: "file-invite",
  name: "File collaboration invite",
  description: "Someone shared a Debate Editor document with a contact to co-edit it.",
  sentFrom: "POST /api/card-shares",
  subject: fileInviteSubject,
  element: (props) => <FileInviteEmail {...props} />,
  sampleProps: FileInviteEmail.PreviewProps,
};

const roundInvite: EmailTemplate<"round-invite"> = {
  id: "round-invite",
  name: "Debate round invite",
  description: "Someone added this email to a new round in Create New Round and it has no account yet.",
  sentFrom: "POST /api/rounds/invite",
  subject: roundInviteSubject,
  element: (props) => <RoundInviteEmail {...props} />,
  sampleProps: RoundInviteEmail.PreviewProps,
};

const teammateInvite: EmailTemplate<"teammate-invite"> = {
  id: "teammate-invite",
  name: "Teammate signup invite",
  description: "A new account invited this email to join their school or team during first-login onboarding.",
  sentFrom: "POST /api/onboarding/teammate-invites",
  subject: teammateInviteSubject,
  element: (props) => <TeammateInviteEmail {...props} />,
  sampleProps: TeammateInviteEmail.PreviewProps,
};

const coachFeatures: EmailTemplate<"coach-features"> = {
  id: "coach-features",
  name: "Coach features",
  description: "Tours what coaches get: managing a research team, coaching programs, the team calendar and more.",
  sentFrom: null,
  subject: coachFeaturesSubject,
  element: (props) => <CoachFeaturesEmail {...props} />,
  sampleProps: CoachFeaturesEmail.PreviewProps,
};

const schoolSetupPrepDrills: EmailTemplate<"school-setup-prep-drills"> = {
  id: "school-setup-prep-drills",
  name: "School setup + prep drills",
  description:
    "Walks a coach or school admin through claiming a school page and starting Practice Drills from a flowed round.",
  sentFrom: null,
  subject: schoolSetupPrepDrillsSubject,
  element: (props) => <SchoolSetupPrepDrillsEmail {...props} />,
  sampleProps: SchoolSetupPrepDrillsEmail.PreviewProps,
};

const topicAnnouncement: EmailTemplate<"topic-announcement"> = {
  id: "topic-announcement",
  name: "Topic announcement",
  description: "Announces a newly released debate topic and links back to the topic page.",
  sentFrom: null,
  subject: topicAnnouncementSubject,
  element: (props) => <TopicAnnouncementEmail {...props} />,
  sampleProps: TopicAnnouncementEmail.PreviewProps,
};

const digest: EmailTemplate<"digest"> = {
  id: "digest",
  name: "Monthly digest",
  description: "Every month: tip rounds (top 5) and top files (latest 2) per format, plus rankings and tools.",
  sentFrom: "Monthly cron (apps/debate-web/lib/digest/run.ts)",
  subject: digestSubject,
  element: (props) => <DigestEmail {...props} />,
  sampleProps: DigestEmail.PreviewProps,
};

/** Every template, in the order the admin Emails section lists them. */
export const EMAIL_TEMPLATES = [
  welcome,
  welcomeDigest,
  fileInvite,
  roundInvite,
  teammateInvite,
  coachFeatures,
  schoolSetupPrepDrills,
  topicAnnouncement,
  digest,
] as const;

export const EMAIL_TEMPLATES_BY_ID: { [Id in EmailTemplateId]: EmailTemplate<Id> } = {
  welcome,
  "welcome-digest": welcomeDigest,
  "file-invite": fileInvite,
  "round-invite": roundInvite,
  "teammate-invite": teammateInvite,
  "coach-features": coachFeatures,
  "school-setup-prep-drills": schoolSetupPrepDrills,
  "topic-announcement": topicAnnouncement,
  digest,
};

export function isEmailTemplateId(value: unknown): value is EmailTemplateId {
  return typeof value === "string" && Object.hasOwn(EMAIL_TEMPLATES_BY_ID, value);
}
