import { LEGAL_SUMMARY_URL } from "legal-terms-privacy-policy"
import type { ReactNode } from "react"

interface TermsTextProps {
    appName: string
    contactEmail: string
    /**
     * Debate AI's own school trademarks section, rendered where it is numbered
     * 7 in the full text, and before "Limits" in the summary.
     */
    schoolTrademarks?: ReactNode
}

/**
 * The Terms of Service half of the shared document. The wording is the shared `legal-terms-privacy-policy` document's,
 * split out of its single combined page; only the section numbers (and the
 * cross-references that quote them) follow the split.
 *
 * Section 3 is Debate AI's Acceptable Use Policy: adapted for competitive
 * debate products (evidence files, caselist, videos, rankings, AI coaching)
 * rather than the shared package's shorter AI ethics clause.
 */
export function TermsFullText({ appName, contactEmail, schoolTrademarks }: TermsTextProps): ReactNode {
    return (
        <>
            <h2>1. Introduction</h2>
            <p>These Terms of Service (&quot;Terms&quot;) govern your use of {appName}&apos;s products and services, along with any associated apps, software, and websites (together, our &quot;Services&quot;). These Terms are a contract between you and {appName}, and they include our Acceptable Use Policy. By accessing our Services, you agree to these Terms.</p>

            <h2>2. Changes to These Terms</h2>
            <p>We may revise and update these Terms at our discretion. We may modify this document from time to time, in which case we will update the &quot;Last Updated&quot; date at the top of this document. If we make material changes to the way in which we use or disclose information we collect, we will use reasonable efforts to notify you (such as by emailing you at the last email address you provided us, by posting notice of such changes on the Services, or by other means consistent with applicable law) and will take additional steps as required by applicable law. If you continue to access the Services after we post the updated Terms, you agree to the updated Terms. If you do not agree to any updates to this document, please do not continue using or accessing the Services.</p>

            <h2>3. Acceptable Use Policy</h2>
            <p>{appName}&apos;s Acceptable Use Policy (&quot;AUP&quot;) applies to anyone using our Services, including students, coaches, schools, developers, and businesses. We aim to maximize your control over how you use our Services—for research, prep, flowing, practice, rankings, video learning, and AI coaching—while ensuring that you do so in a way that is compliant with the law, responsible, and safe. Our policies will evolve over time as our Services and user base change, as well as based on what we learn over time.</p>
            <p>By using our Services, you agree to comply with our policies. Violating our policies could result in action against your account, up to suspension or termination. Capitalized terms used and not defined herein are defined in these Terms.</p>
            <p>You are free to use our Services so long as you use them to be a good human, act safely and responsibly, comply with the law, not harm people, and respect our guardrails:</p>

            <h3>3.1 Trust, But Verify Outputs</h3>
            <p>Artificial intelligence and large language models (LLMs) are frontier technologies that are still improving in accuracy, reliability and safety. When you use our Services, you acknowledge and agree:</p>
            <ol>
                <li>Outputs may not always be accurate and may contain material inaccuracies even if they appear accurate because of their level of detail or specificity—including AI coaching feedback, card suggestions, rankings commentary, and speech drafts.</li>
                <li>You should not rely on any Outputs without independently confirming their accuracy, especially before reading evidence in round or publishing a caselist entry, debate file, or ranking claim.</li>
                <li>The Services and any Outputs may not reflect correct, current, or complete information.</li>
            </ol>

            <h3>3.2 Comply with the Law</h3>
            <p>For example, don&apos;t use our Services or Outputs to promote or engage in illegal, harmful, or abusive activities, including:</p>
            <p><strong>Detrimentally impacting the Services.</strong> Do not modify, copy, lease, sell, or distill the Services; operate unauthorized bots; reverse engineer protected systems; jailbreak, use adversarial prompting, or prompt-inject models; distribute viruses, malware, or spam; mount denial-of-service attacks; strip watermarks or provenance marks; use Outputs to develop competing machine-learning models; scrape, harvest, or resell Inputs, Outputs, debate files, caselist data, video metadata, or rankings at scale; or disrupt safety systems and rate limits.</p>
            <p><strong>Causing harm or abusive activity.</strong> Do not use the Services for critical harm to life or terrorism; animal cruelty; intellectual-property violations (including uploading or distributing debate files, cards, or videos you do not have rights to); privacy or publicity violations (including undressing or nudifying imagery, deceptive impersonation of coaches, judges, or competitors, pornographic likenesses, or defamation); sexualizing children; espionage, hacking, fraud, or scams; stalking, doxing, or phishing; forging documents (including fake ballots, tournament credentials, or school affiliation); or operating paid sites that offer violative Outputs.</p>
            <p><strong>Not complying with laws and regulations.</strong> Do not take unauthorized actions for others; provide regulated financial, securities, legal, medical, or similar advice without required compliance—{appName} is not a broker-dealer, investment adviser, law firm, or medical provider; offer the Services where they are not available; generate content that is illegal in the applicable jurisdiction; violate export laws; make high-stakes automated decisions about people; mislead others about AI use (including phishing or fake attribution of AI-written speeches or cards to human authors); or run unauthorized bots against the Services.</p>

            <h3>3.3 Do Not Harm People or Property</h3>
            <p>Do not use the Services to cause critical harm to people; take unauthorized actions that injure others; develop or assist with bioweapons, chemical weapons, or other weapons of mass destruction; or destroy property.</p>

            <h3>3.4 Respect Guardrails and Don&apos;t Mislead</h3>
            <p>Do not circumvent safeguards, safety filters, or usage limits unless you are an official red-team participant acting with our prior written consent. Do not misuse the platform to deceive others, including:</p>
            <ol>
                <li>Generating or promoting disinformation, misinformation, or false online engagement</li>
                <li>Impersonating another individual or organization without consent or legal right</li>
                <li>Engaging in or promoting academic dishonesty—including presenting AI-generated cases, cards, or speeches as solely your own work when a tournament, coach, or school requires disclosure or prohibits that use</li>
                <li>Failing to ensure that automated systems disclose to people that they are interacting with AI, unless it&apos;s obvious from the context</li>
                <li>Collecting, processing, disclosing, inferring, or generating personal data without complying with applicable legal requirements; using biometric systems for identification or assessment, including facial recognition; or facilitating spyware, communications surveillance, or unauthorized monitoring of individuals</li>
            </ol>

            <h3>3.5 Debate Community Integrity</h3>
            <p>When you use {appName} for competitive debate, also:</p>
            <ol>
                <li>Respect others&apos; debate files, cards, flows, and recordings; do not exfiltrate private team prep or share materials beyond the permissions granted</li>
                <li>Do not manipulate caselist entries, rankings, leaderboards, view counts, or video metadata to misrepresent competitive records</li>
                <li>Use AI coaching, practice rounds, and speech tools to learn and prepare—not to harass opponents, fabricate evidence citations, or evade tournament rules</li>
            </ol>

            <h2>4. Account Creation and Access</h2>
            <p><strong>Your {appName} Account:</strong> To access our Services, we may ask you to create an Account. You agree to provide correct, current, and complete Account information. You may not share your Account login information with anyone else. You are responsible for all activity occurring under your Account.</p>
            <p>You may close your Account at any time by contacting us at {contactEmail}.</p>

            <h2>5. Use of Our Services</h2>
            <p>You may access and use our Services only in compliance with our Terms, our Acceptable Use Policy, and any guidelines or supplemental terms we may post on the Services (the &quot;Permitted Use&quot;).</p>
            <p>You may not access or use, or help another person to access or use, our Services in any manner that violates these Terms or applicable laws.</p>

            <h2>6. Prompts, Outputs, and Materials</h2>
            <p>You may be allowed to submit text or other materials to our Services for processing (we call these &quot;Prompts&quot;). Our Services may generate responses based on your Prompts (we call these &quot;Outputs&quot;). Prompts and Outputs collectively are &quot;Materials.&quot;</p>
            <p>You are responsible for all Prompts you submit to our Services. By submitting Prompts, you represent and warrant that you have all necessary rights and permissions.</p>

            {schoolTrademarks}

            <h2>8. Disclaimer of Warranties and Limitations of Liability</h2>
            <p>The services are provided &quot;as is&quot; and &quot;as available&quot; without warranties of any kind. {appName} disclaims all warranties, express or implied.</p>
            <p>To the fullest extent permissible under applicable law, {appName} shall not be liable for any indirect, incidental, special, consequential, or punitive damages, or any loss of profits or revenues.</p>

            <h2>9. Termination</h2>
            <p>We may suspend or terminate your access to the Services at any time if we believe that you have breached these Terms, or if we must do so to comply with law.</p>

            <h2>10. How to Contact Us</h2>
            <p>Should you have any questions about our privacy practices, these Terms of Service, or this document, please email us at {contactEmail}</p>
        </>
    )
}

/** The plain-language rendering of the same sections. */
export function TermsSummary({ appName, contactEmail, schoolTrademarks }: TermsTextProps): ReactNode {
    return (
        <>
            <p className="legal-terms-summary-note">
                A plain-language summary of the full text, written for readability. Where the two
                differ, the full text is the agreement. A longer plain-language version of these
                same terms is published at{' '}
                <a href={LEGAL_SUMMARY_URL} target="_blank" rel="noreferrer noopener">
                    rights.institute/terms-privacy
                </a>
                .
            </p>

            <h2>The agreement</h2>
            <ul>
                <li>Using {appName} — the site, the apps, the APIs — means you accept these terms.</li>
                <li>We can change the terms. Material changes to how we use or share your
                    information come with reasonable notice, such as an email or a notice on the
                    site. Continuing to use {appName} after a change means you accept it.</li>
                <li>The Services are built for users in the United States.</li>
            </ul>

            <h2>Acceptable use</h2>
            <ul>
                <li>The AUP covers students, coaches, schools, developers, and businesses. Use
                    {appName} lawfully, safely, and without harming people; violations can mean
                    suspension or termination.</li>
                <li>AI output can be wrong while sounding confident and specific. Verify anything
                    you intend to rely on—especially evidence, caselist claims, rankings, and
                    coaching feedback.</li>
                <li>Don&apos;t attack or abuse the Services (bots, scrapers, jailbreaks, malware,
                    rate-limit evasion), and don&apos;t scrape or resell debate files, caselist
                    data, videos, or rankings.</li>
                <li>Don&apos;t use {appName} for critical harm, weapons, fraud, stalking, doxing,
                    child sexual exploitation, IP theft, deceptive impersonation, or forged
                    tournament or school documents. {appName} is not a broker-dealer, investment
                    adviser, law firm, or medical provider.</li>
                <li>Don&apos;t bypass safeguards without written red-team permission. Don&apos;t
                    deceive others about AI use, promote academic dishonesty, or invade privacy
                    (including biometrics and surveillance).</li>
                <li>Respect team prep and files; don&apos;t fake rankings or caselist records; use
                    AI coaching to learn, not to harass or fabricate citations.</li>
            </ul>

            <h2>Your account and what you submit</h2>
            <ul>
                <li>Keep your account details accurate and to yourself — you are responsible for
                    what happens under your account.</li>
                <li>What you submit (&quot;Prompts&quot;) and what the Services generate
                    (&quot;Outputs&quot;) are yours to be responsible for: by submitting something
                    you confirm you have the rights to it.</li>
                <li>Close your account any time by writing to {contactEmail}.</li>
            </ul>

            {schoolTrademarks}

            <h2>Limits</h2>
            <ul>
                <li>The Services come with no warranties, and our liability for indirect or
                    consequential losses is excluded as far as the law allows.</li>
                <li>We can suspend or end your access if you break these terms or if the law
                    requires it.</li>
            </ul>

            <h2>Questions</h2>
            <p>Write to {contactEmail}.</p>
        </>
    )
}
