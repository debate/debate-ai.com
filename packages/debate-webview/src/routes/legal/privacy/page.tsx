import { APP_EMAIL, APP_NAME, LAST_REVISED_DATE } from "../../../lib/config/site"
import { LegalPageLogo } from "../legal-page-logo"
import { PrivacyDocument } from "./privacy-document"

/**
 * The Privacy Policy. The clauses come from the shared
 * `legal-terms-privacy-policy` package (split from its combined document, see
 * `./privacy-text`). The Terms of Service are their own page, at
 * `/legal/terms`.
 *
 * Opens on the full legal text, with a switch to the plain-language summary.
 */
export default function PrivacyPage() {
    return (
        <>
            <LegalPageLogo />
            <PrivacyDocument
                appName={APP_NAME}
                contactEmail={APP_EMAIL}
                lastRevisedDate={LAST_REVISED_DATE}
                homeUrl="/"
                defaultVariant="full"
            />
        </>
    )
}
