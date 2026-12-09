import { bindSynergySlayerMdx } from "@/lib/synergy-slayer-mdx/bind";
import JournalPage, {
  generateMetadata as journalGenerateMetadata,
  generateStaticParams as journalGenerateStaticParams,
} from "@debate-ai/help-docs/routes/journal-page";

export const generateStaticParams = journalGenerateStaticParams;

export async function generateMetadata(
  props: Parameters<typeof journalGenerateMetadata>[0],
) {
  bindSynergySlayerMdx();
  return journalGenerateMetadata(props);
}

export default async function Page(props: Parameters<typeof JournalPage>[0]) {
  bindSynergySlayerMdx();
  return JournalPage(props);
}
