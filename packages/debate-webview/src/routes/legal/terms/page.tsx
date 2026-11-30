import { APP_EMAIL, APP_NAME, LAST_REVISED_DATE } from "../../../lib/config/site"
import { LegalPageLogo } from "../legal-page-logo"
import { TermsDocument } from "./terms-document"

/**
 * The Terms of Service. The clauses come from the shared
 * `legal-terms-privacy-policy` package (split from its combined document, see
 * `./terms-text`), so only what is specific to Debate AI is set here. The
 * Privacy Policy is its own page, at `/legal/privacy`.
 *
 * Opens on the full legal text, with a switch to the plain-language summary.
 * Debate AI's school names, logos and trademarks section is slotted into the
 * shared text as section 7.
 */
export default function TermsPage() {
    return (
        <>
            <LegalPageLogo />
            <TermsDocument
                appName={APP_NAME}
                contactEmail={APP_EMAIL}
                lastRevisedDate={LAST_REVISED_DATE}
                homeUrl="/"
                defaultVariant="full"
            />
        </>
    )
}
