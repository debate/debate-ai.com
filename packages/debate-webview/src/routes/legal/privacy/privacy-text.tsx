import { LEGAL_SUMMARY_URL } from "legal-terms-privacy-policy"
import type { ReactNode } from "react"

interface PrivacyTextProps {
    appName: string
    contactEmail: string
}

/**
 * The Privacy Policy half of the shared document. The wording is the shared `legal-terms-privacy-policy` document's,
 * split out of its single combined page; only the section numbers (and the
 * cross-references that quote them) follow the split.
 */
export function PrivacyFullText({ appName, contactEmail }: PrivacyTextProps): ReactNode {
    return (
        <>
            <h2>1. Introduction</h2>
            <p>This document also describes how {appName} (&quot;we&quot;, &quot;us,&quot; &quot;our&quot;) collects, uses and discloses information about individuals who use our websites, applications, services, tools and features, purchase our products or otherwise interact with us (collectively, the &quot;Services&quot;). For the purposes of this document, &quot;you&quot; and &quot;your&quot; means you as the user of the Services, whether you are a customer, website visitor, job applicant, representative of a company with whom we do business, or another individual whose information we have collected pursuant to this Privacy Policy. Please note that the Services are designed for users in the United States only and are not intended for users located outside the United States.</p>

            <p>Please read this document carefully. By using any of the Services, you agree to the collection, use, and disclosure of your information as described in this document. If you do not agree to these terms, please do not use or access the Services.</p>

            <h2>2. Privacy Policy</h2>
            <p>When you use or access the Services, we collect certain categories of information about you from a variety of sources.</p>

            <h3>2.1 Information You Provide to Us</h3>
            <p>Some features of the Services may require you to directly provide us with certain information about yourself. You may elect not to provide this information, but doing so may prevent you from using or accessing these features. Information that you directly submit through our Services includes:</p>
            <ol>
                <li>Basic contact details, such as name, address, phone number, and email. We use this information to provide the Services, and to communicate with you (including to tell you about certain promotions or products or services that may be of interest to you).</li>
                <li>Account information, such as name, username (email) and password. We use this information to provide the Services and to maintain and secure your account with us. If you choose to register an account, you are responsible for keeping your account credentials safe. We recommend you do not share your access details with anyone else. If you believe your account has been compromised, please contact us immediately.</li>
                <li>Your Input and Output, such as questions, prompts and other content that you input, upload or submit to the Services, and the output that you create. This content may constitute or contain personal information, depending on the substance and how it is associated with your account. We use this information to generate and output new content as part of the Services.</li>
                <li>Any other information you choose to include in communications with us, for example, when sending a message through the Services or provide your size when purchasing certain products.</li>
            </ol>

            <h3>2.2 Information We Collect Automatically</h3>
            <p>We also automatically collect certain information about your interaction with the Services (&quot;Usage Data&quot;). To do this, we may use cookies and other tracking technologies (&quot;Tracking Technologies&quot;). Usage Data includes:</p>
            <ol>
                <li>Device information, such as device type, operating system, unique device identifier, and internet protocol (IP) address.</li>
                <li>Location information, such as approximate location.</li>
                <li>Other information regarding your interaction with the Services, such as browser type, log data, date and time stamps, clickstream data, interactions with marketing emails, and ad impressions.</li>
            </ol>
            <p>We use Usage Data to tailor features and content to you, run analytics and better understand user interaction with the Services. For more information on how we use Tracking Technologies and your choices, see section 3, Cookies and Other Tracking Technologies.</p>

            <h3>2.3 Information Collected From Other Sources</h3>
            <p>We may obtain information about you from outside sources, including information that we collect directly from third parties and information from third parties that you choose to share with us. Such information includes:</p>
            <ol>
                <li>Analytics data we receive from analytics providers such as Google Analytics.</li>
                <li>Information we receive from consumer marketing databases or other data enrichment companies, which we use to better customize advertising and marketing to you.</li>
            </ol>
            <p>Any information we receive from outside sources will be treated in accordance with this document. We are not responsible for the accuracy of the information provided to us by third parties and are not responsible for any third party&apos;s policies or practices. For more information, see section 6, Third Party Websites and Links.</p>

            <p>In addition to the specific uses described above, we may use any of the above information to provide you with and improve the Services and to maintain our business relationship, including by enhancing the safety and security of our Services (e.g., troubleshooting, data analysis, testing, system maintenance, and reporting), providing customer support, sending service and other non-marketing communications, monitoring and analyzing trends, conducting internal research and development, complying with applicable legal obligations, enforcing any applicable terms of service, and protecting the Services, our rights, and the rights of our employees, users or other individuals.</p>

            <p>Finally, we may deidentify or anonymize your information such that it cannot reasonably be used to infer information about you or otherwise be linked to you (&quot;deidentified information&quot;) (or we may collect information that has already been deidentified/anonymized), and we may use such deidentified information for any purpose. To the extent we possess or process any deidentified information, we will maintain and use such information in deidentified/anonymized form and not attempt to re-identify the information, except solely for the purpose of determining whether our deidentification/anonymization process satisfies legal requirements.</p>

            <h2>3. Cookies and Other Tracking Technologies</h2>
            <p>Most browsers accept cookies automatically, but you may be able to control the way in which your devices permit the use of Tracking Technologies. If you so choose, you may block or delete our cookies from your browser; however, blocking or deleting cookies may cause some of the Services, including certain features and general functionality, to work incorrectly. If you have questions regarding the specific information about you that we process or retain, as well as your choices regarding our collection and use practices, please contact us using the information listed below.</p>
            <p>To opt out of tracking by Google Analytics, click here: https://tools.google.com/dlpage/gaoptout</p>
            <p>Your browser settings may allow you to transmit a &quot;do not track&quot; signal, &quot;opt-out preference&quot; signal, or other mechanism for exercising your choice regarding the collection of your information when you visit various websites. Like many websites, our website is not designed to respond to such signals, and we do not use or disclose your information in any way that would legally require us to recognize opt-out preference signals. To learn more about &quot;do not track&quot; signals, you can visit http://www.allaboutdnt.com/.</p>

            <h2>4. Disclosure of Your Information</h2>
            <p>We may disclose your information to third parties for legitimate purposes subject to this document, including the following categories of third parties:</p>
            <ol>
                <li>Company Group: Our affiliates or others within our corporate group.</li>
                <li>Service Providers: Vendors or other service providers who help us provide the Services, including for system administration, cloud storage, security, customer relationship management, marketing communications, web analytics, payment networks, and payment processing.</li>
                <li>Other Third Parties: Third parties to whom you request or direct us to disclose information, such as through your use of social media widgets or login integration.</li>
                <li>Professional advisors: such as auditors, law firms, or accounting firms.</li>
                <li>Business Transactions: Third parties in connection with or anticipation of an asset sale, merger, or other business transaction, including in the context of a bankruptcy.</li>
            </ol>
            <p>We may also disclose your information as needed to comply with applicable law or any obligations thereunder or to cooperate with law enforcement, judicial orders, and regulatory inquiries, to enforce any applicable terms of service, and to ensure the safety and security of our business, employees, and users.</p>

            <h2>5. Social Features</h2>
            <p>Certain features of the Services may allow you to initiate interactions between the Services and third-party services or platforms, such as social networks (&quot;Social Features&quot;). Social Features include features that allow you to access our pages on third-party platforms, and from there &quot;like&quot; or &quot;share&quot; our content. Use of Social Features may allow a third party to collect and/or use your information. If you use Social Features, information you post or make accessible may be publicly displayed by the third-party service. Both we and the third party may have access to information about you and your use of both the Services and the third-party service. For more information, see section 6, Third Party Websites and Links.</p>

            <h2>6. Third Party Websites and Links</h2>
            <p>We may provide links to third-party websites or platforms. If you follow links to sites or platforms that we do not control and are not affiliated with us, you should review the applicable privacy notice, policies and other terms. We are not responsible for the privacy or security of, or information found on, these sites or platforms. Information you provide on public or semi-public venues, such as third-party social networking platforms, may also be viewable by other users of the Services and/or users of those third-party platforms without limitation as to its use. Our inclusion of such links does not, by itself, imply any endorsement of the content on such platforms or of their owners or operators.</p>

            <h2>7. Children&apos;s Privacy</h2>
            <p>Children under the age of 13 are not permitted to use the Services, and we do not seek or knowingly collect any personal information about children under 13 years of age. If we become aware that we have unknowingly collected information about a child under 13 years of age, we will make commercially reasonable efforts to delete such information. If you are the parent or guardian of a child under 13 years of age who has provided us with their personal information, you may contact us using the below information to request that it be deleted.</p>

            <h2>8. Data Security and Retention</h2>
            <p>Despite our reasonable efforts to protect your information, no security measures are impenetrable, and we cannot guarantee &quot;perfect security.&quot; Any information you send to us electronically, while using the Services or otherwise interacting with us, may not be secure while in transit. We recommend that you do not use unsecure channels to send us sensitive or confidential information.</p>
            <p>We retain your information for as long as is reasonably necessary for the purposes specified in this document. When determining the length of time to retain your information, we consider various criteria, including whether we need the information to continue to provide you the Services, resolve a dispute, enforce our contractual agreements, prevent harm, promote safety, security and integrity, or protect ourselves, including our rights, property or products.</p>
            <p>You may opt out of information collection for AI, which would prohibit us from using your search information to improve our AI models in your settings page if you are logged into the Services. If you delete your account, we will delete your personal information from our servers within 30 days. Please contact us at {contactEmail} to request deletion.</p>

            <h2>9. California Residents</h2>
            <p>This section applies to you only if you are a California resident (&quot;resident&quot; or &quot;residents&quot;). For purposes of this section, references to &quot;personal information&quot; shall include &quot;sensitive personal information,&quot; as these terms are defined under the California Consumer Privacy Act (&quot;CCPA&quot;).</p>

            <h3>9.1 Processing of Personal Information</h3>
            <p>In the preceding 12 months, we collected and disclosed for a business purpose the following categories of personal information and sensitive personal information (denoted by *) about residents:</p>
            <ol>
                <li>Identifiers such as name, e-mail address, IP address</li>
                <li>Personal information categories listed in the California Customer Records statute such as name, address and telephone number</li>
                <li>Commercial information such as records of products or services purchased</li>
                <li>Internet or other similar network activity such as information regarding your interaction with the Platform</li>
                <li>Geolocation data such as IP address</li>
                <li>Professional or employment-related information such as title of profession, employer, professional background and other information provided by you when you apply for a job with us</li>
                <li>Non-public education information collected by certain federally funded institutions such as education records</li>
                <li>Account access credentials* such as account log-in</li>
            </ol>
            <p>The specific business or commercial purposes for which we collect your personal information and the categories of sources from which we collect your personal information are described in section 2, Collection and Use Your Information. We only use and disclose sensitive personal information for the purposes specified in the CCPA. The criteria we use to determine how long to retain your personal information is described in section 8, Data Security and Retention.</p>
            <p>We disclosed personal information over the preceding 12 months for the following business or commercial purposes:</p>
            <ol>
                <li>to communicate with you, provide you with products and services, to market to you, etc.</li>
                <li>to maintain and secure your account with us</li>
                <li>to process your payment, to provide you with products or services you have requested</li>
                <li>to evaluate your candidacy and process your application for employment.</li>
            </ol>

            <h3>9.2 Selling and/or Sharing of Personal Information</h3>
            <p>We do not &quot;sell&quot; or &quot;share&quot; (as those terms are defined under the CCPA) personal information, nor have we done so in the preceding 12 months. Further, we do not have actual knowledge that we &quot;sell&quot; or &quot;share&quot; personal information of residents under 16 years of age.</p>

            <h3>9.3 Your California Privacy Rights</h3>
            <p>As a California resident, you may have the rights listed below in relation to personal information that we have collected about you. However, these rights are not absolute, and in certain cases, we may decline your request as permitted by law.</p>
            <ol>
                <li>Right to Know. You have a right to request the following information about our collection, use and disclosure of your personal information:
                    <ol style={{ listStyleType: 'lower-alpha' }}>
                        <li>categories of personal information we have collected, disclosed for a business purpose;</li>
                        <li>categories of sources from which we collected personal information;</li>
                        <li>the business or commercial purposes for collecting personal information;</li>
                        <li>categories of third parties to whom the personal information was disclosed for a business purpose; and</li>
                        <li>specific pieces of personal information we have collected.</li>
                    </ol>
                </li>
                <li>Right to Delete. You have a right to request that we delete personal information we maintain about you.</li>
                <li>Right to Correct. You have a right to request that we correct inaccurate personal information we maintain about you.</li>
            </ol>
            <p>You may exercise any of these rights by contacting us using the information provided below. We will not discriminate against you for exercising any of these rights. We may need to collect information from you to verify your identity, such as your email address and government issued ID, before providing a substantive response to the request. You may designate, in writing or through a power of attorney document, an authorized agent to make requests on your behalf to exercise your rights. Before accepting such a request from an agent, we will require that the agent provide proof you have authorized them to act on your behalf, and we may need you to verify your identity directly with us.</p>

            <h2>10. How to Contact Us</h2>
            <p>Should you have any questions about our privacy practices, these Terms of Service, or this document, please email us at {contactEmail}</p>
        </>
    )
}

/** The plain-language rendering of the same sections. */
export function PrivacySummary({ appName, contactEmail }: PrivacyTextProps): ReactNode {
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

            <h2>What we collect</h2>
            <ul>
                <li><strong>What you give us:</strong> contact details, account credentials, the
                    prompts and content you submit and the output you create, and anything else you
                    put in a message to us.</li>
                <li><strong>What we collect as you use the site:</strong> device and browser
                    details, IP address, approximate location, and how you interact with the
                    Services — gathered with cookies and similar technologies.</li>
                <li><strong>What others tell us:</strong> analytics data from providers such as
                    Google Analytics, and marketing data from data enrichment companies.</li>
            </ul>

            <h2>What we do with it</h2>
            <ul>
                <li>Run and improve the Services, support you, keep things secure, communicate with
                    you, do research and analytics, and meet our legal obligations.</li>
                <li>We may anonymize information so it can no longer be linked to you, and use it
                    for any purpose; we don&apos;t try to re-identify it.</li>
                <li>We share information with our corporate group, with the vendors who help run
                    the Services, with third parties you direct us to, with professional advisers,
                    and in a merger or similar transaction — plus where the law or law enforcement
                    requires it.</li>
                <li>We do not sell or share your personal information in the sense the California
                    Consumer Privacy Act gives those words.</li>
            </ul>

            <h2>Your choices</h2>
            <ul>
                <li>Your browser can block or delete cookies, though parts of the Services may then
                    misbehave. Google Analytics has its own opt-out at{' '}
                    <a
                        href="https://tools.google.com/dlpage/gaoptout"
                        target="_blank"
                        rel="noreferrer noopener"
                    >
                        tools.google.com/dlpage/gaoptout
                    </a>
                    . The site does not act on &quot;do not track&quot; signals.</li>
                <li>If you are logged in, your settings page has a switch that stops your searches
                    being used to improve our AI models.</li>
                <li>Delete your account and we remove your personal information from our servers
                    within 30 days — write to {contactEmail} to ask for that.</li>
                <li>California residents can ask what we collected, have it corrected, or have it
                    deleted, and we won&apos;t treat you differently for asking. We may need to
                    verify who you are first.</li>
            </ul>

            <h2>Limits</h2>
            <ul>
                <li>Under-13s may not use the Services, and we don&apos;t knowingly collect their
                    information. Tell us if we have, and we will delete it.</li>
                <li>We protect your information as best we reasonably can, but no system is
                    impenetrable — don&apos;t send secrets over insecure channels.</li>
                <li>Third-party sites we link to have their own policies; we are not responsible
                    for them.</li>
            </ul>

            <h2>Questions</h2>
            <p>Write to {contactEmail}.</p>
        </>
    )
}
