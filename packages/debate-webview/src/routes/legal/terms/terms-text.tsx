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
 */
export function TermsFullText({ appName, contactEmail, schoolTrademarks }: TermsTextProps): ReactNode {
    return (
        <>
            <h2>1. Introduction</h2>
            <p>These Terms of Service (&quot;Terms&quot;) govern your use of {appName}&apos;s products and services, along with any associated apps, software, and websites (together, our &quot;Services&quot;). These Terms are a contract between you and {appName}, and they include our Acceptable Use Policy. By accessing our Services, you agree to these Terms.</p>

            <h2>2. Changes to These Terms</h2>
            <p>We may revise and update these Terms at our discretion. We may modify this document from time to time, in which case we will update the &quot;Last Updated&quot; date at the top of this document. If we make material changes to the way in which we use or disclose information we collect, we will use reasonable efforts to notify you (such as by emailing you at the last email address you provided us, by posting notice of such changes on the Services, or by other means consistent with applicable law) and will take additional steps as required by applicable law. If you continue to access the Services after we post the updated Terms, you agree to the updated Terms. If you do not agree to any updates to this document, please do not continue using or accessing the Services.</p>

            <h2>3. Artificial Intelligence Ethical Use Policy</h2>

            <h3>3.1 Trust, But Verify Outputs</h3>
            <p>Artificial intelligence and large language models (LLMs) are frontier technologies that are still improving in accuracy, reliability and safety. When you use our Services, you acknowledge and agree:</p>
            <ol>
                <li>Outputs may not always be accurate and may contain material inaccuracies even if they appear accurate because of their level of detail or specificity.</li>
                <li>You should not rely on any Outputs without independently confirming their accuracy.</li>
                <li>The Services and any Outputs may not reflect correct, current, or complete information.</li>
            </ol>

            <h3>3.2 Privacy Protection</h3>
            <p>Don&apos;t compromise the privacy of others, including:</p>
            <ol>
                <li>Collecting, processing, disclosing, inferring or generating personal data without complying with applicable legal requirements</li>
                <li>Using biometric systems for identification or assessment, including facial recognition</li>
                <li>Facilitating spyware, communications surveillance, or unauthorized monitoring of individuals</li>
            </ol>

            <h3>3.3 Safety and Rights Protection</h3>
            <p>Don&apos;t perform or facilitate activities that may significantly impair the safety, wellbeing, or rights of others, including:</p>
            <ol>
                <li>Providing tailored legal, medical/health, or financial advice without review by a qualified professional and disclosure of the use of AI assistance and its potential limitations</li>
                <li>Making high-stakes automated decisions in domains that affect an individual&apos;s safety, rights or well-being</li>
                <li>Facilitating real money gambling or payday lending</li>
                <li>Engaging in political campaigning or lobbying, including generating campaign materials personalized to or targeted at specific demographics</li>
                <li>Deterring people from participation in democratic processes</li>
            </ol>

            <h3>3.4 Truthfulness and Transparency</h3>
            <p>Don&apos;t misuse our platform to cause harm by intentionally deceiving or misleading others, including:</p>
            <ol>
                <li>Generating or promoting disinformation, misinformation, or false online engagement</li>
                <li>Impersonating another individual or organization without consent or legal right</li>
                <li>Engaging in or promoting academic dishonesty</li>
                <li>Failing to ensure that automated systems disclose to people that they are interacting with AI, unless it&apos;s obvious from the context</li>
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

            <h2>8. Feedback</h2>
            <p>If you provide Feedback to us, you agree that we may use the Feedback however we choose without any obligation or payment to you.</p>

            <h2>9. Disclaimer of Warranties and Limitations of Liability</h2>
            <p>The services are provided &quot;as is&quot; and &quot;as available&quot; without warranties of any kind. {appName} disclaims all warranties, express or implied.</p>
            <p>To the fullest extent permissible under applicable law, {appName} shall not be liable for any indirect, incidental, special, consequential, or punitive damages, or any loss of profits or revenues.</p>

            <h2>10. Termination</h2>
            <p>We may suspend or terminate your access to the Services at any time if we believe that you have breached these Terms, or if we must do so to comply with law.</p>

            <h2>11. How to Contact Us</h2>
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

            <h2>Using AI responsibly</h2>
            <ul>
                <li>AI output can be wrong while sounding confident and specific. Verify anything
                    you intend to rely on.</li>
                <li>Don&apos;t use {appName} to erode other people&apos;s privacy: no processing
                    personal data in breach of the law, no facial recognition or other biometric
                    identification, no spyware or surveillance.</li>
                <li>Don&apos;t use it where a wrong answer harms someone: tailored legal, medical or
                    financial advice without a qualified professional reviewing it and disclosing the
                    AI&apos;s involvement, high-stakes automated decisions about people, real-money
                    gambling, payday lending, political campaigning and lobbying, or anything that
                    discourages people from taking part in democracy.</li>
                <li>Don&apos;t use it to deceive: no disinformation or fake engagement, no
                    impersonating people or organizations, no academic dishonesty, and tell people
                    when they are talking to an AI unless that is already obvious.</li>
            </ul>

            <h2>Your account and what you submit</h2>
            <ul>
                <li>Keep your account details accurate and to yourself — you are responsible for
                    what happens under your account.</li>
                <li>What you submit (&quot;Prompts&quot;) and what the Services generate
                    (&quot;Outputs&quot;) are yours to be responsible for: by submitting something
                    you confirm you have the rights to it.</li>
                <li>Close your account any time by writing to {contactEmail}.</li>
                <li>Feedback you send us, we may use without owing you anything for it.</li>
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
